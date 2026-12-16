"""
JSON View / Presenter Layer for DiaChinhVN Pro MVC API.

Centralizes response envelope formatting, HTTP timing/caching headers, and error serialization
so Controllers remain skinny and View formatting is decoupled from business logic.
"""

from __future__ import annotations

from typing import Any

from fastapi import Response
from fastapi.responses import JSONResponse


class JsonView:
    """Stateless JSON presenter enforcing consistent `{success, data, meta}` and `{success, error}` views."""

    @staticmethod
    def ok(data: Any, *, meta: dict[str, Any] | None = None) -> dict[str, Any]:
        body: dict[str, Any] = {"success": True, "data": data}
        if meta is not None:
            body["meta"] = meta
        return body

    @staticmethod
    def error(status_code: int, error_body: dict[str, Any]) -> JSONResponse:
        return JSONResponse(
            status_code=status_code,
            content={"success": False, "error": error_body},
        )

    @staticmethod
    def attach_planning_headers(
        response: Response,
        *,
        metric_name: str,
        latency_ms: float | None = None,
        alert_level: str | None = None,
        cache_control: str | None = None,
    ) -> None:
        if latency_ms is not None:
            response.headers["Server-Timing"] = f"{metric_name};dur={latency_ms}"
        if alert_level:
            response.headers["X-Planning-Alert"] = alert_level
        if cache_control:
            response.headers["Cache-Control"] = cache_control
