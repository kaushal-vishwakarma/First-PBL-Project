"""Database schema (SQLAlchemy 2.0). Works on PostgreSQL and SQLite."""
from datetime import date, datetime

from sqlalchemy import Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base


class Location(Base):
    __tablename__ = "locations"
    __table_args__ = (UniqueConstraint("latitude", "longitude", name="uq_location_coords"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    country: Mapped[str | None] = mapped_column(String(80))
    timezone: Mapped[str | None] = mapped_column(String(64))
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)

    records: Mapped[list["WeatherRecord"]] = relationship(back_populates="location", cascade="all, delete-orphan")


class WeatherRecord(Base):
    """One row per location per day. The UNIQUE constraint prevents duplicates and
    also creates the (location_id, date) index used by range queries."""

    __tablename__ = "weather_records"
    __table_args__ = (UniqueConstraint("location_id", "date", name="uq_weather_location_date"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="CASCADE"), nullable=False)
    date: Mapped[date] = mapped_column(Date, nullable=False)
    tmax_c: Mapped[float | None] = mapped_column(Float)
    tmin_c: Mapped[float | None] = mapped_column(Float)
    tmean_c: Mapped[float | None] = mapped_column(Float)
    humidity_pct: Mapped[float | None] = mapped_column(Float)
    precip_mm: Mapped[float | None] = mapped_column(Float)
    wind_kmh: Mapped[float | None] = mapped_column(Float)
    pressure_hpa: Mapped[float | None] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(80), nullable=False)
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    location: Mapped[Location] = relationship(back_populates="records")


class ModelRun(Base):
    """One trained model (filled by the ML pipeline in Step 6)."""

    __tablename__ = "model_runs"
    __table_args__ = (UniqueConstraint("version", "model_name", name="uq_model_version_name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    version: Mapped[str] = mapped_column(String(40), nullable=False)
    model_name: Mapped[str] = mapped_column(String(80), nullable=False)
    target: Mapped[str] = mapped_column(String(60), nullable=False)
    horizon_days: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    trained_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    train_start: Mapped[date | None] = mapped_column(Date)
    train_end: Mapped[date | None] = mapped_column(Date)
    val_start: Mapped[date | None] = mapped_column(Date)
    val_end: Mapped[date | None] = mapped_column(Date)
    test_start: Mapped[date | None] = mapped_column(Date)
    test_end: Mapped[date | None] = mapped_column(Date)
    features: Mapped[str | None] = mapped_column(Text)  # JSON list of feature names, in training order
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    metrics: Mapped[list["ModelMetric"]] = relationship(back_populates="run", cascade="all, delete-orphan")


class ModelMetric(Base):
    """Evaluation results, always computed by evaluate.py on held-out data."""

    __tablename__ = "model_metrics"
    __table_args__ = (UniqueConstraint("model_run_id", "split", name="uq_metric_run_split"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    model_run_id: Mapped[int] = mapped_column(ForeignKey("model_runs.id", ondelete="CASCADE"), nullable=False)
    split: Mapped[str] = mapped_column(String(20), nullable=False)  # 'validation' or 'test'
    mae: Mapped[float | None] = mapped_column(Float)
    rmse: Mapped[float | None] = mapped_column(Float)
    r2: Mapped[float | None] = mapped_column(Float)
    n_samples: Mapped[int | None] = mapped_column(Integer)

    run: Mapped[ModelRun] = relationship(back_populates="metrics")


class Prediction(Base):
    __tablename__ = "predictions"
    __table_args__ = (UniqueConstraint("location_id", "model_run_id", "target_date", name="uq_prediction"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    location_id: Mapped[int] = mapped_column(ForeignKey("locations.id", ondelete="CASCADE"), nullable=False)
    model_run_id: Mapped[int] = mapped_column(ForeignKey("model_runs.id", ondelete="CASCADE"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    target_date: Mapped[date] = mapped_column(Date, nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    unit: Mapped[str] = mapped_column(String(10), nullable=False, default="°C")
