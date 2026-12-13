from datetime import date, datetime, timezone
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app.core.config import get_settings
from app.schemas.weather import AirQualityResponse, CurrentResponse, ForecastResponse, HistoryResponse
from app.services import openmeteo

router = APIRouter(prefix="/weather", tags=["weather"])

Lat = Annotated[float, Query(ge=-90, le=90, description="Latitude (WGS84)")]
Lon = Annotated[float, Query(ge=-180, le=180, description="Longitude (WGS84)")]
EARLIEST = date(1940, 1, 1)  # start of the Open-Meteo historical archive


@router.get("/forecast", response_model=ForecastResponse)
async def forecast(latitude: Lat, longitude: Lon):
    """External forecast from Open-Meteo (NOT produced by our ML model)."""
    return await openmeteo.get_forecast(latitude, longitude)


@router.get("/current", response_model=CurrentResponse)
async def current(latitude: Lat, longitude: Lon):
    data = await openmeteo.get_forecast(latitude, longitude)  # shares the forecast cache
    return {k: data[k] for k in ("location", "current", "source", "attribution")}


@router.get("/air-quality", response_model=AirQualityResponse)
async def air_quality(latitude: Lat, longitude: Lon):
    """Current air quality and a 48-hour outlook (CAMS data via Open-Meteo)."""
    return await openmeteo.get_air_quality(latitude, longitude)


@router.get("/history", response_model=HistoryResponse)
async def history(latitude: Lat, longitude: Lon, start_date: date, end_date: date):
    today = datetime.now(timezone.utc).date()
    max_days = get_settings().max_history_days
    if end_date < start_date:
        raise HTTPException(422, "end_date must be on or after start_date.")
    if start_date < EARLIEST:
        raise HTTPException(422, f"start_date cannot be earlier than {EARLIEST.isoformat()}.")
    if end_date >= today:
        raise HTTPException(422, "end_date must be before today; only complete past days are supported.")
    if (end_date - start_date).days + 1 > max_days:
        raise HTTPException(422, f"Date range too long. Maximum is {max_days} days per request.")
    return await openmeteo.get_history(latitude, longitude, start_date, end_date)
