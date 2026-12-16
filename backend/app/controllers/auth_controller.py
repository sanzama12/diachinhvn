"""Skinny Authentication Controller."""

from __future__ import annotations

from typing import Any

from ..dtos.auth_dto import LoginRequest, RegisterRequest
from ..services.auth_service import AuthService
from ..views.json_view import JsonView


class AuthController:
    @staticmethod
    def register(payload: RegisterRequest) -> dict[str, Any]:
        return JsonView.ok(AuthService.register(payload))

    @staticmethod
    def login(payload: LoginRequest) -> dict[str, Any]:
        return JsonView.ok(AuthService.login(payload))

    @staticmethod
    def get_me(user: dict[str, Any]) -> dict[str, Any]:
        return JsonView.ok(AuthService.get_profile(user))
