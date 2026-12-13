from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


_ENV_FILE = Path(__file__).resolve().parents[2] / ".env"  # backend/.env, whatever folder you run from


class Settings(BaseSettings):
    app_name: str = "WeatherCast AI"
    environment: str = "development"
    database_url: str = "sqlite:///./weathercast.sqlite3"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    request_timeout_seconds: float = 10.0
    # Historical archive requests are large (a year of hourly data), so allow more time
    history_timeout_seconds: float = 90.0

    # Open-Meteo endpoints (checked against the official docs, Oct 2026)
    geocoding_url: str = "https://geocoding-api.open-meteo.com/v1/search"
    forecast_url: str = "https://api.open-meteo.com/v1/forecast"
    archive_url: str = "https://archive-api.open-meteo.com/v1/archive"

    # OpenStreetMap Nominatim (reverse geocoding: map click -> place name). Policy: max 1 request/second,
    # an identifying User-Agent, cached results, and an OpenStreetMap credit.
    nominatim_url: str = "https://nominatim.openstreetmap.org/reverse"
    nominatim_user_agent: str = "WeatherCastAI-PBL/1.0 (student project; set NOMINATIM_USER_AGENT in backend/.env with your contact email)"
    reverse_cache_seconds: int = 2592000  # 30 days: place names rarely change

    air_quality_url: str = "https://air-quality-api.open-meteo.com/v1/air-quality"
    # The air-quality server can be slower than the forecast server: wait longer, but only once,
    # so the total stays below the website's own limit and the user sees a clear message.
    air_quality_timeout_seconds: float = 25.0

    # Cache lifetimes (seconds). Free tier: 600/min, 5,000/h, 10,000/day.
    geocode_cache_seconds: int = 86400
    forecast_cache_seconds: int = 600
    history_cache_seconds: int = 21600

    # Longest historical range one API request may ask for (days)
    max_history_days: int = 1830

    model_config = SettingsConfigDict(env_file=_ENV_FILE, extra="ignore")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
