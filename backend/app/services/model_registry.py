"""Reads the trained model's saved metadata (written by `python -m ml.train`)."""
import json
from pathlib import Path

# backend/app/services/ -> project root / ml / saved_models
MODEL_DIR = Path(__file__).resolve().parents[3] / "ml" / "saved_models"


def load_active_metadata(model_dir: Path | None = None) -> dict | None:
    base = Path(model_dir) if model_dir else MODEL_DIR
    try:
        active = json.loads((base / "active.json").read_text(encoding="utf-8"))
        return json.loads((base / active["metadata_file"]).read_text(encoding="utf-8"))
    except (OSError, ValueError, KeyError):
        return None


def public_info(meta: dict) -> dict:
    chosen = meta["selected_model"]
    sp = meta["splits"]
    test = meta["metrics"]["test"]
    val = meta["metrics"]["validation"]
    rng = lambda r: f"{r[0]} to {r[1]}"  # noqa: E731
    return {
        "trained": True,
        "model_name": chosen,
        "version": meta["version"],
        "trained_at": meta["trained_at"],
        "target": meta["target_description"],
        "horizon": f"{meta['horizon_days']} day",
        "train_range": rng(sp["train"]),
        "validation_range": rng(sp["validation"]),
        "test_range": rng(sp["test"]),
        "dataset_range": rng(meta["dataset_range"]),
        "n_train": sp["n_train"], "n_validation": sp["n_validation"], "n_test": sp["n_test"],
        "metrics": {k: test[chosen][k] for k in ("mae", "rmse", "r2")},
        "baseline_metrics": {k: test["persistence_baseline"][k] for k in ("mae", "rmse", "r2")},
        "beats_baseline": meta["beats_baseline_on_test"],
        "interval": meta.get("interval"),
        "comparison": [{"model": m, "validation": val[m], "test": test[m]} for m in val],
        "feature_columns": meta["feature_columns"],
        "limitations": meta["limitations"],
    }
