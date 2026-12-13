import pytest
from fastapi.testclient import TestClient

from app.core.errors import ApiError
from app.main import app
from app.services import reverse_geocode

client = TestClient(app)

SANGLI = {"name": "Sangli", "address": {"city": "Sangli", "state_district": "Sangli", "state": "Maharashtra",
                                        "country": "India", "country_code": "in"}}


@pytest.fixture(autouse=True)
def clear():
    reverse_geocode.cache.clear()
    yield
    reverse_geocode.cache.clear()


def fake(payload, counter=None):
    async def _fetch(lat, lon):
        if counter is not None:
            counter["n"] += 1
        return payload
    return _fetch


def test_parse_gives_name_state_country():
    out = reverse_geocode.parse_reverse(SANGLI, 16.85, 74.56)
    assert (out["name"], out["admin1"], out["country"], out["country_code"], out["found"]) == ("Sangli", "Maharashtra", "India", "IN", True)
    assert out["attribution"].startswith("©")


def test_parse_falls_back_through_village_and_county():
    village = {"address": {"village": "Walwa", "state": "Maharashtra", "country": "India", "country_code": "in"}}
    assert reverse_geocode.parse_reverse(village, 1, 1)["name"] == "Walwa"
    county = {"address": {"county": "Some County", "state": "Texas", "country": "United States", "country_code": "us"}}
    assert reverse_geocode.parse_reverse(county, 1, 1)["name"] == "Some County"


def test_parse_city_state_does_not_repeat_name():
    delhi = {"address": {"city": "Delhi", "state": "Delhi", "country": "India", "country_code": "in"}}
    out = reverse_geocode.parse_reverse(delhi, 28.6, 77.2)
    assert out["name"] == "Delhi" and out["admin1"] is None


@pytest.mark.parametrize("payload", [{"error": "Unable to geocode"}, {}, None, {"address": {}}])
def test_parse_unnamed_areas_such_as_open_water(payload):
    out = reverse_geocode.parse_reverse(payload, 0.0, 0.0)
    assert out["found"] is False and out["name"] == reverse_geocode.UNNAMED and out["country"] is None


def test_reverse_endpoint(monkeypatch):
    monkeypatch.setattr(reverse_geocode, "_fetch", fake(SANGLI))
    r = client.get("/api/locations/reverse", params={"latitude": 16.854, "longitude": 74.564})
    assert r.status_code == 200
    assert r.json()["name"] == "Sangli" and r.json()["admin1"] == "Maharashtra" and r.json()["country"] == "India"


def test_nearby_points_reuse_one_lookup(monkeypatch):
    calls = {"n": 0}
    monkeypatch.setattr(reverse_geocode, "_fetch", fake(SANGLI, calls))
    client.get("/api/locations/reverse", params={"latitude": 16.8541, "longitude": 74.5641})
    client.get("/api/locations/reverse", params={"latitude": 16.8549, "longitude": 74.5649})
    assert calls["n"] == 1


def test_reverse_validates_coordinates():
    assert client.get("/api/locations/reverse", params={"latitude": 95, "longitude": 0}).status_code == 422
    assert client.get("/api/locations/reverse", params={"latitude": 10}).status_code == 422


@pytest.mark.parametrize("status", [429, 502, 504])
def test_reverse_provider_failures(monkeypatch, status):
    async def failing(lat, lon):
        raise ApiError(status, "place-name problem")
    monkeypatch.setattr(reverse_geocode, "_fetch", failing)
    r = client.get("/api/locations/reverse", params={"latitude": 1, "longitude": 1})
    assert r.status_code == status and r.json() == {"detail": "place-name problem"}
