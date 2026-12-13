"""Train, validate, evaluate and save the next-day max-temperature model.

Run from the project root (venv active):   python -m ml.train

Process
 1. Clean the data and build features (ml.features).
 2. Split chronologically: earliest ~70% train, next ~15% validation, latest ~15% test.
 3. Fit the candidates on TRAIN; score on VALIDATION; pick the best ML model by validation MAE.
 4. Refit every model on TRAIN+VALIDATION and score once on the untouched TEST period.
 5. Save the chosen model (joblib) + metadata (json) + database rows.
"""
import json
import platform
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.base import clone
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.evaluate import regression_metrics
from ml.features import (FEATURE_COLUMNS, FEATURE_VERSION, HORIZON_DAYS, TARGET_COLUMN,
                         TARGET_DESCRIPTION, build_training_frame, complete_rows)
from ml.preprocessing import clean_daily
from ml.splits import assign_splits, compute_boundaries

SAVED_DIR = Path(__file__).resolve().parent / "saved_models"
BASELINE = "persistence_baseline"
MIN_ROWS_PER_SPLIT = 30

LIMITATIONS = [
    "Predicts only the next day's maximum temperature; it is not a long-range forecast.",
    "Small statistical model trained on a limited set of cities and years; operational weather models are more accurate.",
    "Training uses archive data, while recent inputs at prediction time come from a different Open-Meteo product.",
    "One model is shared across cities; it has no explicit location feature.",
]


def candidate_models() -> dict:
    return {
        "linear_regression": Pipeline([("scaler", StandardScaler()), ("model", LinearRegression())]),
        "random_forest": RandomForestRegressor(
            n_estimators=300, min_samples_leaf=3, max_features=0.6, random_state=42, n_jobs=-1
        ),
        "gradient_boosting": HistGradientBoostingRegressor(
            max_iter=300, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=20,
            l2_regularization=1.0, random_state=42,
        ),
    }


def _range(df: pd.DataFrame) -> list[str]:
    return [df["date"].min().strftime("%Y-%m-%d"), df["date"].max().strftime("%Y-%m-%d")]


def _feature_effects(model) -> dict:
    if hasattr(model, "feature_importances_"):
        vals, kind = model.feature_importances_, "random_forest_importance"
    elif hasattr(model, "named_steps") and hasattr(model.named_steps.get("model"), "coef_"):
        vals, kind = model.named_steps["model"].coef_, "standardised_linear_coefficient"
    else:  # e.g. gradient boosting exposes no simple importances
        return {"kind": "not_available", "values": {}}
    return {"kind": kind, "values": {c: float(v) for c, v in zip(FEATURE_COLUMNS, vals)}}


INTERVAL_LEVEL = 0.8  # the prediction range should contain the true value about 80% of the time


def train_from_frame(daily_all: pd.DataFrame, out_dir: Path = SAVED_DIR, version: str | None = None,
                     val_frac: float = 0.15, test_frac: float = 0.15) -> dict:
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    version = version or datetime.now(timezone.utc).strftime("v%Y%m%d%H%M%S")

    cleaned, quality = clean_daily(daily_all)
    frame = build_training_frame(cleaned)
    rows_before = len(frame)
    frame = complete_rows(frame).reset_index()
    quality["rows_with_features_before_dropping"] = rows_before
    quality["rows_used_after_dropping_incomplete"] = len(frame)

    bounds = compute_boundaries(frame["date"], val_frac, test_frac)
    frame["split"] = assign_splits(frame["date"], bounds, HORIZON_DAYS)
    parts = {s: frame[frame["split"] == s] for s in ("train", "val", "test")}
    for name, part in parts.items():
        if len(part) < MIN_ROWS_PER_SPLIT:
            raise ValueError(f"Not enough data in the {name} split ({len(part)} rows). Download more history first.")

    def xy(df):
        return df[FEATURE_COLUMNS], df[TARGET_COLUMN]

    (X_tr, y_tr), (X_va, y_va), (X_te, y_te) = xy(parts["train"]), xy(parts["val"]), xy(parts["test"])
    X_trva, y_trva = pd.concat([X_tr, X_va]), pd.concat([y_tr, y_va])

    # Stage 1: fit on train, score on validation (model selection)
    val_metrics = {BASELINE: regression_metrics(y_va, X_va["tmax_t"])}
    val_preds = {}
    for name, model in candidate_models().items():
        val_preds[name] = clone(model).fit(X_tr, y_tr).predict(X_va)
        val_metrics[name] = regression_metrics(y_va, val_preds[name])
    selected = min(candidate_models(), key=lambda n: val_metrics[n]["mae"])

    # Prediction range: empirical quantiles of the selected model's VALIDATION errors
    residuals = y_va.to_numpy() - val_preds[selected]
    lo_q, hi_q = np.quantile(residuals, [(1 - INTERVAL_LEVEL) / 2, 1 - (1 - INTERVAL_LEVEL) / 2])

    # Stage 2: refit on train+validation, score ONCE on the untouched test period
    test_metrics = {BASELINE: regression_metrics(y_te, X_te["tmax_t"])}
    final_models = {}
    for name, model in candidate_models().items():
        final_models[name] = clone(model).fit(X_trva, y_trva)
        test_metrics[name] = regression_metrics(y_te, final_models[name].predict(X_te))
    chosen_model = final_models[selected]
    pred_te = chosen_model.predict(X_te)
    inside = (y_te.to_numpy() >= pred_te + lo_q) & (y_te.to_numpy() <= pred_te + hi_q)
    interval = {
        "level": INTERVAL_LEVEL,
        "lower_offset": float(lo_q),
        "upper_offset": float(hi_q),
        "method": "empirical quantiles of the selected model's validation errors",
        "n_validation": int(len(residuals)),
        "test_coverage": float(inside.mean()),  # share of held-out test days that fell inside the range
    }

    model_file, meta_file = f"model_{version}.joblib", f"model_{version}.json"
    meta = {
        "version": version,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "selected_model": selected,
        "selection_rule": "lowest validation MAE among the ML models (the persistence baseline is for comparison only)",
        "target": TARGET_COLUMN,
        "target_description": TARGET_DESCRIPTION,
        "horizon_days": HORIZON_DAYS,
        "unit": "°C",
        "feature_version": FEATURE_VERSION,
        "feature_columns": FEATURE_COLUMNS,
        "locations": sorted(int(x) for x in frame["location_id"].unique()),
        "dataset_range": [frame["date"].min().strftime("%Y-%m-%d"), frame["date"].max().strftime("%Y-%m-%d")],
        "splits": {
            "method": "chronological; purge gap of one day before each boundary; no shuffling",
            "train": _range(parts["train"]), "validation": _range(parts["val"]), "test": _range(parts["test"]),
            "n_train": len(parts["train"]), "n_validation": len(parts["val"]), "n_test": len(parts["test"]),
            "final_model_fitted_on": "train + validation",
        },
        "metrics": {"validation": val_metrics, "test": test_metrics},
        "beats_baseline_on_test": test_metrics[selected]["mae"] < test_metrics[BASELINE]["mae"],
        "interval": interval,
        "feature_effects": _feature_effects(chosen_model),
        "data_quality": quality,
        "limitations": LIMITATIONS,
        "environment": {"python": platform.python_version(), "scikit_learn": sklearn.__version__,
                        "pandas": pd.__version__, "numpy": np.__version__},
        "model_file": model_file,
    }
    joblib.dump({"model": chosen_model, "feature_columns": FEATURE_COLUMNS, "feature_version": FEATURE_VERSION,
                 "version": version, "model_name": selected, "target": TARGET_COLUMN}, out_dir / model_file)
    (out_dir / meta_file).write_text(json.dumps(meta, indent=2), encoding="utf-8")
    (out_dir / "active.json").write_text(
        json.dumps({"version": version, "model_file": model_file, "metadata_file": meta_file}, indent=2), encoding="utf-8")
    return meta


