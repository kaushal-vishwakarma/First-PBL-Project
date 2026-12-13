"""Inference + held-out backtesting. Pure pandas/scikit-learn (no web or database code)."""
from pathlib import Path

import joblib
import pandas as pd

from ml.evaluate import regression_metrics
from ml.features import (FEATURE_COLUMNS, FEATURE_VERSION, HORIZON_DAYS, TARGET_COLUMN,
                         build_training_frame, complete_rows, latest_feature_row)
from ml.preprocessing import clean_daily


class ArtifactError(ValueError):
    """The saved model cannot be used with the current feature code."""


def load_artifact(path: Path) -> dict:
    try:
        artifact = joblib.load(path)
    except Exception as exc:  # unreadable / incompatible file
        raise ArtifactError(f"The saved model file could not be loaded: {exc.__class__.__name__}") from exc
    check_artifact(artifact)
    return artifact


def check_artifact(artifact: dict) -> None:
    """Training and inference must use identical feature names, order and logic."""
    if artifact.get("feature_columns") != FEATURE_COLUMNS or artifact.get("feature_version") != FEATURE_VERSION:
        raise ArtifactError("The saved model was trained with different features than the current code. Retrain with: python -m ml.train")


def predict_next_day(artifact: dict, recent_daily: pd.DataFrame) -> dict:
    """recent_daily: consecutive COMPLETE past days for one location (>= 8 days).
    Uses the last day as 'as of' and predicts the following day's maximum temperature."""
    check_artifact(artifact)
    row = latest_feature_row(recent_daily)           # raises ValueError if history is incomplete
    X = row[artifact["feature_columns"]]             # same names and order as training
    value = float(artifact["model"].predict(X)[0])
    as_of = row.index[0]
    return {
        "value": round(value, 1),
        "as_of_date": as_of.strftime("%Y-%m-%d"),
        "target_date": (as_of + pd.Timedelta(days=HORIZON_DAYS)).strftime("%Y-%m-%d"),
        "features": {c: round(float(row.iloc[0][c]), 3) for c in FEATURE_COLUMNS},
    }


def backtest(artifact: dict, test_start: str, daily_records: pd.DataFrame) -> dict:
    """Predict the held-out TEST period for ONE location and compare with what really happened.
    daily_records must include ~10 days before test_start (needed for lag features)."""
    check_artifact(artifact)
    df = daily_records.copy()
    if "location_id" not in df.columns:
        df["location_id"] = 0
    cleaned, _ = clean_daily(df)
    frame = complete_rows(build_training_frame(cleaned)).reset_index()
    frame = frame[frame["date"] >= pd.Timestamp(test_start)]
    if frame.empty:
        return {"n": 0, "series": [], "model": None, "baseline": None}
    pred = artifact["model"].predict(frame[artifact["feature_columns"]])
    actual = frame[TARGET_COLUMN].to_numpy()
    baseline = frame["tmax_t"].to_numpy()
    series = [
        {"date": (d + pd.Timedelta(days=HORIZON_DAYS)).strftime("%Y-%m-%d"), "actual": round(float(a), 1),
         "predicted": round(float(p), 1), "baseline": round(float(b), 1)}
        for d, a, p, b in zip(frame["date"], actual, pred, baseline)
    ]
    return {
        "n": len(series),
        "model": regression_metrics(actual, pred),
        "baseline": regression_metrics(actual, baseline),
        "series": series,
    }
