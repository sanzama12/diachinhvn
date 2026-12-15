"""Authentication & Session endpoints (/api/v1/auth)."""

from __future__ import annotations

import sqlite3
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status

from ...core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from ...db.repository import repo
from ...schemas.api_models import LoginRequest, RegisterRequest

router = APIRouter(prefix="/auth", tags=["Authentication & RBAC"])


def _sanitize_user(user: dict[str, Any]) -> dict[str, Any]:
    cleaned = dict(user)
    cleaned.pop("password_hash", None)
    return cleaned


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest) -> dict[str, Any]:
    if not payload.email and not payload.phone:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "CONTACT_REQUIRED", "message": "Vui lòng nhập Email hoặc Số điện thoại."},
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
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "ACCOUNT_EXISTS", "message": "Email hoặc Số điện thoại đã được đăng ký."},
        )

    token = create_access_token(user["user_id"], user["role"])
    return {
        "success": True,
        "data": {
            "access_token": token,
            "token_type": "bearer",
            "user": _sanitize_user(user),
            "message": "Đăng ký thành công. Tài khoản hiện ở trạng thái Chờ Admin phê duyệt.",
        },
    }


@router.post("/login")
def login(payload: LoginRequest) -> dict[str, Any]:
    user = repo.get_user_by_identifier(payload.identifier)
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_CREDENTIALS", "message": "Email/SĐT hoặc mật khẩu không chính xác."},
        )

    repo.record_login(user["user_id"])
    token = create_access_token(user["user_id"], user["role"])
    return {
        "success": True,
        "data": {
            "access_token": token,
            "token_type": "bearer",
            "user": _sanitize_user(user),
        },
    }


@router.get("/me")
def get_me(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    return {
        "success": True,
        "data": _sanitize_user(user),
    }
