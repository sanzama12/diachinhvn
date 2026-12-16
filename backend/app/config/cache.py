"""
High-Speed Bounded LRU + Singleflight Async Coalescing + SWR Spatial Cache.

Design goals (per high-speed-api-database-design):
- O(1) bounded LRU (`OrderedDict`) preventing unbounded RAM growth from PNG tiles / GeoJSON.
- Singleflight async request coalescing (`get_or_compute_async`): N simultaneous requests for
  the same cold key trigger exactly ONE upstream network call and share its result.
- Stale-While-Revalidate (SWR): serves slightly stale cached entries in < 0.1ms while
  triggering one deduplicated background refresh task.
"""

from __future__ import annotations

import asyncio
from collections import OrderedDict
import threading
import time
from typing import Any, Awaitable, Callable, TypeVar

T = TypeVar("T")


class SpatialCache:
    def __init__(self, max_entries: int = 3000) -> None:
        self._max_entries = max_entries
        # key -> (fresh_until, stale_until, value)
        self._store: OrderedDict[str, tuple[float, float, Any]] = OrderedDict()
        self._lock = threading.Lock()
        # (loop_id, key) -> in-flight asyncio.Task for singleflight coalescing
        self._inflight: dict[tuple[int, str], asyncio.Task[Any]] = {}
        # Lightweight telemetry counters
        self.hits = 0
        self.misses = 0
        self.swr_hits = 0
        self.coalesced = 0

    def _evict_if_needed_locked(self) -> None:
        while len(self._store) > self._max_entries:
            self._store.popitem(last=False)

    def get(self, key: str) -> tuple[Any, bool]:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry and entry[0] > now:
                self._store.move_to_end(key)
                self.hits += 1
                return entry[2], True
        return None, False

    def set(self, key: str, value: Any, ttl_seconds: int, *, stale_seconds: int = 0) -> None:
        now = time.monotonic()
        fresh_until = now + max(1, ttl_seconds)
        stale_until = fresh_until + max(0, stale_seconds)
        with self._lock:
            self._store[key] = (fresh_until, stale_until, value)
            self._store.move_to_end(key)
            self._evict_if_needed_locked()

    def get_or_compute(self, key: str, ttl_seconds: int, producer: Callable[[], T]) -> tuple[T, bool]:
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry and entry[0] > now:
                self._store.move_to_end(key)
                self.hits += 1
                return entry[2], True
            self.misses += 1
        value = producer()
        if value is not None:
            self.set(key, value, ttl_seconds)
        return value, False

    async def get_or_compute_async(
        self,
        key: str,
        ttl_seconds: int,
        producer: Callable[[], Awaitable[T]],
        *,
        stale_seconds: int = 0,
        should_cache: Callable[[T], bool] | None = None,
    ) -> tuple[T, bool]:
        """
        Async singleflight + Stale-While-Revalidate cache lookup.
        Returns `(value, cache_hit)`.
        """
        now = time.monotonic()
        loop = asyncio.get_running_loop()
        inflight_key = (id(loop), key)

        stale_value: Any = None
        is_stale_hit = False

        with self._lock:
            entry = self._store.get(key)
            if entry is not None:
                fresh_until, stale_until, val = entry
                if fresh_until > now:
                    self._store.move_to_end(key)
                    self.hits += 1
                    return val, True
                if stale_until > now:
                    self._store.move_to_end(key)
                    self.swr_hits += 1
                    stale_value = val
                    is_stale_hit = True

        async def _run_and_store() -> T:
            try:
                val = await producer()
                allow = should_cache(val) if should_cache is not None else (val is not None)
                if allow:
                    self.set(key, val, ttl_seconds, stale_seconds=stale_seconds)
                return val
            finally:
                existing = self._inflight.get(inflight_key)
                if existing is not None and existing is asyncio.current_task():
                    self._inflight.pop(inflight_key, None)

        if is_stale_hit:
            # Trigger at most ONE background refresh if none is running
            existing_bg = self._inflight.get(inflight_key)
            if existing_bg is None or existing_bg.done():
                bg_task = asyncio.create_task(_run_and_store())
                self._inflight[inflight_key] = bg_task
                bg_task.add_done_callback(lambda t: t.exception() if not t.cancelled() else None)
            return stale_value, True

        # Cold miss: singleflight coalesce concurrent callers on the same key!
        existing_task = self._inflight.get(inflight_key)
        if existing_task is not None and not existing_task.done():
            self.coalesced += 1
            val = await asyncio.shield(existing_task)
            return val, True

        with self._lock:
            self.misses += 1

        task = asyncio.create_task(_run_and_store())
        self._inflight[inflight_key] = task
        val = await task
        return val, False

    def invalidate_prefix(self, prefix: str) -> int:
        with self._lock:
            keys = [k for k in self._store if k.startswith(prefix)]
            for k in keys:
                del self._store[k]
            return len(keys)

    def clear(self) -> None:
        with self._lock:
            self._store.clear()

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {
                "entries": len(self._store),
                "max_entries": self._max_entries,
                "hits": self.hits,
                "misses": self.misses,
                "swr_hits": self.swr_hits,
                "coalesced": self.coalesced,
            }


spatial_cache = SpatialCache(max_entries=3000)
