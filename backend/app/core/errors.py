import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

log = logging.getLogger("weathercast")


class ApiError(Exception):
    """An error with a safe, user-facing message and an HTTP status code."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


class UpstreamError(ApiError):
    """The external weather provider failed or returned something unusable."""


def register_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def api_error_handler(_: Request, exc: ApiError):
        return JSONResponse(status_code=exc.status_code, content={"detail": exc.message})

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_: Request, exc: RequestValidationError):
        parts = []
        for err in exc.errors():
            loc = ".".join(str(p) for p in err.get("loc", ()) if p not in ("query", "body"))
            parts.append(f"{loc}: {err.get('msg', 'invalid value')}" if loc else err.get("msg", "invalid value"))
        return JSONResponse(status_code=422, content={"detail": "Invalid request. " + "; ".join(parts)})

    @app.exception_handler(Exception)
    async def unexpected_handler(_: Request, exc: Exception):
        log.exception("Unhandled error")  # full trace goes to the server log only
        return JSONResponse(status_code=500, content={"detail": "Unexpected server error."})
