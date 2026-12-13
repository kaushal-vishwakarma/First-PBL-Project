import math

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.core.errors import UpstreamError
from app.database.session import Base, get_db
from app.main import app as fastapi_app
from app.models.tables import ModelRun, Prediction
from app.services import model_registry, openmeteo, prediction, storage
from ml.predict import load_artifact, predict_next_day
from ml.train import train_from_frame
from tests.test_ml import synthetic_daily


@pytest.fixture(autouse=True)
def clean_state():
    openmeteo.cache.clear()
    prediction._loaded.clear()
    yield
    openmeteo.cache.clear()
    prediction._loaded.clear()
    fastapi_app.dependency_overrides.clear()


@pytest.fixture
def db():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    fastapi_app.dependency_overrides[get_db] = lambda: session
    yield session
    session.close()


@pytest.fixture
def model_dir(tmp_path, monkeypatch):
    daily = synthetic_daily(locations=(1,))
    meta = train_from_frame(daily, out_dir=tmp_path, version="vapi2")
    monkeypatch.setattr(model_registry, "MODEL_DIR", tmp_path)
    return tmp_path, daily, meta


client = TestClient(fastapi_app)


def recent_payload(days=11):
    """Fake provider response (TEST input): `days` full days, the last one is 'today'."""
    times, t, rh, p, w, ps = [], [], [], [], [], []
    for d in range(days):
        for h in range(24):
            times.append(f"2024-06-{d + 1:02d}T{h:02d}:00")
            t.append(28 + 0.3 * d + 4 * math.sin((h - 9) / 24 * 2 * math.pi))
            rh.append(55.0)
            p.append(0.2)
            w.append(9.0)
            ps.append(950.0)
    dates = [f"2024-06-{d + 1:02d}" for d in range(days)]
    return {"latitude": 16.85, "longitude": 74.56, "timezone": "Asia/Kolkata", "utc_offset_seconds": 19800,
            "elevation": 560,
            "hourly": {"time": times, "temperature_2m": t, "relative_humidity_2m": rh, "precipitation": p,
                       "wind_speed_10m": w, "surface_pressure": ps},
            "daily": {"time": dates, "temperature_2m_max": [31.0 + i for i in range(days)]}}


def fake_fetch(payload):
    async def _fetch(url, params):
        return payload
    return _fetch


BODY = {"latitude": 16.85, "longitude": 74.56, "name": "Sangli", "country": "India"}


def test_prediction_unavailable_without_model(tmp_path, monkeypatch, db):
    monkeypatch.setattr(model_registry, "MODEL_DIR", tmp_path)
    r = client.post("/api/predictions/temperature", json=BODY)
    assert r.status_code == 503 and "No trained model" in r.json()["detail"]


def test_prediction_returns_real_model_output(model_dir, monkeypatch, db):
    tmp, _, meta = model_dir
    payload = recent_payload()
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(payload))
    r = client.post("/api/predictions/temperature", json=BODY)
    assert r.status_code == 200, r.text
    body = r.json()

    # independent expectation: same inputs through the saved model
    parsed = openmeteo.parse_recent(payload)
    expected = predict_next_day(load_artifact(tmp / meta["model_file"]), parsed["daily"])
    assert body["value"] == pytest.approx(expected["value"])
    assert body["as_of_date"] == "2024-06-10" and body["target_date"] == "2024-06-11"
    assert body["unit"] == "°C" and body["model_version"] == "vapi2"
    assert body["provider_forecast_tmax_c"] == 41.0  # the provider's value for 'today', clearly separate
    assert body["expected_error_mae_c"] == pytest.approx(meta["metrics"]["test"][meta["selected_model"]]["mae"])
    assert body["sources"]["prediction"] == "WeatherCast ML model"


def test_prediction_is_stored_once_per_target_day(model_dir, monkeypatch, db):
    _, _, meta = model_dir
    db.add(ModelRun(version="vapi2", model_name=meta["selected_model"], target=meta["target"]))
    db.commit()
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(recent_payload()))
    for _ in range(2):
        openmeteo.cache.clear()
        assert client.post("/api/predictions/temperature", json=BODY).status_code == 200
    assert db.scalar(select(func.count(Prediction.id))) == 1
    stored = client.get("/api/predictions/recent").json()
    assert len(stored) == 1 and stored[0]["location_name"] == "Sangli" and stored[0]["target_date"] == "2024-06-11"


