from datetime import date, datetime, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.database.session import Base, get_db
from app.main import app as fastapi_app
from app.models.tables import Location, ModelMetric, ModelRun, Prediction, WeatherRecord
from app.services import storage


@pytest.fixture
def db():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


def daily(days=3, tmax=30.0, missing_day=None):
    """Synthetic TEST data in the same shape the history service returns."""
    d = {"time": [f"2024-01-{i + 1:02d}" for i in range(days)]}
    for col in storage.VALUE_COLS:
        d[col] = [None if i == missing_day else tmax for i in range(days)]
    return d


def make_location(db):
    return storage.get_or_create_location(db, "Testville", "India", "Asia/Kolkata", 16.8541, 74.5642)


def count(db):
    return db.scalar(select(func.count(WeatherRecord.id)))


def test_location_created_once_and_coordinates_rounded(db):
    a = make_location(db)
    b = storage.get_or_create_location(db, "Testville", "India", "Asia/Kolkata", 16.8541, 74.5642)
    assert a.id == b.id and a.latitude == 16.854
    assert db.scalar(select(func.count(Location.id))) == 1


def test_reinserting_same_days_creates_no_duplicates(db):
    loc = make_location(db)
    storage.upsert_daily_records(db, loc.id, daily(3), "test")
    storage.upsert_daily_records(db, loc.id, daily(3), "test")
    assert count(db) == 3


def test_upsert_updates_existing_values(db):
    loc = make_location(db)
    storage.upsert_daily_records(db, loc.id, daily(2, tmax=30.0), "test")
    storage.upsert_daily_records(db, loc.id, daily(2, tmax=33.5), "test")
    rows = storage.fetch_records(db, loc.id)
    assert [r["tmax_c"] for r in rows] == [33.5, 33.5]


def test_missing_values_stored_as_null(db):
    loc = make_location(db)
    storage.upsert_daily_records(db, loc.id, daily(3, missing_day=1), "test")
    rows = storage.fetch_records(db, loc.id)
    assert rows[1]["tmax_c"] is None and rows[0]["tmax_c"] == 30.0


def test_database_rejects_duplicate_location_date(db):
    loc = make_location(db)
    db.add(WeatherRecord(location_id=loc.id, date=date(2024, 1, 1), source="a", fetched_at=datetime(2024, 1, 1, tzinfo=timezone.utc)))
    db.commit()
    db.add(WeatherRecord(location_id=loc.id, date=date(2024, 1, 1), source="b", fetched_at=datetime(2024, 1, 1, tzinfo=timezone.utc)))
    with pytest.raises(IntegrityError):
        db.commit()


def test_count_and_fetch_respect_date_range(db):
    loc = make_location(db)
    storage.upsert_daily_records(db, loc.id, daily(5), "test")
    assert storage.count_records(db, loc.id, date(2024, 1, 2), date(2024, 1, 4)) == 3
    rows = storage.fetch_records(db, loc.id, date(2024, 1, 2), date(2024, 1, 3))
    assert [r["date"] for r in rows] == [date(2024, 1, 2), date(2024, 1, 3)]


def test_summary_counts_and_missing(db):
    loc = make_location(db)
    storage.upsert_daily_records(db, loc.id, daily(4, missing_day=2), "test")
    s = storage.summary(db)[0]
    assert s["records"] == 4 and s["days_missing"] == 1
    assert s["first_date"] == date(2024, 1, 1) and s["last_date"] == date(2024, 1, 4)


def test_model_tables_enforce_uniqueness(db):
    run = ModelRun(version="v1", model_name="random_forest", target="tmax_next_day")
    db.add(run)
    db.commit()
    db.add(ModelMetric(model_run_id=run.id, split="test", mae=1.0, rmse=1.5, r2=0.5, n_samples=10))
    db.commit()
    db.add(ModelRun(version="v1", model_name="random_forest", target="tmax_next_day"))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
    loc = make_location(db)
    db.add(Prediction(location_id=loc.id, model_run_id=run.id, target_date=date(2024, 1, 2), value=31.0))
    db.commit()
    db.add(Prediction(location_id=loc.id, model_run_id=run.id, target_date=date(2024, 1, 2), value=32.0))
    with pytest.raises(IntegrityError):
        db.commit()


def test_analytics_summary_endpoint(db):
    loc = make_location(db)
    storage.upsert_daily_records(db, loc.id, daily(3), "test")
    fastapi_app.dependency_overrides[get_db] = lambda: db
    try:
        r = TestClient(fastapi_app).get("/api/analytics/summary")
    finally:
        fastapi_app.dependency_overrides.clear()
    body = r.json()
    assert r.status_code == 200 and body["total_records"] == 3
    assert body["first_date"] == "2024-01-01" and body["locations"][0]["name"] == "Testville"
