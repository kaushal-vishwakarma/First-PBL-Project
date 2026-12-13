from pydantic import BaseModel, Field


class PredictionRequest(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    name: str | None = Field(default=None, max_length=120)
    country: str | None = Field(default=None, max_length=80)


class PredictionLocation(BaseModel):
    name: str
    latitude: float
    longitude: float
    timezone: str | None = None


class PredictionInterval(BaseModel):
    low: float
    high: float
    level: float
    test_coverage: float | None = None


class PredictionResponse(BaseModel):
    target_variable: str
    description: str
    value: float
    unit: str
    as_of_date: str
    target_date: str
    model_name: str
    model_version: str
    trained_at: str
    expected_error_mae_c: float
    beats_baseline: bool
    interval: PredictionInterval | None = None
    nearest_training_city: str | None = None
    distance_to_training_km: int | None = None
    outside_training_region: bool | None = None
    provider_forecast_tmax_c: float | None = None
    inputs: dict[str, float]
    location: PredictionLocation
    created_at: str
    sources: dict[str, str]
    limitations: list[str]


class MetricSet(BaseModel):
    mae: float
    rmse: float
    r2: float | None = None
    n: int


class BacktestPoint(BaseModel):
    date: str
    actual: float
    predicted: float
    baseline: float


class BacktestResponse(BaseModel):
    location: PredictionLocation
    model_version: str
    model_name: str
    period: list[str]
    in_training_data: bool
    n: int
    model: MetricSet | None = None
    baseline: MetricSet | None = None
    series: list[BacktestPoint]
    note: str


class StoredPrediction(BaseModel):
    location_name: str
    target_date: str
    value: float
    unit: str
    model_name: str
    model_version: str
    created_at: str | None = None