def test_prediction_needs_enough_recent_days(model_dir, monkeypatch, db):
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(recent_payload(days=4)))
    r = client.post("/api/predictions/temperature", json=BODY)
    assert r.status_code == 502 and "Not enough" in r.json()["detail"]


def test_prediction_passes_through_provider_failure(model_dir, monkeypatch, db):
    async def failing(url, params):
        raise UpstreamError(504, "The weather provider took too long to respond.")
    monkeypatch.setattr(openmeteo, "_fetch_json", failing)
    r = client.post("/api/predictions/temperature", json=BODY)
    assert r.status_code == 504


def test_prediction_validates_input(model_dir, db):
    assert client.post("/api/predictions/temperature", json={"latitude": 123, "longitude": 0}).status_code == 422
    assert client.post("/api/predictions/temperature", json={"longitude": 0}).status_code == 422


def test_backtest_matches_reported_test_metrics(model_dir, db):
    _, daily, meta = model_dir
    loc = storage.get_or_create_location(db, "Testville", "India", "Asia/Kolkata", 16.854, 74.564)
    cols = storage.VALUE_COLS
    data = {"time": [d.strftime("%Y-%m-%d") for d in daily["date"]], **{c: daily[c].tolist() for c in cols}}
    storage.upsert_daily_records(db, loc.id, data, "test")
    r = client.get("/api/predictions/backtest", params={"location_id": loc.id})
    assert r.status_code == 200, r.text
    body = r.json()
    reported = meta["metrics"]["test"][meta["selected_model"]]
    assert body["n"] == reported["n"] and len(body["series"]) == body["n"]
    assert body["model"]["mae"] == pytest.approx(reported["mae"])
    assert body["baseline"]["mae"] == pytest.approx(meta["metrics"]["test"]["persistence_baseline"]["mae"])


def test_backtest_unknown_location_and_no_model(model_dir, db, monkeypatch, tmp_path):
    assert client.get("/api/predictions/backtest", params={"location_id": 999}).status_code == 404
    monkeypatch.setattr(model_registry, "MODEL_DIR", tmp_path / "empty")
    assert client.get("/api/predictions/backtest", params={"location_id": 1}).status_code == 503


def test_prediction_warns_when_far_from_training_cities(model_dir, monkeypatch, db):
    _, _, meta = model_dir
    loc = storage.get_or_create_location(db, "Sangli", "India", "Asia/Kolkata", 16.854, 74.564)
    assert loc.id in meta["locations"]  # the model was trained with location id 1
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(recent_payload()))

    near = client.post("/api/predictions/temperature", json={"latitude": 17.0, "longitude": 74.6, "name": "Near"}).json()
    assert near["outside_training_region"] is False and near["nearest_training_city"] == "Sangli"
    assert near["distance_to_training_km"] < 50

    openmeteo.cache.clear()
    far = client.post("/api/predictions/temperature", json={"latitude": 60.0, "longitude": 10.0, "name": "Oslo-ish"}).json()
    assert far["outside_training_region"] is True and far["distance_to_training_km"] > 5000


def test_prediction_includes_a_range_when_the_model_has_one(model_dir, monkeypatch, db):
    _, _, meta = model_dir
    monkeypatch.setattr(openmeteo, "_fetch_json", fake_fetch(recent_payload()))
    body = client.post("/api/predictions/temperature", json=BODY).json()
    iv = meta["interval"]
    assert body["interval"]["level"] == 0.8
    assert body["interval"]["low"] == pytest.approx(round(body["value"] + iv["lower_offset"], 1))
    assert body["interval"]["high"] == pytest.approx(round(body["value"] + iv["upper_offset"], 1))
    assert body["interval"]["low"] < body["interval"]["high"]
    assert body["interval"]["test_coverage"] == pytest.approx(iv["test_coverage"])
