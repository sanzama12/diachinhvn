"""
Security Utilities: Password Hashing (PBKDF2-SHA256), HS256 JWT, RBAC & Feature Flag Guards.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .config import settings
from .hashing import hash_password, verify_password
from ..db.repository import repo

bearer_scheme = HTTPBearer(auto_error=False)

FEATURE_FLAG_KEYS = (
    "perm_state_price",
    "perm_planning_map",
    "perm_heat_index",
    "perm_parcel_vn2000",
    "perm_legal_prescreen",
)

FEATURE_FLAG_LABELS_VI: dict[str, str] = {
    "perm_state_price": "Tra cứu & Thống kê Bảng giá đất Nhà nước (VT1–VT4)",
    "perm_planning_map": "Lớp Bản đồ Quy hoạch công khai & Giải mã loại đất",
    "perm_heat_index": "Bản đồ nhiệt Độ Hot khu vực (0–100)",
    "perm_parcel_vn2000": "Định vị thửa đất VN-2000, OCR Sổ đỏ & Chồng lấn diện tích",
    "perm_legal_prescreen": "Sàng lọc khả năng cấp Sổ đỏ (Luật Đất đai 2024)",
}

__all__ = [
    "FEATURE_FLAG_KEYS",
    "FEATURE_FLAG_LABELS_VI",
    "hash_password",
    "verify_password",
    "create_access_token",
    "decode_access_token",
    "get_current_user",
    "require_approved_user",
    "require_admin",
    "require_feature_flag",
]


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
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_TOKEN", "message": "Phiên đăng nhập không hợp lệ."},
        )
    signing_input = f"{parts[0]}.{parts[1]}".encode("ascii")
    expected_sig = hmac.new(settings.jwt_secret_key.encode("utf-8"), signing_input, hashlib.sha256).digest()
    actual_sig = _b64url_decode(parts[2])
    if not hmac.compare_digest(expected_sig, actual_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "INVALID_SIGNATURE", "message": "Chữ ký phiên đăng nhập không hợp lệ."},
        )
    payload = json.loads(_b64url_decode(parts[1]).decode("utf-8"))
    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_EXPIRED", "message": "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."},
        )
    return payload


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "AUTH_REQUIRED", "message": "Vui lòng đăng nhập để sử dụng DiaChinhVN Pro."},
        )
    payload = decode_access_token(credentials.credentials)
    user = repo.get_user_by_id(str(payload["sub"]))
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "USER_NOT_FOUND", "message": "Tài khoản không còn tồn tại."},
        )
    return user


def require_approved_user(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    if user["status"] == "PENDING_APPROVAL":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ACCOUNT_PENDING_APPROVAL",
                "message": "Tài khoản đang ở trạng thái Chờ Admin phê duyệt.",
            },
        )
    if user["status"] == "SUSPENDED":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "ACCOUNT_SUSPENDED",
                "message": "Tài khoản hiện đang bị tạm khóa. Vui lòng liên hệ Quản trị viên.",
            },
        )
    return user


def require_admin(user: dict[str, Any] = Depends(require_approved_user)) -> dict[str, Any]:
    if user["role"] != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": "ADMIN_REQUIRED", "message": "Chỉ Quản trị viên hệ thống mới có quyền truy cập."},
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
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={
                    "code": "FEATURE_LOCKED_BY_ADMIN",
                    "flag": flag_key,
                    "feature_label": FEATURE_FLAG_LABELS_VI[flag_key],
                    "message": (
                        f"Tính năng '{FEATURE_FLAG_LABELS_VI[flag_key]}' chưa được cấp quyền cho tài khoản của bạn. "
                        "Vui lòng liên hệ Admin để mở khóa."
                    ),
                },
            )
        return user

    return _guard
