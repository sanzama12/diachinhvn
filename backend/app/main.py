"""Main FastAPI Application for DiaChinhVN Pro."""

from __future__ import annotations

import sys
import time
import uuid
from pathlib import Path
from typing import Any

# Guarantee gis-engine is always on sys.path regardless of invocation working directory
_GIS_ENGINE_DIR = str(Path(__file__).resolve().parents[2].parent / "gis-engine")
if _GIS_ENGINE_DIR not in sys.path:
    sys.path.insert(0, _GIS_ENGINE_DIR)

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .api.v1 import admin, auth, gis, history, market_legal, provinces
from .core.config import settings

app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description=(
        "Nền tảng PropTech & Địa chính toàn quốc Việt Nam (34 Tỉnh/TP sau Nghị quyết 202/2025/QH15, "
        "VN-2000 Helmert 7 tham số QĐ 05/2007/QĐ-BTNMT, Thông tư 08/2024/TT-BTNMT & Zero-Hallucination Policy)."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_origins) + ["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Server-Timing", "X-Planning-Alert", "X-Request-ID"],
)


@app.middleware("http")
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


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    if isinstance(exc.detail, dict):
        error_body = exc.detail
    else:
        error_body = {"code": "HTTP_ERROR", "message": str(exc.detail)}
    return JSONResponse(
        status_code=exc.status_code,
        content={"success": False, "error": error_body},
    )


@app.get("/healthz", tags=["System"])
def healthz() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "provinces_supported": 34,
    }


app.include_router(auth.router, prefix=settings.api_prefix)
app.include_router(provinces.router, prefix=settings.api_prefix)
app.include_router(gis.router, prefix=settings.api_prefix)
app.include_router(market_legal.router, prefix=settings.api_prefix)
app.include_router(history.router, prefix=settings.api_prefix)
app.include_router(admin.router, prefix=settings.api_prefix)
