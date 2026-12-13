"""Load the stored daily records from the database."""
import pandas as pd
from sqlalchemy import select

from app.models.tables import WeatherRecord

COLUMNS = ["location_id", "date", "tmax_c", "tmin_c", "tmean_c", "humidity_pct", "precip_mm", "wind_kmh", "pressure_hpa"]


def load_daily_frame(db) -> pd.DataFrame:
    rows = db.execute(select(*[getattr(WeatherRecord, c) for c in COLUMNS])).all()
    return pd.DataFrame([tuple(r) for r in rows], columns=COLUMNS)
