"""Declarative Authentication Routes (/api/v1/auth/*)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, status

from ...controllers.auth_controller import AuthController
from ...dtos.auth_dto import LoginRequest, RegisterRequest
from ...middlewares.auth_middleware import get_current_user

router = APIRouter(prefix="/auth", tags=["Authentication & RBAC"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest) -> dict[str, Any]:
    return AuthController.register(payload)


@router.post("/login")
def login(payload: LoginRequest) -> dict[str, Any]:
    return AuthController.login(payload)


@router.get("/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return AuthController.get_me(user)
