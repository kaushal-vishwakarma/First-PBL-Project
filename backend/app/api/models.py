from fastapi import APIRouter, HTTPException

from app.services import model_registry

router = APIRouter(prefix="/models", tags=["models"])


@router.get("/info")
def model_info():
    """Summary of the active trained model, or {"trained": false} if none exists yet."""
    meta = model_registry.load_active_metadata()
    if meta is None:
        return {"trained": False, "message": "No model has been trained yet. Run: python -m ml.train"}
    return model_registry.public_info(meta)


@router.get("/metrics")
def model_metrics():
    """Full evaluation results (validation and test) for every candidate model."""
    meta = model_registry.load_active_metadata()
    if meta is None:
        raise HTTPException(status_code=404, detail="No trained model found. Run: python -m ml.train")
    return {
        "version": meta["version"],
        "selected_model": meta["selected_model"],
        "splits": meta["splits"],
        "metrics": meta["metrics"],
        "feature_effects": meta["feature_effects"],
        "data_quality": meta["data_quality"],
    }
