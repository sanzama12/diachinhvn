"""Main FastAPI MVC Application Bootstrap for DiaChinhVN Pro."""

from __future__ import annotations

import sys
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

# Guarantee gis-engine is always on sys.path regardless of invocation working directory
_GIS_ENGINE_DIR = str(Path(__file__).resolve().parents[2].parent / "gis-engine")
if _GIS_ENGINE_DIR not in sys.path:
    sys.path.insert(0, _GIS_ENGINE_DIR)

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from .config.cache import spatial_cache
from .config.http_client import close_http_clients
from .config.settings import settings
from .middlewares import observability_middleware, register_error_handlers
from .routes import api_v1_router


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    # Startup warmup: pre-build RAM O(1) spatial grid index so the very first click is < 1ms
    from .services.fast_planning_service import fast_planning_index

    fast_planning_index._ensure_built()
    try:
        yield
    finally:
        await close_http_clients()


def create_app() -> FastAPI:
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=_lifespan,
        description=(
            "Nền tảng PropTech & Địa chính toàn quốc Việt Nam theo chuẩn kiến trúc MVC + Service Layer "
            "(34 Tỉnh/TP sau Nghị quyết 202/2025/QH15, VN-2000 Helmert 7 tham số QĐ 05/2007/QĐ-BTNMT, "
            "Thông tư 08/2024/TT-BTNMT & Zero-Hallucination Policy)."
        ),
    )

    # GZip compresses large GeoJSON / planning / listing payloads by 75-85%
    application.add_middleware(GZipMiddleware, minimum_size=512, compresslevel=5)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins) + ["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["Server-Timing", "X-Planning-Alert", "X-Request-ID"],
    )
    application.middleware("http")(observability_middleware)
    register_error_handlers(application)

    @application.get("/healthz", tags=["System"])
    def healthz() -> dict[str, Any]:
        return {
            "status": "ok",
            "architecture": "MVC + Service Layer",
            "service": settings.app_name,
            "version": settings.app_version,
            "provinces_supported": 34,
            "cache_stats": spatial_cache.stats(),
        }

    application.include_router(api_v1_router, prefix=settings.api_prefix)
    return application


app = create_app()
