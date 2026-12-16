"""User & RBAC Feature Flag Domain Model."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

FEATURE_FLAG_KEYS: tuple[str, ...] = (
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


@dataclass(frozen=True)
class FeatureFlagsModel:
    perm_state_price: bool = False
    perm_planning_map: bool = False
    perm_heat_index: bool = False
    perm_parcel_vn2000: bool = False
    perm_legal_prescreen: bool = False

    def has_permission(self, flag_key: str) -> bool:
        return bool(getattr(self, flag_key, False))


@dataclass(frozen=True)
class UserModel:
    user_id: str
    full_name: str
    role: str
    status: str
    email: str | None = None
    phone: str | None = None
    organization: str | None = None
    feature_flags: FeatureFlagsModel = field(default_factory=FeatureFlagsModel)


def sanitize_user(user: dict[str, Any]) -> dict[str, Any]:
    """Strip sensitive credential hashes before returning a User Model to the View layer."""
    cleaned = dict(user)
    cleaned.pop("password_hash", None)
    return cleaned
