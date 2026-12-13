from pydantic import BaseModel

Num = float | None


class Location(BaseModel):
    id: int | None = None
    name: str
    country: str | None = None
    country_code: str | None = None
    admin1: str | None = None
    latitude: float
    longitude: float
    timezone: str | None = None


class GridLocation(BaseModel):
    latitude: float
    longitude: float
    elevation: Num = None
    timezone: str | None = None
    utc_offset_seconds: int | None = None


class Current(BaseModel):
    time: str
    temperature_c: Num = None
    apparent_c: Num = None
    humidity_pct: Num = None
    wind_kmh: Num = None
    wind_dir_deg: Num = None
    pressure_hpa: Num = None
    precipitation_mm: Num = None
    weather_code: int | None = None


class HourlySeries(BaseModel):
    time: list[str]
    temperature_c: list[Num]
    humidity_pct: list[Num]
    wind_kmh: list[Num]
    precip_probability_pct: list[Num]
    weather_code: list[int | None] | None = None


class DailyForecastSeries(BaseModel):
    time: list[str]
    tmax_c: list[Num]
    tmin_c: list[Num]
    precip_mm: list[Num]
    sunrise: list[str | None] | None = None
    sunset: list[str | None] | None = None
    uv_index_max: list[Num] | None = None
    weather_code: list[int | None] | None = None
    precip_probability_max_pct: list[Num] | None = None
    wind_max_kmh: list[Num] | None = None
    feels_like_max_c: list[Num] | None = None


class ForecastResponse(BaseModel):
    location: GridLocation
    current: Current
    hourly: HourlySeries
    daily: DailyForecastSeries
    source: str
    attribution: str


class CurrentResponse(BaseModel):
    location: GridLocation
    current: Current
    source: str
    attribution: str


class HistoryDaily(BaseModel):
    time: list[str]
    tmax_c: list[Num]
    tmin_c: list[Num]
    tmean_c: list[Num]
    humidity_pct: list[Num]
    precip_mm: list[Num]
    wind_kmh: list[Num]
    pressure_hpa: list[Num]


class HistoryResponse(BaseModel):
    location: GridLocation
    daily: HistoryDaily
    source: str
    granularity: str
    attribution: str


class ReverseLocation(BaseModel):
    name: str
    admin1: str | None = None  # state / region
    country: str | None = None
    country_code: str | None = None
    latitude: float
    longitude: float
    found: bool
    attribution: str


class AirQualityCurrent(BaseModel):
    time: str
    us_aqi: Num = None
    european_aqi: Num = None
    pm2_5: Num = None
    pm10: Num = None
    ozone: Num = None
    nitrogen_dioxide: Num = None
    sulphur_dioxide: Num = None
    carbon_monoxide: Num = None


class AirQualityHourly(BaseModel):
    time: list[str]
    us_aqi: list[Num]
    pm2_5: list[Num]


class AirQualityResponse(BaseModel):
    location: GridLocation
    current: AirQualityCurrent
    hourly: AirQualityHourly
    available: bool
    source: str
    attribution: str
