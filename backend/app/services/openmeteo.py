"""Open-Meteo client. All external weather calls go through here (cached, with timeouts)."""
import asyncio
import logging
from datetime import date

import httpx
from urllib.parse import urlparse

from app.core.cache import TTLCache
from app.core.config import get_settings
from app.core.errors import UpstreamError
from app.services.daily import frame_to_lists, hourly_to_daily

log = logging.getLogger("weathercast.openmeteo")
cache = TTLCache()

ATTRIBUTION = "Weather data by Open-Meteo.com (CC BY 4.0)"

CURRENT_VARS = [
    "temperature_2m", "relative_humidity_2m", "apparent_temperature", "precipitation",
    "weather_code", "pressure_msl", "wind_speed_10m", "wind_direction_10m",
]
HOURLY_FORECAST_VARS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "precipitation_probability", "weather_code"]
DAILY_FORECAST_VARS = ["temperature_2m_max", "temperature_2m_min", "precipitation_sum", "sunrise", "sunset", "uv_index_max",
                        "weather_code", "precipitation_probability_max", "wind_speed_10m_max", "apparent_temperature_max"]
HISTORY_HOURLY_VARS = ["temperature_2m", "relative_humidity_2m", "precipitation", "wind_speed_10m", "surface_pressure"]


async def _fetch_json(url: str, params: dict) -> dict:
    settings = get_settings()
    if url == settings.archive_url:
        timeout, attempts = settings.history_timeout_seconds, 2
    elif url == settings.air_quality_url:
        timeout, attempts = settings.air_quality_timeout_seconds, 1
    else:
        timeout, attempts = settings.request_timeout_seconds, 2
    last_error: UpstreamError | None = None
    for attempt in range(attempts):
        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                response = await client.get(url, params=params)
        except httpx.TimeoutException as exc:
            log.warning("Request to %s timed out after %ss (%s)", urlparse(url).hostname, timeout, type(exc).__name__)
            last_error = UpstreamError(504, "The weather provider took too long to respond.")
        except httpx.HTTPError as exc:
            # The reason (DNS failure, refused connection, SSL problem...) goes to the server log only.
            log.warning("Request to %s failed: %s: %s", urlparse(url).hostname, type(exc).__name__, exc)
            last_error = UpstreamError(502, "Could not reach the weather provider.")
        else:
            if response.status_code == 429:
                raise UpstreamError(429, "The weather provider's rate limit was reached. Please try again later.")
            if response.status_code >= 500:
                last_error = UpstreamError(502, "The weather provider is having problems.")
            elif response.status_code >= 400:
                reason = ""
                try:
                    reason = str(response.json().get("reason", ""))
                except ValueError:
                    pass
                log.warning("Open-Meteo rejected request (%s): %s", response.status_code, reason)
                raise UpstreamError(502, "The weather provider rejected the request.")
            else:
                try:
                    return response.json()
                except ValueError as exc:
                    raise UpstreamError(502, "The weather provider returned invalid data.") from exc
        if attempt < attempts - 1:
            await asyncio.sleep(0.5)
    assert last_error is not None
    raise last_error


# ---------- parsing (pure functions, unit-tested) ----------

def parse_location(raw: dict) -> dict:
    return {
        "id": raw.get("id"),
        "name": raw.get("name", ""),
        "country": raw.get("country"),
        "country_code": raw.get("country_code"),
        "admin1": raw.get("admin1"),
        "latitude": raw["latitude"],
        "longitude": raw["longitude"],
        "timezone": raw.get("timezone"),
    }


def _grid_location(data: dict) -> dict:
    return {
        "latitude": data["latitude"],
        "longitude": data["longitude"],
        "elevation": data.get("elevation"),
        "timezone": data.get("timezone"),
        "utc_offset_seconds": data.get("utc_offset_seconds"),
    }


