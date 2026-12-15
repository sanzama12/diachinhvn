"""Integration Test Suite for DiaChinhVN Pro FastAPI Backend."""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

WORKSPACE_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(WORKSPACE_ROOT / "gis-engine"))
sys.path.insert(0, str(WORKSPACE_ROOT / "backend"))

# Use isolated temporary SQLite DB for tests
_TMP_DB = Path(tempfile.gettempdir()) / "diachinhvn_test_suite.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()
os.environ["SQLITE_DB_PATH"] = str(_TMP_DB)

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402

client = TestClient(app)


def _login(identifier: str, password: str) -> dict:
    res = client.post("/api/v1/auth/login", json={"identifier": identifier, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["data"]


def test_health_and_34_provinces() -> None:
    assert client.get("/healthz").json()["provinces_supported"] == 34
    admin_auth = _login("admin@diachinhvn.vn", "Admin@2026")
    headers = {"Authorization": f"Bearer {admin_auth['access_token']}"}

    provs = client.get("/api/v1/provinces", headers=headers)
    assert provs.status_code == 200
    assert provs.json()["meta"]["total"] == 34

    # Search by legacy merged province name ("Bà Rịa") -> resolves to TP. Hồ Chí Minh!
    search_res = client.get("/api/v1/provinces?q=Bà Rịa", headers=headers)
    assert search_res.status_code == 200
    assert any(p["province_code"] == "VN-HCM" for p in search_res.json()["data"])


def test_registration_pending_approval_and_rbac_feature_flags() -> None:
    # 1. Register new user -> defaults to PENDING_APPROVAL
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Lê Quốc Bảo",
            "email": "quocbao@test.vn",
            "phone": "0988777666",
            "password": "Password@2026",
        },
    )
    assert reg.status_code == 201
    new_user = reg.json()["data"]["user"]
    assert new_user["status"] == "PENDING_APPROVAL"
    new_headers = {"Authorization": f"Bearer {reg.json()['data']['access_token']}"}

    # Pending user cannot access workspace endpoints
    blocked = client.get("/api/v1/provinces", headers=new_headers)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "ACCOUNT_PENDING_APPROVAL"

    # 2. Admin approves user (still all 5 flags OFF!)
    admin_headers = {"Authorization": f"Bearer {_login('admin@diachinhvn.vn', 'Admin@2026')['access_token']}"}
    app_res = client.patch(
        f"/api/v1/admin/users/{new_user['user_id']}/status",
        headers=admin_headers,
        json={"status": "APPROVED"},
    )
    assert app_res.status_code == 200
    assert app_res.json()["data"]["status"] == "APPROVED"

    # Approved user can list provinces, but locked out of State Price (perm_state_price=False)
    assert client.get("/api/v1/provinces", headers=new_headers).status_code == 200
    locked = client.get("/api/v1/prices?province_code=VN-HN", headers=new_headers)
    assert locked.status_code == 403
    assert locked.json()["error"]["code"] == "FEATURE_LOCKED_BY_ADMIN"
    assert locked.json()["error"]["flag"] == "perm_state_price"

    # 3. Admin toggles perm_state_price ON in real time -> immediate access!
    toggle = client.patch(
        f"/api/v1/admin/users/{new_user['user_id']}/flags",
        headers=admin_headers,
        json={"perm_state_price": True},
    )
    assert toggle.status_code == 200
    assert toggle.json()["data"]["feature_flags"]["perm_state_price"] is True

    unlocked = client.get("/api/v1/prices?province_code=VN-HN", headers=new_headers)
    assert unlocked.status_code == 200
    assert unlocked.json()["data"]["sync_status"] == "OFFICIAL_SYNCED"
    assert len(unlocked.json()["data"]["items"]) >= 4


def test_zero_hallucination_unsynced_province_and_legal_prescreen() -> None:
    admin_headers = {"Authorization": f"Bearer {_login('admin@diachinhvn.vn', 'Admin@2026')['access_token']}"}

    # Unsynced province (e.g. VN-LD Lâm Đồng) MUST return UNSYNCED and empty list — NEVER fake prices!
    ld_prices = client.get("/api/v1/prices?province_code=VN-LD", headers=admin_headers)
    assert ld_prices.status_code == 200
    assert ld_prices.json()["data"]["sync_status"] == "UNSYNCED"
    assert ld_prices.json()["data"]["items"] == []
    assert "Chưa đồng bộ" in ld_prices.json()["data"]["no_official_source_message"]

    # Parcel VN-2000 analysis in Hà Nội
    parcel_res = client.post(
        "/api/v1/gis/parcel/analyze",
        headers=admin_headers,
        json={
            "province_code": "VN-HN",
            "map_sheet_no": 12,
            "parcel_no": 45,
            "vertices": [
                {"x_northing": 2326370.0, "y_easting": 588400.0},
                {"x_northing": 2326370.0, "y_easting": 588415.0},
                {"x_northing": 2326380.0, "y_easting": 588415.0},
                {"x_northing": 2326380.0, "y_easting": 588400.0},
            ],
        },
    )
    assert parcel_res.status_code == 200
    assert abs(parcel_res.json()["data"]["geometry"]["area_sqm"] - 150.0) < 0.05

    # Legal Prescreening (Luật Đất đai 2024): GREEN vs RED
    green = client.post(
        "/api/v1/legal/prescreen",
        headers=admin_headers,
        json={
            "province_code": "VN-HN",
            "zoning_land_code": "ODT",
            "public_zoning_overlap_pct": 0.0,
            "has_dispute": False,
            "has_acquisition_notice": False,
            "document_status": "HAS_LEGAL_DOCS_ART137",
            "has_vn2000_survey_map": True,
            "satellite_continuity_verified": True,
        },
    )
    assert green.status_code == 200
    assert green.json()["data"]["readiness_level"] == "GREEN"

    red = client.post(
        "/api/v1/legal/prescreen",
        headers=admin_headers,
        json={
            "province_code": "VN-HN",
            "zoning_land_code": "DGT",
            "public_zoning_overlap_pct": 65.0,
            "has_dispute": False,
            "has_acquisition_notice": True,
            "document_status": "NO_DOC_STABLE_BEFORE_2014",
        },
    )
    assert red.status_code == 200
    assert red.json()["data"]["readiness_level"] == "RED"


if __name__ == "__main__":
    test_health_and_34_provinces()
    test_registration_pending_approval_and_rbac_feature_flags()
    test_zero_hallucination_unsynced_province_and_legal_prescreen()
    print("\n=== ALL BACKEND RBAC, ZERO-HALLUCINATION & GIS API TESTS PASSED ===")
