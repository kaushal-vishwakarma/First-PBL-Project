from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.core.errors import UpstreamError
from app.main import app
from app.services import openmeteo
from tests.test_openmeteo_parsing import forecast_payload

client = TestClient(app)


@pytest.fixture(autouse=True)
def clear_cache():
    openmeteo.cache.clear()
    yield
    openmeteo.cache.clear()


def fake_fetch(payload):
    async def _fetch(url, params):
        return payload
    return _fetch


def failing_fetch(status, message):
    async def _fetch(url, params):
        raise UpstreamError(status, message)
    return _fetch


def hourly_payload(days):
    times = [f"2024-01-{d + 1:02d}T{h:02d}:00" for d in range(days) for h in range(24)]
    n = len(times)
    return {"latitude": 18.5, "longitude": 73.8, "timezone": "Asia/Kolkata",
            "hourly": {"time": times, "temperature_2m": [25.0] * n, "relative_humidity_2m": [50.0] * n,
                       "precipitation": [0.0] * n, "wind_speed_10m": [8.0] * n, "surface_pressure": [950.0] * n}}


# ---- city search ----
def test_search_returns_locations(monkeypatch):
    payload = {"results": [{"id": 1, "name": "Pune", "latitude": 18.5, "longitude": 73.8,
                            "country": "India", "admin1": "Maharashtra", "timezone": "Asia/Kolkata"}]}
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(payload))
    r = client.get("/api/locations/search", params={"q": "Pune"})
    assert r.status_code == 200 and r.json()[0]["name"] == "Pune"


def test_search_no_results_gives_empty_list(monkeypatch):
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch({}))  # provider omits "results"
    r = client.get("/api/locations/search", params={"q": "zzzzzz"})
    assert r.status_code == 200 and r.json() == []


def test_search_rejects_short_query():
    r = client.get("/api/locations/search", params={"q": "a"})
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)


def test_search_is_cached(monkeypatch):
    calls = {"n": 0}

    async def counting(url, params):
        calls["n"] += 1
        return {"results": []}
    monkeypatch.setattr(openmeteo, "_fetch_json", counting)
    client.get("/api/locations/search", params={"q": "Pune"})
    client.get("/api/locations/search", params={"q": "pune"})
    assert calls["n"] == 1


# ---- forecast / current ----
def test_forecast_endpoint(monkeypatch):
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(forecast_payload()))
    r = client.get("/api/weather/forecast", params={"latitude": 18.5, "longitude": 73.8})
    assert r.status_code == 200
    body = r.json()
    assert body["current"]["temperature_c"] == 25.1 and body["source"] == "Open-Meteo forecast"


def test_current_endpoint(monkeypatch):
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(forecast_payload()))
    r = client.get("/api/weather/current", params={"latitude": 18.5, "longitude": 73.8})
    assert r.status_code == 200 and "hourly" not in r.json()


def test_invalid_coordinates_rejected():
    r = client.get("/api/weather/forecast", params={"latitude": 200, "longitude": 10})
    assert r.status_code == 422


# ---- API failure scenarios ----
@pytest.mark.parametrize("status", [429, 502, 504])
def test_upstream_failures_are_reported_cleanly(monkeypatch, status):
    monkeypatch.setattr(openmeteo, "_fetch_json", failing_fetch(status, "provider problem"))
    r = client.get("/api/weather/forecast", params={"latitude": 18.5, "longitude": 73.8})
    assert r.status_code == status and r.json() == {"detail": "provider problem"}


def test_unexpected_provider_shape_gives_502(monkeypatch):
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch({"latitude": 1, "longitude": 1}))
    r = client.get("/api/weather/forecast", params={"latitude": 1, "longitude": 1})
    assert r.status_code == 502


# ---- history ----
def history_params(start, end):
    return {"latitude": 18.5, "longitude": 73.8, "start_date": start, "end_date": end}


def test_history_returns_daily_rows(monkeypatch):
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(hourly_payload(2)))
    r = client.get("/api/weather/history", params=history_params("2024-01-01", "2024-01-02"))
    assert r.status_code == 200
    daily = r.json()["daily"]
    assert daily["time"] == ["2024-01-01", "2024-01-02"] and daily["tmax_c"] == [25.0, 25.0]


def test_history_end_before_start():
    r = client.get("/api/weather/history", params=history_params("2024-02-01", "2024-01-01"))
    assert r.status_code == 422 and "end_date" in r.json()["detail"]


def test_history_rejects_today_and_future():
    today = datetime.now(timezone.utc).date()
    for d in (today, today + timedelta(days=5)):
        r = client.get("/api/weather/history", params=history_params("2024-01-01", d.isoformat()))
        assert r.status_code == 422


def test_history_rejects_too_long_range():
    r = client.get("/api/weather/history", params=history_params("2010-01-01", "2020-01-01"))
    assert r.status_code == 422 and "too long" in r.json()["detail"]


def test_history_rejects_malformed_date():
    r = client.get("/api/weather/history", params=history_params("not-a-date", "2024-01-02"))
    assert r.status_code == 422


# ---- models ----
def test_model_info_not_trained_yet(tmp_path, monkeypatch):
    from app.services import model_registry

    monkeypatch.setattr(model_registry, "MODEL_DIR", tmp_path)  # empty folder = no trained model
    r = client.get("/api/models/info")
    assert r.status_code == 200 and r.json()["trained"] is False