def parse_forecast(data: dict) -> dict:
    try:
        cur, hourly, daily = data["current"], data["hourly"], data["daily"]
        return {
            "location": _grid_location(data),
            "current": {
                "time": cur["time"],
                "temperature_c": cur.get("temperature_2m"),
                "apparent_c": cur.get("apparent_temperature"),
                "humidity_pct": cur.get("relative_humidity_2m"),
                "wind_kmh": cur.get("wind_speed_10m"),
                "wind_dir_deg": cur.get("wind_direction_10m"),
                "pressure_hpa": cur.get("pressure_msl"),
                "precipitation_mm": cur.get("precipitation"),
                "weather_code": cur.get("weather_code"),
            },
            "hourly": {
                "time": hourly["time"],
                "temperature_c": hourly["temperature_2m"],
                "humidity_pct": hourly["relative_humidity_2m"],
                "wind_kmh": hourly["wind_speed_10m"],
                "precip_probability_pct": hourly["precipitation_probability"],
                "weather_code": hourly.get("weather_code"),
            },
            "daily": {
                "time": daily["time"],
                "tmax_c": daily["temperature_2m_max"],
                "tmin_c": daily["temperature_2m_min"],
                "precip_mm": daily["precipitation_sum"],
                "sunrise": daily.get("sunrise"),
                "sunset": daily.get("sunset"),
                "uv_index_max": daily.get("uv_index_max"),
                "weather_code": daily.get("weather_code"),
                "precip_probability_max_pct": daily.get("precipitation_probability_max"),
                "wind_max_kmh": daily.get("wind_speed_10m_max"),
                "feels_like_max_c": daily.get("apparent_temperature_max"),
            },
            "source": "Open-Meteo forecast",
            "attribution": ATTRIBUTION,
        }
    except (KeyError, TypeError) as exc:
        raise UpstreamError(502, "The weather provider returned an unexpected response.") from exc


def parse_history(data: dict) -> dict:
    try:
        daily = frame_to_lists(hourly_to_daily(data["hourly"]))
        return {
            "location": _grid_location(data),
            "daily": daily,
            "source": "Open-Meteo historical archive",
            "granularity": "Daily values computed from hourly data (a day needs at least 18 valid hours per variable)",
            "attribution": ATTRIBUTION,
        }
    except (KeyError, TypeError, ValueError) as exc:
        raise UpstreamError(502, "The weather provider returned an unexpected response.") from exc


# ---------- public service functions ----------

async def search_locations(query: str, count: int = 8) -> list[dict]:
    settings = get_settings()
    q = query.strip()
    key = ("geo", q.lower(), count)
    hit = cache.get(key)
    if hit is not None:
        return hit
    data = await _fetch_json(
        settings.geocoding_url, {"name": q, "count": count, "language": "en", "format": "json"}
    )
    try:
        results = [parse_location(r) for r in data.get("results", [])]
    except (KeyError, TypeError, AttributeError) as exc:
        raise UpstreamError(502, "The weather provider returned an unexpected response.") from exc
    cache.set(key, results, settings.geocode_cache_seconds)
    return results


async def get_forecast(latitude: float, longitude: float) -> dict:
    settings = get_settings()
    lat, lon = round(latitude, 3), round(longitude, 3)
    key = ("forecast", lat, lon)
    hit = cache.get(key)
    if hit is not None:
        return hit
    data = await _fetch_json(
        settings.forecast_url,
        {
            "latitude": lat, "longitude": lon,
            "current": ",".join(CURRENT_VARS),
            "hourly": ",".join(HOURLY_FORECAST_VARS),
            "daily": ",".join(DAILY_FORECAST_VARS),
            "timezone": "auto", "forecast_days": 16,
        },
    )
    result = parse_forecast(data)
    cache.set(key, result, settings.forecast_cache_seconds)
    return result


async def get_history(latitude: float, longitude: float, start: date, end: date) -> dict:
    settings = get_settings()
    lat, lon = round(latitude, 3), round(longitude, 3)
    key = ("history", lat, lon, start.isoformat(), end.isoformat())
    hit = cache.get(key)
    if hit is not None:
        return hit
    data = await _fetch_json(
        settings.archive_url,
        {
            "latitude": lat, "longitude": lon,
            "start_date": start.isoformat(), "end_date": end.isoformat(),
            "hourly": ",".join(HISTORY_HOURLY_VARS),
            "timezone": "auto",
        },
    )
    result = parse_history(data)
    cache.set(key, result, settings.history_cache_seconds)
    return result


