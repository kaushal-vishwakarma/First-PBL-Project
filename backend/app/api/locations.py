from typing import Annotated

from fastapi import APIRouter, Query

from app.schemas.weather import Location, ReverseLocation
from app.services import openmeteo, reverse_geocode

router = APIRouter(prefix="/locations", tags=["locations"])


@router.get("/search", response_model=list[Location])
async def search_locations(q: str = Query(..., min_length=2, max_length=100, description="City name")):
    return await openmeteo.search_locations(q)


@router.get("/reverse", response_model=ReverseLocation)
async def reverse_location(
    latitude: Annotated[float, Query(ge=-90, le=90)],
    longitude: Annotated[float, Query(ge=-180, le=180)],
):
    """Name, state and country for a point on the map (OpenStreetMap Nominatim)."""
    return await reverse_geocode.reverse(latitude, longitude)
