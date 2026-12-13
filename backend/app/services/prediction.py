"""Glue between the API, the saved ML model, recent observations and the database."""
import logging
import math
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

_ROOT = Path(__file__).resolve().parents[3]  # project root, so `ml` can be imported
if str(_ROOT) not in sys.path:
    sys.path.insert(0, str(_ROOT))

from app.core.errors import ApiError  # noqa: E402
from app.models.tables import Location, ModelRun, Prediction  # noqa: E402
from app.services import model_registry, openmeteo, storage  # noqa: E402
from ml.predict import ArtifactError, backtest as ml_backtest, load_artifact, predict_next_day  # noqa: E402

log = logging.getLogger("weathercast.prediction")
OUTSIDE_REGION_KM = 1000.0  # beyond this distance from every training city, warn the user
_loaded: dict = {}


def active_model() -> tuple[dict, dict]:
    """(metadata, loaded model artifact). The artifact is cached until the file changes."""
    meta = model_registry.load_active_metadata()
    if meta is None:
        raise ApiError(503, "No trained model is available. Train one first with: python -m ml.train")
    path = Path(model_registry.MODEL_DIR) / meta["model_file"]
    try:
        key = (str(path), path.stat().st_mtime)
    except OSError:
        raise ApiError(503, "The saved model file is missing. Retrain with: python -m ml.train")
    if key not in _loaded:
        _loaded.clear()
        try:
            _loaded[key] = load_artifact(path)
        except ArtifactError as exc:
            raise ApiError(503, str(exc))
    return meta, _loaded[key]


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(a))


def _training_distance(db: Session, meta: dict, lat: float, lon: float):
    """(nearest training city, distance in km, outside-region flag), or (None, None, None) if unknown."""
    try:
        rows = db.execute(select(Location.name, Location.latitude, Location.longitude)
                          .where(Location.id.in_(meta.get("locations", [])))).all()
    except Exception:
        return None, None, None
    if not rows:
        return None, None, None
    name, dist = min(((r[0], _haversine_km(lat, lon, r[1], r[2])) for r in rows), key=lambda x: x[1])
    return name, int(round(dist)), dist > OUTSIDE_REGION_KM


def _store_prediction(db: Session, meta: dict, result: dict, lat: float, lon: float,
                      name: str | None, country: str | None, tz: str | None) -> None:
    """Best-effort audit trail. A storage problem must not break the prediction itself."""
    try:
        run = db.scalar(select(ModelRun).where(ModelRun.version == meta["version"],
                                               ModelRun.model_name == meta["selected_model"]))
        if run is None:
            log.warning("Prediction not stored: model run %s not found in the database", meta["version"])
            return
        loc = storage.get_or_create_location(db, name or f"{lat:.2f}, {lon:.2f}", country, tz, lat, lon)
        target = date.fromisoformat(result["target_date"])
        row = db.scalar(select(Prediction).where(Prediction.location_id == loc.id,
                                                 Prediction.model_run_id == run.id,
                                                 Prediction.target_date == target))
        if row:
            row.value = result["value"]
            row.created_at = datetime.now(timezone.utc)
        else:
            db.add(Prediction(location_id=loc.id, model_run_id=run.id, target_date=target, value=result["value"]))
        db.commit()
    except Exception:
        db.rollback()
        log.exception("Could not store the prediction")


async def predict_temperature(db: Session, latitude: float, longitude: float,
                              name: str | None = None, country: str | None = None) -> dict:
    meta, artifact = active_model()
    recent = await openmeteo.get_recent_daily(latitude, longitude)
    try:
        result = predict_next_day(artifact, recent["daily"])
    except ArtifactError as exc:
        raise ApiError(503, str(exc))
    except ValueError:
        raise ApiError(502, "Not enough complete recent observations from the weather provider to build the model inputs.")

    loc = recent["location"]
    chosen = meta["selected_model"]
    _store_prediction(db, meta, result, latitude, longitude, name, country, loc.get("timezone"))
    iv = meta.get("interval")
    interval = None
    if iv:
        interval = {"low": round(result["value"] + iv["lower_offset"], 1), "high": round(result["value"] + iv["upper_offset"], 1),
                    "level": iv["level"], "test_coverage": iv.get("test_coverage")}
    near_name, near_km, outside = _training_distance(db, meta, latitude, longitude)
    provider = recent["provider_tmax_today_c"] if result["target_date"] == recent["today"] else None
    return {
        "target_variable": "maximum_temperature",
        "description": meta["target_description"],
        "value": result["value"],
        "unit": "°C",
        "as_of_date": result["as_of_date"],
        "target_date": result["target_date"],
        "model_name": chosen,
        "model_version": meta["version"],
        "trained_at": meta["trained_at"],
        "expected_error_mae_c": meta["metrics"]["test"][chosen]["mae"],
        "beats_baseline": meta["beats_baseline_on_test"],
        "interval": interval,
        "nearest_training_city": near_name,
        "distance_to_training_km": near_km,
        "outside_training_region": outside,
        "provider_forecast_tmax_c": provider,
        "inputs": result["features"],
        "location": {"name": name or f"{latitude:.2f}, {longitude:.2f}", "latitude": loc["latitude"],
                     "longitude": loc["longitude"], "timezone": loc.get("timezone")},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "sources": {
            "prediction": "WeatherCast ML model",
            "model_inputs": "Open-Meteo forecast API (recent past days)",
            "provider_forecast": "Open-Meteo forecast (external, not our model)",
        },
        "limitations": meta["limitations"],
    }


def run_backtest(db: Session, location_id: int) -> dict:
    meta, artifact = active_model()
    loc = db.get(Location, location_id)
    if loc is None:
        raise ApiError(404, "Unknown location.")
    test_start = meta["splits"]["test"][0]
    start = date.fromisoformat(test_start) - timedelta(days=10)  # lag features need earlier days
    records = storage.fetch_records(db, loc.id, start)
    if not records:
        raise ApiError(404, "No stored data for this location. Download history first.")
    df = pd.DataFrame(records)
    df["location_id"] = loc.id
    result = ml_backtest(artifact, test_start, df)
    return {
        "location": {"name": loc.name, "latitude": loc.latitude, "longitude": loc.longitude, "timezone": loc.timezone},
        "model_version": meta["version"],
        "model_name": meta["selected_model"],
        "period": meta["splits"]["test"],
        "in_training_data": loc.id in meta["locations"],
        **result,
        "note": "Predictions for the held-out test period, which was never used for model selection. "
                "The model was fitted on earlier data only.",
    }


def recent_predictions(db: Session, limit: int) -> list[dict]:
    q = (select(Prediction, Location.name, ModelRun.model_name, ModelRun.version)
         .join(Location, Location.id == Prediction.location_id)
         .join(ModelRun, ModelRun.id == Prediction.model_run_id)
         .order_by(Prediction.created_at.desc(), Prediction.id.desc()).limit(limit))
    return [{"location_name": name, "target_date": p.target_date.isoformat(), "value": p.value, "unit": p.unit,
             "model_name": model_name, "model_version": version,
             "created_at": p.created_at.isoformat() if p.created_at else None}
            for p, name, model_name, version in db.execute(q).all()]
