"""Reverse geocoding (coordinates -> place name, state, country) via OpenStreetMap Nominatim.

Open-Meteo's geocoding API is search-only, so this is how a map click gets a name.
Nominatim's public usage policy: at most 1 request/second, an identifying User-Agent,
cached results, and an OpenStreetMap credit.  All three are enforced here."""
import asyncio
import logging
import time

import httpx

from app.core.cache import TTLCache
from app.core.config import get_settings
from app.core.errors import ApiError

log = logging.getLogger("weathercast.reverse")
cache = TTLCache(maxsize=2000)
ATTRIBUTION = "© OpenStreetMap contributors"
UNNAMED = "Unnamed area"

_lock = asyncio.Lock()
_last_call = 0.0
MIN_INTERVAL_SECONDS = 1.1

# address keys in order of preference for the place's display name
_NAME_KEYS = ("city", "town", "village", "hamlet", "municipality", "suburb", "city_district", "county", "state_district")


def parse_reverse(data, lat: float, lon: float) -> dict:
    base = {"latitude": lat, "longitude": lon, "attribution": ATTRIBUTION}
    if not isinstance(data, dict) or data.get("error") or not isinstance(data.get("address"), dict):
        return {**base, "name": UNNAMED, "admin1": None, "country": None, "country_code": None, "found": False}
    a = data["address"]
    name = next((a[k] for k in _NAME_KEYS if a.get(k)), None) or data.get("name") or None
    admin1 = a.get("state") or a.get("region") or a.get("province") or a.get("state_district")
    if admin1 == name:  # e.g. a city-state: do not repeat the same word
        admin1 = None
    country = a.get("country")
    code = (a.get("country_code") or "").upper() or None
    if not name and not country:
        return {**base, "name": UNNAMED, "admin1": None, "country": None, "country_code": None, "found": False}
    return {**base, "name": name or admin1 or country, "admin1": admin1, "country": country,
            "country_code": code, "found": True}


async def _fetch(lat: float, lon: float):
    """One throttled HTTP call to Nominatim (patched out in tests)."""
    global _last_call
    s = get_settings()
    async with _lock:  # serialise calls and keep >= 1.1 s between them
        wait = MIN_INTERVAL_SECONDS - (time.monotonic() - _last_call)
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            async with httpx.AsyncClient(timeout=s.request_timeout_seconds,
                                         headers={"User-Agent": s.nominatim_user_agent, "Accept-Language": "en"}) as client:
                r = await client.get(s.nominatim_url, params={"lat": lat, "lon": lon, "format": "jsonv2",
                                                              "zoom": 10, "addressdetails": 1, "accept-language": "en"})
        except httpx.TimeoutException:
            raise ApiError(504, "The place-name service took too long to respond.")
        except httpx.HTTPError:
            raise ApiError(502, "Could not reach the place-name service.")
        finally:
            _last_call = time.monotonic()
    if r.status_code == 429:
        raise ApiError(429, "The place-name service is busy. Please try again in a moment.")
    if r.status_code in (401, 403):
        log.warning("Nominatim refused the request (%s). Set NOMINATIM_USER_AGENT with your contact email.", r.status_code)
        raise ApiError(502, "The place-name service rejected the request.")
    if r.status_code >= 400:
        raise ApiError(502, "The place-name service is having problems.")
    try:
        return r.json()
    except ValueError:
        raise ApiError(502, "The place-name service returned invalid data.")


async def reverse(latitude: float, longitude: float) -> dict:
    lat, lon = round(latitude, 3), round(longitude, 3)
    key = ("rev", round(lat, 2), round(lon, 2))  # ~1 km cells: nearby clicks reuse one lookup
    hit = cache.get(key)
    if hit is not None:
        return {**hit, "latitude": lat, "longitude": lon}
    result = parse_reverse(await _fetch(lat, lon), lat, lon)
    cache.set(key, result, get_settings().reverse_cache_seconds)
    return result
