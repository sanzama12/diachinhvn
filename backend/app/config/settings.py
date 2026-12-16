"""Application configuration with safe environment defaults."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    app_name: str = "DiaChinhVN Pro API (MVC Architecture)"
    app_version: str = "2.0.0"
    api_prefix: str = "/api/v1"
    environment: str = os.getenv("ENVIRONMENT", "development")
    database_url: str = os.getenv("DATABASE_URL", "")
    sqlite_path: str = os.getenv(
        "SQLITE_DB_PATH",
        str(Path(__file__).resolve().parents[2] / "diachinhvn_local.db"),
    )
    redis_url: str = os.getenv("REDIS_URL", "")
    martin_public_url: str = os.getenv("MARTIN_PUBLIC_URL", "http://localhost:3001")
    jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "diachinhvn-pro-dev-secret-change-in-production-2026")
    jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "720"))
    cors_origins: tuple[str, ...] = tuple(
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS",
            "http://localhost:3000,http://127.0.0.1:3000",
        ).split(",")
        if origin.strip()
    )


settings = Settings()
