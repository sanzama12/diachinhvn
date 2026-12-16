"""Skinny Per-User Location History & Bookmarks Controller."""

from __future__ import annotations

from typing import Any

from ..dtos.history_dto import SaveLocationHistoryRequest, UpdateLocationHistoryRequest
from ..services.history_service import HistoryService
from ..views.json_view import JsonView


class HistoryController:
    @staticmethod
    def list_history(
        user: dict[str, Any],
        pinned_only: bool,
        q: str | None,
        limit: int,
    ) -> dict[str, Any]:
        items = HistoryService.list_history(user["user_id"], pinned_only=pinned_only, q=q, limit=limit)
        return JsonView.ok(items, meta={"total": len(items)})

    @staticmethod
    def save_history(user: dict[str, Any], payload: SaveLocationHistoryRequest) -> dict[str, Any]:
        return JsonView.ok(HistoryService.save_history(user["user_id"], payload))

    @staticmethod
    def update_history(
        user: dict[str, Any],
        history_id: str,
        payload: UpdateLocationHistoryRequest,
    ) -> dict[str, Any]:
        return JsonView.ok(HistoryService.update_history(user["user_id"], history_id, payload))

    @staticmethod
    def delete_history(user: dict[str, Any], history_id: str) -> dict[str, Any]:
        return JsonView.ok(HistoryService.delete_history(user["user_id"], history_id))

    @staticmethod
    def clear_history(user: dict[str, Any], include_pinned: bool) -> dict[str, Any]:
        return JsonView.ok(HistoryService.clear_history(user["user_id"], include_pinned=include_pinned))
