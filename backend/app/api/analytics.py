from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database.session import get_db
from app.schemas.analytics import SummaryResponse
from app.services import storage

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary", response_model=SummaryResponse)
def analytics_summary(db: Session = Depends(get_db)):
    """What is stored in our own database (the training dataset)."""
    locs = storage.summary(db)
    firsts = [l["first_date"] for l in locs if l["first_date"]]
    lasts = [l["last_date"] for l in locs if l["last_date"]]
    return {
        "locations": locs,
        "total_records": sum(l["records"] for l in locs),
        "first_date": min(firsts) if firsts else None,
        "last_date": max(lasts) if lasts else None,
    }
