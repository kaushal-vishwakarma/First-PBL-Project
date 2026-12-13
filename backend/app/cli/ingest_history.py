"""Download historical daily weather into the database.

Run from the backend folder (venv active):
    python -m app.cli.ingest_history                       # all default cities, 2015 -> yesterday
    python -m app.cli.ingest_history --cities Sangli --start 2023-01-01
It is safe to re-run: finished past years are skipped and rows are upserted (no duplicates).
Free-tier note: a 1-year request counts as roughly 26 API calls; the full default run is ~1,600 of the 10,000/day allowed.
"""
import argparse
import asyncio
from datetime import date, datetime, timedelta, timezone

import app.models  # noqa: F401
from app.core.errors import UpstreamError
from app.database.session import Base, SessionLocal, engine
from app.services import openmeteo, storage

# name, country, timezone, latitude, longitude
CITIES = [
    ("Sangli", "India", "Asia/Kolkata", 16.854, 74.564),
    ("Pune", "India", "Asia/Kolkata", 18.520, 73.857),
    ("Mumbai", "India", "Asia/Kolkata", 19.076, 72.878),
    ("Delhi", "India", "Asia/Kolkata", 28.614, 77.209),
    ("Bengaluru", "India", "Asia/Kolkata", 12.972, 77.595),
]
CHUNK_DAYS = 365
REFRESH_RECENT_DAYS = 10  # recent days can still be incomplete upstream, so always refetch them


async def run(start: date, end: date, names: list[str], force: bool) -> int:
    Base.metadata.create_all(engine)
    today = datetime.now(timezone.utc).date()
    chosen = [c for c in CITIES if not names or c[0].lower() in names]
    if not chosen:
        print("No matching cities. Available:", ", ".join(c[0] for c in CITIES))
        return 1
    with SessionLocal() as db:
        for name, country, tz, lat, lon in chosen:
            loc = storage.get_or_create_location(db, name, country, tz, lat, lon)
            cur = start
            while cur <= end:
                chunk_end = min(end, cur + timedelta(days=CHUNK_DAYS - 1))
                days = (chunk_end - cur).days + 1
                recent = chunk_end >= today - timedelta(days=REFRESH_RECENT_DAYS)
                have = storage.count_records(db, loc.id, cur, chunk_end)
                if not force and not recent and have >= days:
                    print(f"[{name}] {cur} -> {chunk_end}: already stored, skipped")
                else:
                    print(f"[{name}] {cur} -> {chunk_end}: downloading (can take up to a minute)...", flush=True)
                    try:
                        data = await openmeteo.get_history(lat, lon, cur, chunk_end)
                    except UpstreamError as exc:
                        print(f"[{name}] {cur} -> {chunk_end}: FAILED ({exc.message})")
                        print("Stopped. Finished chunks are saved; run the same command again later.")
                        return 2
                    n = storage.upsert_daily_records(db, loc.id, data["daily"], data["source"])
                    missing = sum(1 for v in data["daily"]["tmax_c"] if v is None)
                    print(f"[{name}] {cur} -> {chunk_end}: saved {n} days ({missing} with missing values)")
                    await asyncio.sleep(1.0)  # be polite to the free API
                cur = chunk_end + timedelta(days=1)
    print("Done.")
    return 0


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--start", default="2015-01-01", help="first date, YYYY-MM-DD")
    p.add_argument("--end", default=None, help="last date, YYYY-MM-DD (default: yesterday UTC)")
    p.add_argument("--cities", nargs="*", default=[], help="subset of city names")
    p.add_argument("--force", action="store_true", help="re-download even if already stored")
    a = p.parse_args()
    yesterday = datetime.now(timezone.utc).date() - timedelta(days=1)
    start = date.fromisoformat(a.start)
    end = date.fromisoformat(a.end) if a.end else yesterday
    if end > yesterday or start > end:
        raise SystemExit("Invalid range: start must be <= end and end must be before today.")
    try:
        code = asyncio.run(run(start, end, [c.lower() for c in a.cities], a.force))
    except KeyboardInterrupt:
        print("\nStopped by you. Finished chunks are saved; run the same command again to continue.")
        code = 130
    raise SystemExit(code)


if __name__ == "__main__":
    main()
