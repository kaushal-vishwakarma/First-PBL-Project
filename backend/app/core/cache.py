"""Tiny in-memory TTL cache. Fine for one backend process (dev / PBL demo)."""
import time
from typing import Any


class TTLCache:
    def __init__(self, maxsize: int = 512):
        self._data: dict[Any, tuple[float, Any]] = {}
        self._maxsize = maxsize

    def get(self, key):
        item = self._data.get(key)
        if item is None:
            return None
        expires, value = item
        if expires < time.monotonic():
            del self._data[key]
            return None
        return value

    def set(self, key, value, ttl_seconds: float) -> None:
        if len(self._data) >= self._maxsize and key not in self._data:
            oldest = min(self._data, key=lambda k: self._data[k][0])
            del self._data[oldest]
        self._data[key] = (time.monotonic() + ttl_seconds, value)

    def clear(self) -> None:
        self._data.clear()
