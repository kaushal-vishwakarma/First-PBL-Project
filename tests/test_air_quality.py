import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.main import app
from app.services import openmeteo

client = TestClient(app)


@pytest.fixture(autouse=True)
def clean():
    openmeteo.cache.clear()
    yield
    openmeteo.cache.clear()


def aq_payload(hours=120, with_values=True):
    """Fake provider response (TEST input): 5 days of hourly values starting at midnight."""
    times = [f"2024-06-{1 + h // 24:02d}T{h % 24:02d}:00" for h in range(hours)]
    val = (lambda h: 80 + h) if with_values else (lambda h: None)
    return {
        "latitude": 16.9, "longitude": 74.5, "timezone": "Asia/Kolkata", "utc_offset_seconds": 19800,
        "current": {"time": "2024-06-01T10:00", "us_aqi": 95 if with_values else None, "european_aqi": 60 if with_values else None,
                    "pm2_5": 31.5 if with_values else None, "pm10": 50.2 if with_values else None, "ozone": 40.0 if with_values else None,
                    "nitrogen_dioxide": 12.0 if with_values else None, "sulphur_dioxide": 6.0 if with_values else None,
                    "carbon_monoxide": 300.0 if with_values else None},
        "hourly": {"time": times, "us_aqi": [val(h) for h in range(hours)], "pm2_5": [val(h) / 2 if with_values else None for h in range(hours)]},
    }


def fake(payload):
    async def _fetch(url, params):
        return payload
    return _fetch


def test_parse_air_quality_maps_values_and_starts_at_current_hour():
    out = openmeteo.parse_air_quality(aq_payload())
    assert out["available"] is True and out["current"]["us_aqi"] == 95 and out["current"]["pm2_5"] == 31.5
    assert out["hourly"]["time"][0] == "2024-06-01T10:00"      # window starts at the current hour
    assert len(out["hourly"]["time"]) == 48 and out["hourly"]["us_aqi"][0] == 90  # hour index 10
    assert "CAMS" in out["attribution"]


def test_parse_air_quality_reports_missing_coverage():
    out = openmeteo.parse_air_quality(aq_payload(with_values=False))
    assert out["available"] is False and out["current"]["us_aqi"] is None


def test_parse_air_quality_rejects_unexpected_shape():
    with pytest.raises(UpstreamError) as e:
        openmeteo.parse_air_quality({"latitude": 1, "longitude": 1})
    assert e.value.status_code == 502


def test_air_quality_endpoint(monkeypatch):
    monkeypatch.setattr(openmeteo, "_fetch_json", fake(aq_payload()))
    r = client.get("/api/weather/air-quality", params={"latitude": 16.9, "longitude": 74.5})
    assert r.status_code == 200
    body = r.json()
    assert body["current"]["us_aqi"] == 95 and body["available"] is True and len(body["hourly"]["time"]) == 48


def test_air_quality_requests_documented_parameters(monkeypatch):
    seen = {}

    async def spy(url, params):
        seen.update(params)
        seen["url"] = url
        return aq_payload()
    monkeypatch.setattr(openmeteo, "_fetch_json", spy)
    client.get("/api/weather/air-quality", params={"latitude": 16.9, "longitude": 74.5})
    assert "air-quality-api.open-meteo.com" in seen["url"]
    assert "us_aqi" in seen["current"] and "pm2_5" in seen["current"] and seen["timezone"] == "auto"


def test_air_quality_is_cached(monkeypatch):
    calls = {"n": 0}

    async def counting(url, params):
        calls["n"] += 1
        return aq_payload()
    monkeypatch.setattr(openmeteo, "_fetch_json", counting)
    for _ in range(2):
        client.get("/api/weather/air-quality", params={"latitude": 16.9, "longitude": 74.5})
    assert calls["n"] == 1


def test_air_quality_failure_and_validation(monkeypatch):
    async def failing(url, params):
        raise UpstreamError(504, "The weather provider took too long to respond.")
    monkeypatch.setattr(openmeteo, "_fetch_json", failing)
    assert client.get("/api/weather/air-quality", params={"latitude": 16.9, "longitude": 74.5}).status_code == 504
    assert client.get("/api/weather/air-quality", params={"latitude": 200, "longitude": 0}).status_code == 422
