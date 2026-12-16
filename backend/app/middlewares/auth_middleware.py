"""
Authentication, HS256 JWT, RBAC & Real-Time Feature Flag Middleware Guards.

Raises pure domain errors (`UnauthorizedError`, `ForbiddenError`) handled globally
by `error_middleware` and serialized via `JsonView`.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from typing import Any

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from ..config.settings import settings
from ..models.user_model import FEATURE_FLAG_KEYS, FEATURE_FLAG_LABELS_VI
from ..repositories import repo
from ..utils.errors import ForbiddenError, UnauthorizedError

bearer_scheme = HTTPBearer(auto_error=False)


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(user_id: str, role: str) -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    now = int(time.time())
    payload = _b64url_encode(
        json.dumps(
            {
                "sub": user_id,
                "role": role,
                "iat": now,
                "exp": now + settings.jwt_expire_minutes * 60,
            },
            separators=(",", ":"),
        ).encode()
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    sig = hmac.new(settings.jwt_secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict[str, Any]:
    parts = token.split(".")
    if len(parts) != 3:
        raise UnauthorizedError("Phiên đăng nhập không hợp lệ.", code="INVALID_TOKEN")
    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    expected_sig = hmac.new(settings.jwt_secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    actual_sig = _b64url_decode(parts[2])
    if not hmac.compare_digest(expected_sig, actual_sig):
        raise UnauthorizedError("Chữ ký phiên đăng nhập không hợp lệ.", code="INVALID_SIGNATURE")
    payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    if int(payload.get("exp", 0)) < int(time.time()):
        raise UnauthorizedError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", code="TOKEN_EXPIRED")
    return payload


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if not credentials or not credentials.credentials:
        raise UnauthorizedError("Vui lòng đăng nhập để sử dụng DiaChinhVN Pro.", code="AUTH_REQUIRED")
    payload = decode_access_token(credentials.credentials)
    user = repo.get_user_by_id(str(payload["sub"]))
    if not user:
        raise UnauthorizedError("Tài khoản không còn tồn tại.", code="USER_NOT_FOUND")
    return user


def require_approved_user(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["status"] == "PENDING_APPROVAL":
        raise ForbiddenError(
            "Tài khoản đang ở trạng thái Chờ Admin phê duyệt.",
            code="ACCOUNT_PENDING_APPROVAL",
        )
    if user["status"] == "SUSPENDED":
        raise ForbiddenError(
            "Tài khoản hiện đang bị tạm khóa. Vui lòng liên hệ Quản trị viên.",
            code="ACCOUNT_SUSPENDED",
        )
    return user


def require_admin(user: dict[str, Any] = Depends(require_approved_user)) -> dict[str, Any]:
    if user["role"] != "ADMIN":
        raise ForbiddenError(
            "Chỉ Quản trị viên hệ thống mới có quyền truy cập.",
            code="ADMIN_REQUIRED",
        )
    return user


def require_feature_flag(flag_key: str):
    """Dependency enforcing per-user real-time Feature Flag access control."""
    if flag_key not in FEATURE_FLAG_KEYS:
        raise ValueError(f"Unknown feature flag: {flag_key}")

    def _guard(user: dict[str, Any] = Depends(require_approved_user)) -> dict[str, Any]:
        if user["role"] == "ADMIN":
            return user
        flags = user.get("feature_flags", {})
        if not bool(flags.get(flag_key, False)):
            raise ForbiddenError(
                (
                    f"Tính năng '{FEATURE_FLAG_LABELS_VI[flag_key]}' chưa được cấp quyền cho tài khoản của bạn. "
                    "Vui lòng liên hệ Admin để mở khóa."
                ),
                code="FEATURE_LOCKED_BY_ADMIN",
                extra={
                    "flag": flag_key,
                    "feature_label": FEATURE_FLAG_LABELS_VI[flag_key],
                },
            )
        return user

    return _guard
