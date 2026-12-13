from datetime import date

from pydantic import BaseModel


class LocationSummary(BaseModel):
    id: int
    name: str
    country: str | None = None
    latitude: float
    longitude: float
    records: int
    first_date: date | None = None
    last_date: date | None = None
    days_missing: int


class SummaryResponse(BaseModel):
    locations: list[LocationSummary]
    total_records: int
    first_date: date | None = None
    last_date: date | None = None
