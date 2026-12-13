"""Database access for locations and daily weather records."""
from datetime import date, datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.tables import Location, WeatherRecord

VALUE_COLS = ["tmax_c", "tmin_c", "tmean_c", "humidity_pct", "precip_mm", "wind_kmh", "pressure_hpa"]


def _insert_for(db: Session):
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        from sqlalchemy.dialects.postgresql import insert
    elif dialect == "sqlite":
        from sqlalchemy.dialects.sqlite import insert
    else:
        raise RuntimeError(f"Unsupported database dialect: {dialect}")
    return insert


def get_or_create_location(db: Session, name: str, country: str | None, tz: str | None,
                           latitude: float, longitude: float) -> Location:
    lat, lon = round(latitude, 3), round(longitude, 3)
    loc = db.scalar(select(Location).where(Location.latitude == lat, Location.longitude == lon))
    if loc is None:
        loc = Location(name=name, country=country, timezone=tz, latitude=lat, longitude=lon)
        db.add(loc)
        db.commit()
        db.refresh(loc)
    return loc


def upsert_daily_records(db: Session, location_id: int, daily: dict, source: str) -> int:
    """Insert or update one row per (location, date). Re-running never creates duplicates.
    Missing values are stored as NULL so gaps stay visible."""
    now = datetime.now(timezone.utc)
    rows = [
        {
            "location_id": location_id,
            "date": date.fromisoformat(t),
            **{c: daily[c][i] for c in VALUE_COLS},
            "source": source,
            "fetched_at": now,
        }
        for i, t in enumerate(daily["time"])
    ]
    if not rows:
        return 0
    stmt = _insert_for(db)(WeatherRecord)
    update_cols = VALUE_COLS + ["source", "fetched_at"]
    stmt = stmt.on_conflict_do_update(
        index_elements=["location_id", "date"],
        set_={c: stmt.excluded[c] for c in update_cols},
    )
    db.execute(stmt, rows)
    db.commit()
    return len(rows)


def count_records(db: Session, location_id: int, start: date, end: date) -> int:
    return db.scalar(
        select(func.count(WeatherRecord.id)).where(
            WeatherRecord.location_id == location_id, WeatherRecord.date >= start, WeatherRecord.date <= end
        )
    ) or 0


def fetch_records(db: Session, location_id: int, start: date | None = None, end: date | None = None) -> list[dict]:
    q = select(WeatherRecord).where(WeatherRecord.location_id == location_id).order_by(WeatherRecord.date)
    if start:
        q = q.where(WeatherRecord.date >= start)
    if end:
        q = q.where(WeatherRecord.date <= end)
    return [
        {"date": r.date, **{c: getattr(r, c) for c in VALUE_COLS}} for r in db.scalars(q)
    ]


def summary(db: Session) -> list[dict]:
    q = (
        select(
            Location.id, Location.name, Location.country, Location.latitude, Location.longitude,
            func.count(WeatherRecord.id), func.min(WeatherRecord.date),
            func.max(WeatherRecord.date), func.count(WeatherRecord.tmax_c),
        )
        .join(WeatherRecord, WeatherRecord.location_id == Location.id, isouter=True)
        .group_by(Location.id, Location.name, Location.country, Location.latitude, Location.longitude)
        .order_by(Location.name)
    )
    out = []
    for lid, name, country, lat, lon, total, first, last, with_tmax in db.execute(q):
        out.append({
            "id": lid, "name": name, "country": country, "latitude": lat, "longitude": lon, "records": total,
            "first_date": first, "last_date": last, "days_missing": total - with_tmax,
        })
    return out
