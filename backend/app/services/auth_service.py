"""Authentication & Account Lifecycle Business Service."""

from __future__ import annotations

import sqlite3
from typing import Any

from ..dtos.auth_dto import LoginRequest, RegisterRequest
from ..middlewares.auth_middleware import create_access_token
from ..models.user_model import sanitize_user
from ..repositories import repo
from ..utils.errors import BadRequestError, ConflictError, UnauthorizedError
from ..utils.hashing import hash_password, verify_password


class AuthService:
    @staticmethod
    def register(payload: RegisterRequest) -> dict[str, Any]:
        if not payload.email and not payload.phone:
            raise BadRequestError(
                "Vui lòng nhập Email hoặc Số điện thoại.",
                code="CONTACT_REQUIRED",
            )
        try:
            user = repo.create_user(
                email=payload.email,
                phone=payload.phone,
                full_name=payload.full_name,
                organization=payload.organization,
                password_hash=hash_password(payload.password),
            )
        except sqlite3.IntegrityError:
            raise ConflictError(
                "Email hoặc Số điện thoại đã được đăng ký.",
                code="ACCOUNT_EXISTS",
            )

        token = create_access_token(user["user_id"], user["role"])
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": sanitize_user(user),
            "message": "Đăng ký thành công. Tài khoản hiện ở trạng thái Chờ Admin phê duyệt.",
        }

    @staticmethod
    def login(payload: LoginRequest) -> dict[str, Any]:
        user = repo.get_user_by_identifier(payload.identifier)
        if not user or not verify_password(payload.password, user["password_hash"]):
            raise UnauthorizedError(
                "Email/SĐT hoặc mật khẩu không chính xác.",
                code="INVALID_CREDENTIALS",
            )
        repo.record_login(user["user_id"])
        token = create_access_token(user["user_id"], user["role"])
        return {
            "access_token": token,
            "token_type": "bearer",
            "user": sanitize_user(user),
        }

    @staticmethod
    def get_profile(user: dict[str, Any]) -> dict[str, Any]:
        return sanitize_user(user)