# ---------- recent observations (model input) ----------
RECENT_PAST_DAYS = 14


def parse_recent(data: dict) -> dict:
    """Hourly past days + today -> COMPLETE past days only (today is still in progress, and its
    later hours are forecasts, so it is excluded from the model inputs)."""
    try:
        daily = hourly_to_daily(data["hourly"])
        today = daily["time"].max()
        complete = daily[daily["time"] < today].rename(columns={"time": "date"}).reset_index(drop=True)
        provider = None
        d = data.get("daily") or {}
        if today in d.get("time", []):
            provider = d["temperature_2m_max"][d["time"].index(today)]
        return {"location": _grid_location(data), "daily": complete, "today": today, "provider_tmax_today_c": provider}
    except (KeyError, TypeError, ValueError, IndexError) as exc:
        raise UpstreamError(502, "The weather provider returned an unexpected response.") from exc


async def get_recent_daily(latitude: float, longitude: float) -> dict:
    settings = get_settings()
    lat, lon = round(latitude, 3), round(longitude, 3)
    key = ("recent", lat, lon)
    hit = cache.get(key)
    if hit is not None:
        return hit
    data = await _fetch_json(
        settings.forecast_url,
        {
            "latitude": lat, "longitude": lon,
            "hourly": ",".join(HISTORY_HOURLY_VARS),
            "daily": "temperature_2m_max",
            "timezone": "auto", "past_days": RECENT_PAST_DAYS, "forecast_days": 1,
        },
    )
    result = parse_recent(data)
    cache.set(key, result, settings.forecast_cache_seconds)
    return result


# ---------- air quality (Open-Meteo Air Quality API, CAMS data) ----------
AQ_ATTRIBUTION = "Air quality: contains modified Copernicus Atmosphere Monitoring Service (CAMS) information, via Open-Meteo.com"
AQ_CURRENT_VARS = ["us_aqi", "european_aqi", "pm2_5", "pm10", "ozone", "nitrogen_dioxide", "sulphur_dioxide", "carbon_monoxide"]
AQ_HOURLY_VARS = ["us_aqi", "pm2_5"]
AQ_HOURS_SHOWN = 48


def parse_air_quality(data: dict) -> dict:
    try:
        cur = data["current"]
        hourly = data.get("hourly") or {}
        times = hourly.get("time") or []
        start = next((i for i, t in enumerate(times) if t >= cur["time"][:13] + ":00"), 0)
        window = slice(start, start + AQ_HOURS_SHOWN)
        current = {"time": cur["time"], **{k: cur.get(k) for k in AQ_CURRENT_VARS}}
        return {
            "location": _grid_location(data),
            "current": current,
            "hourly": {
                "time": times[window],
                "us_aqi": (hourly.get("us_aqi") or [None] * len(times))[window],
                "pm2_5": (hourly.get("pm2_5") or [None] * len(times))[window],
            },
            "available": current["us_aqi"] is not None or current["pm2_5"] is not None,
            "source": "Open-Meteo Air Quality (CAMS)",
            "attribution": AQ_ATTRIBUTION,
        }
    except (KeyError, TypeError, AttributeError) as exc:
        raise UpstreamError(502, "The air-quality provider returned an unexpected response.") from exc


async def get_air_quality(latitude: float, longitude: float) -> dict:
    settings = get_settings()
    lat, lon = round(latitude, 3), round(longitude, 3)
    key = ("air", lat, lon)
    hit = cache.get(key)
    if hit is not None:
        return hit
    data = await _fetch_json(
        settings.air_quality_url,
        {"latitude": lat, "longitude": lon, "current": ",".join(AQ_CURRENT_VARS),
         "hourly": ",".join(AQ_HOURLY_VARS), "timezone": "auto"},
    )
    result = parse_air_quality(data)
    cache.set(key, result, settings.forecast_cache_seconds)
    return result
