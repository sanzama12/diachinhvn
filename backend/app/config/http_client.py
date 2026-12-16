"""
Persistent HTTP Connection Pool Manager for DiaChinhVN Pro.

Eliminates per-request TCP + TLS handshake overhead (150-400ms saved per upstream call)
by reusing persistent keep-alive `httpx.AsyncClient` pools bound safely to the active
asyncio event loop (compatible with both Uvicorn production and ephemeral pytest loops).
"""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from typing import AsyncIterator
import weakref

import httpx

_POOL_LIMITS = httpx.Limits(
    max_connections=120,
    max_keepalive_connections=48,
    keepalive_expiry=60.0,
)
_DEFAULT_TIMEOUT = httpx.Timeout(connect=4.0, read=12.0, write=6.0, pool=4.0)

# Map (event_loop, verify_ssl) -> persistent AsyncClient
_CLIENTS_BY_LOOP: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, dict[bool, httpx.AsyncClient]] = (
    weakref.WeakKeyDictionary()
)


def get_http_client(*, verify_ssl: bool = True) -> httpx.AsyncClient:
    """Return a persistent keep-alive httpx.AsyncClient for the current event loop."""
    loop = asyncio.get_running_loop()
    bucket = _CLIENTS_BY_LOOP.get(loop)
    if bucket is None:
        bucket = {}
        _CLIENTS_BY_LOOP[loop] = bucket

    client = bucket.get(verify_ssl)
    if client is None or client.is_closed:
        client = httpx.AsyncClient(
            limits=_POOL_LIMITS,
            timeout=_DEFAULT_TIMEOUT,
            follow_redirects=True,
            verify=verify_ssl,
            headers={"Accept-Encoding": "gzip, deflate"},
        )
        bucket[verify_ssl] = client
    return client


@asynccontextmanager
async def borrow_http_client(*, verify_ssl: bool = True) -> AsyncIterator[httpx.AsyncClient]:
    """Borrow the persistent keep-alive client without closing it on context exit."""
    yield get_http_client(verify_ssl=verify_ssl)


async def close_http_clients() -> None:
    """Gracefully close all pooled AsyncClients on server shutdown."""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    bucket = _CLIENTS_BY_LOOP.pop(loop, None)
    if not bucket:
        return
    for client in bucket.values():
        if not client.is_closed:
            try:
                await client.aclose()
            except Exception:
                pass