def save_to_db(meta: dict) -> None:
    from sqlalchemy import update

    from app.database.session import Base, SessionLocal, engine
    from app.models.tables import ModelMetric, ModelRun

    Base.metadata.create_all(engine)
    s = meta["splits"]
    d = lambda x: datetime.strptime(x, "%Y-%m-%d").date()  # noqa: E731
    with SessionLocal() as db:
        db.execute(update(ModelRun).values(is_active=False))
        for name in meta["metrics"]["validation"]:
            run = ModelRun(
                version=meta["version"], model_name=name, target=meta["target"], horizon_days=meta["horizon_days"],
                train_start=d(s["train"][0]), train_end=d(s["train"][1]), val_start=d(s["validation"][0]),
                val_end=d(s["validation"][1]), test_start=d(s["test"][0]), test_end=d(s["test"][1]),
                features=json.dumps(meta["feature_columns"]), is_active=(name == meta["selected_model"]),
            )
            db.add(run)
            db.flush()
            for split, key in (("validation", "validation"), ("test", "test")):
                m = meta["metrics"][key][name]
                db.add(ModelMetric(model_run_id=run.id, split=split, mae=m["mae"], rmse=m["rmse"], r2=m["r2"], n_samples=m["n"]))
        db.commit()


def print_report(meta: dict) -> None:
    print(f"\nVersion {meta['version']}  |  data {meta['dataset_range'][0]} -> {meta['dataset_range'][1]}")
    sp = meta["splits"]
    print(f"Train {sp['train'][0]}..{sp['train'][1]} ({sp['n_train']})  Validation {sp['validation'][0]}..{sp['validation'][1]} "
          f"({sp['n_validation']})  Test {sp['test'][0]}..{sp['test'][1]} ({sp['n_test']})")
    print(f"\n{'model':<22}{'val MAE':>9}{'val RMSE':>10}{'test MAE':>10}{'test RMSE':>11}{'test R2':>9}")
    for name in meta["metrics"]["validation"]:
        v, t = meta["metrics"]["validation"][name], meta["metrics"]["test"][name]
        print(f"{name:<22}{v['mae']:>9.2f}{v['rmse']:>10.2f}{t['mae']:>10.2f}{t['rmse']:>11.2f}{t['r2']:>9.3f}")
    print(f"\nSelected (lowest validation MAE): {meta['selected_model']}")
    if not meta["beats_baseline_on_test"]:
        print("WARNING: the selected model did NOT beat the persistence baseline on the test period.")


def main() -> None:
    from app.database.session import SessionLocal
    from ml.data import load_daily_frame

    with SessionLocal() as db:
        daily = load_daily_frame(db)
    if daily.empty:
        raise SystemExit("No data in the database. Run:  python -m app.cli.ingest_history  (from the backend folder)")
    print(f"Loaded {len(daily)} daily records from {daily['location_id'].nunique()} location(s).")
    meta = train_from_frame(daily)
    save_to_db(meta)
    print_report(meta)
    print(f"\nSaved to {SAVED_DIR}")


if __name__ == "__main__":
    main()
