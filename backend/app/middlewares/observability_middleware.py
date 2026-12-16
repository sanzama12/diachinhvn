"""HTTP Observability Middleware: attaches X-Request-ID and appends Server-Timing metrics."""

from __future__ import annotations

import time
import uuid

from fastapi import Request


async def observability_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
    start = time.perf_counter()
    response = await call_next(request)
    elapsed_ms = (time.perf_counter() - start) * 1000.0
    response.headers["X-Request-ID"] = request_id
    existing_timing = response.headers.get("Server-Timing")
    app_metric = f"app;dur={elapsed_ms:.2f}"
    response.headers["Server-Timing"] = f"{existing_timing}, {app_metric}" if existing_timing else app_metric
    return response
