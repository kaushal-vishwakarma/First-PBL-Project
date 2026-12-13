import pytest

from app.core.errors import UpstreamError
from app.services import openmeteo


def test_parse_location_keeps_expected_fields():
    loc = openmeteo.parse_location(
        {"id": 7, "name": "Pune", "latitude": 18.5, "longitude": 73.8, "country": "India",
         "country_code": "IN", "admin1": "Maharashtra", "timezone": "Asia/Kolkata", "population": 1}
    )
    assert loc["name"] == "Pune" and loc["timezone"] == "Asia/Kolkata"
    assert "population" not in loc


def forecast_payload():
    n = 168
    return {
        "latitude": 18.5, "longitude": 73.8, "elevation": 560, "timezone": "Asia/Kolkata", "utc_offset_seconds": 19800,
        "current": {"time": "2024-01-01T10:00", "temperature_2m": 25.1, "apparent_temperature": 26.0,
                    "relative_humidity_2m": 40, "wind_speed_10m": 9.0, "wind_direction_10m": 90,
                    "pressure_msl": 1012.3, "precipitation": 0.0, "weather_code": 1},
        "hourly": {"time": ["2024-01-01T00:00"] * n, "temperature_2m": [20.0] * n, "relative_humidity_2m": [50] * n,
                   "wind_speed_10m": [5.0] * n, "precipitation_probability": [10] * n},
        "daily": {"time": ["2024-01-01"], "temperature_2m_max": [30.0], "temperature_2m_min": [15.0], "precipitation_sum": [0.0]},
    }


def test_parse_forecast_maps_fields():
    out = openmeteo.parse_forecast(forecast_payload())
    assert out["current"]["temperature_c"] == 25.1
    assert out["current"]["pressure_hpa"] == 1012.3
    assert out["daily"]["tmax_c"] == [30.0]
    assert out["source"] == "Open-Meteo forecast"


def test_parse_forecast_rejects_unexpected_shape():
    with pytest.raises(UpstreamError) as e:
        openmeteo.parse_forecast({"latitude": 1, "longitude": 2})
    assert e.value.status_code == 502


def test_parse_history_rejects_missing_hourly():
    with pytest.raises(UpstreamError):
        openmeteo.parse_history({"latitude": 1, "longitude": 2})


def test_parse_forecast_includes_optional_sun_and_uv_when_present():
    payload = forecast_payload()
    payload["daily"].update({"sunrise": ["2024-01-01T06:30"], "sunset": ["2024-01-01T18:10"], "uv_index_max": [7.5]})
    out = openmeteo.parse_forecast(payload)
    assert out["daily"]["sunrise"] == ["2024-01-01T06:30"] and out["daily"]["uv_index_max"] == [7.5]


def test_parse_forecast_still_works_without_sun_and_uv():
    out = openmeteo.parse_forecast(forecast_payload())
    assert out["daily"]["sunrise"] is None


def test_parse_forecast_includes_trip_planner_fields_when_present():
    payload = forecast_payload()
    payload["hourly"]["weather_code"] = [1] * 168
    payload["daily"].update({"weather_code": [61], "precipitation_probability_max": [70],
                             "wind_speed_10m_max": [22.5], "apparent_temperature_max": [34.0]})
    out = openmeteo.parse_forecast(payload)
    assert out["daily"]["weather_code"] == [61] and out["daily"]["precip_probability_max_pct"] == [70]
    assert out["daily"]["wind_max_kmh"] == [22.5] and out["daily"]["feels_like_max_c"] == [34.0]
    assert out["hourly"]["weather_code"][0] == 1


def test_forecast_requests_sixteen_days():
    import asyncio
    seen = {}

    async def spy(url, params):
        seen.update(params)
        return forecast_payload()
    original = openmeteo._fetch_json
    openmeteo._fetch_json = spy
    openmeteo.cache.clear()
    try:
        asyncio.run(openmeteo.get_forecast(10.0, 20.0))
    finally:
        openmeteo._fetch_json = original
        openmeteo.cache.clear()
    assert seen["forecast_days"] == 16 and "weather_code" in seen["daily"]
