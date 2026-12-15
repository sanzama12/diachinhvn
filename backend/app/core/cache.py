"""Low-latency TTL Cache with prefix invalidation (Redis-ready + in-memory fallback)."""

from __future__ import annotations

import threading
import time
from typing import Any, Callable, TypeVar

T = TypeVar("T")


class SpatialCache:
    def __init__(self) -> None:
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get_or_compute(self, key: str, ttl_seconds: int, producer: Callable[[], T]) -> tuple[T, bool]:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry and entry[0] > now:
                return entry[1], True
        value = producer()
        with self._lock:
            self._store[key] = (now + ttl_seconds, value)
        return value, False

    def invalidate_prefix(self, prefix: str) -> int:
        with self._lock:
            keys = [k for k in self._store if k.startswith(prefix)]
            for k in keys:
                del self._store[k]
            return len(keys)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()


spatial_cache = SpatialCache()
