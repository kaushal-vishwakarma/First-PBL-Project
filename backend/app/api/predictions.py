from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.schemas.prediction import BacktestResponse, PredictionRequest, PredictionResponse, StoredPrediction
from app.services import prediction

router = APIRouter(prefix="/predictions", tags=["predictions"])


@router.post("/temperature", response_model=PredictionResponse)
async def predict_temperature(req: PredictionRequest, db: Session = Depends(get_db)):
    """Next-day maximum temperature from OUR trained model (not the external forecast)."""
    return await prediction.predict_temperature(db, req.latitude, req.longitude, req.name, req.country)


@router.get("/backtest", response_model=BacktestResponse)
def backtest(location_id: int = Query(..., ge=1), db: Session = Depends(get_db)):
    """Actual vs predicted for the held-out test period of one stored location."""
    return prediction.run_backtest(db, location_id)


@router.get("/recent", response_model=list[StoredPrediction])
def recent(limit: int = Query(20, ge=1, le=100), db: Session = Depends(get_db)):
    return prediction.recent_predictions(db, limit)
