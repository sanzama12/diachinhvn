"""Main FastAPI MVC Application Bootstrap for DiaChinhVN Pro."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

# Guarantee gis-engine is always on sys.path regardless of invocation working directory
_GIS_ENGINE_DIR = str(Path(__file__).resolve().parents[2].parent / "gis-engine")
if _GIS_ENGINE_DIR not in sys.path:
    sys.path.insert(0, _GIS_ENGINE_DIR)

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config.settings import settings
from .middlewares import observability_middleware, register_error_handlers
from .routes import api_v1_router


def create_app() -> FastAPI:
    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        description=(
            "Nền tảng PropTech & Địa chính toàn quốc Việt Nam theo chuẩn kiến trúc MVC + Service Layer "
            "(34 Tỉnh/TP sau Nghị quyết 202/2025/QH15, VN-2000 Helmert 7 tham số QĐ 05/2007/QĐ-BTNMT, "
            "Thông tư 08/2024/TT-BTNMT & Zero-Hallucination Policy)."
        ),
    )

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
        }

    application.include_router(api_v1_router, prefix=settings.api_prefix)
    return application


app = create_app()
