import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import app.models  # noqa: F401  (registers tables)
from app.api import analytics, health, locations, models, predictions, weather
from app.core.config import get_settings
from app.core.errors import register_handlers
from app.database.session import Base, engine

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")

settings = get_settings()

@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        Base.metadata.create_all(engine)  # creates missing tables; never deletes data
    except Exception:
        logging.getLogger("weathercast").exception("Could not initialise the database")
    yield


app = FastAPI(title=settings.app_name, version="0.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)
register_handlers(app)

for router in (health.router, locations.router, weather.router, analytics.router, predictions.router, models.router):
    app.include_router(router, prefix="/api")
