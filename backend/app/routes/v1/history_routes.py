"""Declarative Per-User Location History & Bookmarks Routes (/api/v1/history/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query, status

from ...controllers.history_controller import HistoryController
from ...dtos.history_dto import SaveLocationHistoryRequest, UpdateLocationHistoryRequest
from ...middlewares.auth_middleware import require_approved_user

router = APIRouter(prefix="/history", tags=["Location History & Saved Bookmarks"])


@router.get("")
def list_my_history(
    pinned_only: bool = Query(default=False),
    q: str | None = Query(default=None),
    limit: int = Query(default=60, ge=1, le=200),
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return HistoryController.list_history(user, pinned_only, q, limit)


@router.post("", status_code=status.HTTP_201_CREATED)
def save_to_history(
    payload: SaveLocationHistoryRequest,
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return HistoryController.save_history(user, payload)


@router.patch("/{history_id}")
def update_history_item(
    history_id: str,
    payload: UpdateLocationHistoryRequest,
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return HistoryController.update_history(user, history_id, payload)


@router.delete("/{history_id}")
def delete_history_item(
    history_id: str,
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return HistoryController.delete_history(user, history_id)


@router.delete("")
def clear_my_history(
    include_pinned: bool = Query(default=False),
    user: dict[str, Any] = Depends(require_approved_user),
) -> dict[str, Any]:
    return HistoryController.clear_history(user, include_pinned)
