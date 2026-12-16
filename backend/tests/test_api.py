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

    # Unsynced province (e.g. VN-CM Cà Mau) MUST return UNSYNCED and empty list — NEVER fake prices!
    cm_prices = client.get("/api/v1/prices?province_code=VN-CM", headers=admin_headers)
    assert cm_prices.status_code == 200
    assert cm_prices.json()["data"]["sync_status"] == "UNSYNCED"
    assert cm_prices.json()["data"]["items"] == []
    assert "Chưa đồng bộ" in cm_prices.json()["data"]["no_official_source_message"]

    # Newly verified province VN-LD (Lâm Đồng + La Gi / Xã Tân Hải QĐ 34/2024 & QĐ 68/2024) MUST be OFFICIAL_SYNCED!
    ld_prices = client.get("/api/v1/prices?province_code=VN-LD", headers=admin_headers)
    assert ld_prices.status_code == 200
    assert ld_prices.json()["data"]["sync_status"] == "OFFICIAL_SYNCED"
    assert len(ld_prices.json()["data"]["items"]) >= 7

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


def test_fast_planning_ram_lookup_3_tier_alerts_and_tt08_decoder() -> None:
    admin_headers = {"Authorization": f"Bearer {_login('admin@diachinhvn.vn', 'Admin@2026')['access_token']}"}

    # 1. Local-only unsynced coordinate -> MUST trigger UNPUBLISHED_ALERT in RAM (< 20ms) with Server-Timing header
    unpub = client.get(
        "/api/v1/gis/planning/fast-lookup?lat=21.0285&lng=105.8542&province_code=VN-HN&multi_source=false",
        headers=admin_headers,
    )
    assert unpub.status_code == 200, unpub.text
    assert "planning-ram;dur=" in unpub.headers.get("server-timing", "")
    assert unpub.headers.get("x-planning-alert") == "UNPUBLISHED_ALERT"
    u_data = unpub.json()["data"]
    assert u_data["alert_level"] == "UNPUBLISHED_ALERT"
    assert u_data["is_official_public_data"] is False
    assert u_data["unpublished_alert"]["is_alert"] is True
    assert u_data["latency_ms"] < 20.0

    # 2. Admin imports an official ODT polygon & an overlapping DGT road-widening polygon -> RAM auto-invalidates!
    odt_imp = client.post(
        "/api/v1/admin/import/zoning",
        headers=admin_headers,
        json={
            "province_code": "VN-HN",
            "land_code": "ODT",
            "zone_name": "Phân khu đô thị H1-1B (Ô đất ở đô thị thử nghiệm)",
            "planning_period": "2021-2030",
            "plan_scale": "1/2000",
            "wgs84_ring": [
                [105.8400, 21.0200],
                [105.8460, 21.0200],
                [105.8460, 21.0260],
                [105.8400, 21.0260],
                [105.8400, 21.0200],
            ],
            "source_agency": "UBND TP. Hà Nội",
            "legal_document": "QĐ 1357/QĐ-UBND (Quy hoạch phân khu H1-1B)",
            "effective_date": "2021-03-19",
            "official_url": "https://quyhoach.hanoi.vn",
        },
    )
    assert odt_imp.status_code == 201, odt_imp.text
    assert odt_imp.json()["data"]["area_sqm"] > 1000

    dgt_imp = client.post(
        "/api/v1/admin/import/zoning",
        headers=admin_headers,
        json={
            "province_code": "VN-HN",
            "land_code": "DGT",
            "zone_name": "Hành lang mở rộng đường giao thông H1-1B",
            "planning_period": "2021-2030",
            "plan_scale": "1/2000",
            "wgs84_ring": [
                [105.8440, 21.0240],
                [105.8470, 21.0240],
                [105.8470, 21.0270],
                [105.8440, 21.0270],
                [105.8440, 21.0240],
            ],
            "source_agency": "UBND TP. Hà Nội",
            "legal_document": "QĐ 1357/QĐ-UBND (Chỉ giới đường đỏ H1-1B)",
            "effective_date": "2021-03-19",
            "official_url": "https://quyhoach.hanoi.vn",
        },
    )
    assert dgt_imp.status_code == 201, dgt_imp.text

    # 3. Lookup inside pure ODT -> OFFICIAL_VERIFIED
    odt_hit = client.get(
        "/api/v1/gis/planning/fast-lookup?lat=21.0220&lng=105.8420&province_code=VN-HN&multi_source=false",
        headers=admin_headers,
    )
    assert odt_hit.status_code == 200
    assert odt_hit.json()["data"]["alert_level"] == "OFFICIAL_VERIFIED"
    assert odt_hit.json()["data"]["primary_zone"]["land_use"]["land_code"] == "ODT"
    assert odt_hit.json()["data"]["primary_zone"]["land_use"]["is_buildable"] is True

    # 4. Lookup inside ODT + DGT overlap -> DGT prioritized -> ACQUISITION_RISK_ALERT!
    dgt_hit = client.get(
        "/api/v1/gis/planning/fast-lookup?lat=21.0250&lng=105.8450&province_code=VN-HN&multi_source=false",
        headers=admin_headers,
    )
    assert dgt_hit.status_code == 200
    dgt_data = dgt_hit.json()["data"]
    assert dgt_data["alert_level"] == "ACQUISITION_RISK_ALERT"
    assert dgt_data["primary_zone"]["land_use"]["land_code"] == "DGT"
    assert dgt_data["primary_zone"]["land_use"]["is_public_acquisition"] is True
    assert len(dgt_data["all_matched_zones"]) == 2

    # 5. Fast batch lookup covering all 3 alert tiers in 1 round-trip
    batch = client.post(
        "/api/v1/gis/planning/fast-batch",
        headers=admin_headers,
        json={
            "province_code": "VN-HN",
            "points": [
                {"lat": 21.0220, "lng": 105.8420},  # OFFICIAL_VERIFIED
                {"lat": 21.0250, "lng": 105.8450},  # ACQUISITION_RISK_ALERT
                {"lat": 21.0500, "lng": 105.8000},  # UNPUBLISHED_ALERT
            ],
        },
    )
    assert batch.status_code == 200
    assert batch.json()["data"]["summary"] == {
        "total_points": 3,
        "official_verified": 1,
        "acquisition_risk_alert": 1,
        "unpublished_alert": 1,
    }

    # 6. Region summary & Thông tư 08/2024 Decoder + Legend
    region = client.get("/api/v1/gis/planning/region-summary?province_code=VN-HN", headers=admin_headers)
    assert region.status_code == 200
    assert region.json()["data"]["total_zoning_polygons"] == 2
    assert region.json()["data"]["acquisition_risk_polygons"] == 1

    decoded_cqp = client.get("/api/v1/gis/planning/decode/CQP", headers=admin_headers)
    assert decoded_cqp.status_code == 200
    assert decoded_cqp.json()["data"]["is_public_acquisition"] is True
    assert "Quốc phòng" in decoded_cqp.json()["data"]["short_meaning"]

    decoded_tsc = client.get("/api/v1/gis/planning/decode/TSC", headers=admin_headers)
    assert decoded_tsc.status_code == 200
    assert decoded_tsc.json()["data"]["is_public_acquisition"] is True

    decoded_comp = client.get("/api/v1/gis/planning/decode/ODT+DGT", headers=admin_headers)
    assert decoded_comp.status_code == 200
    assert decoded_comp.json()["data"]["land_code"] == "DGT"

    legend = client.get("/api/v1/gis/planning/legend", headers=admin_headers)
    assert legend.status_code == 200
    assert len(legend.json()["data"]) >= 29


def test_location_history_save_pin_dedup_and_delete() -> None:
    admin_headers = {"Authorization": f"Bearer {_login('admin@diachinhvn.vn', 'Admin@2026')['access_token']}"}

    # 1. Save a 2025 ward visit to persistent history (auto-computes VN-2000!)
    s1 = client.post(
        "/api/v1/history",
        headers=admin_headers,
        json={
            "province_code": "VN-LD",
            "place_title": "Phường Xuân Hương - Đà Lạt",
            "place_subtitle": "Phường Xuân Hương - Đà Lạt, Tỉnh Lâm Đồng, Việt Nam",
            "place_type": "WARD_2025",
            "lat": 11.9524,
            "lng": 108.4418,
            "zoom": 15,
            "planning_alert_level": "UNPUBLISHED_ALERT",
            "is_pinned": False,
        },
    )
    assert s1.status_code == 201, s1.text
    h1 = s1.json()["data"]
    assert h1["vn2000_x"] > 1_000_000
    assert h1["is_pinned"] is False

    # 2. Saving same spot again deduplicates & keeps 1 row while allowing pin
    s2 = client.post(
        "/api/v1/history",
        headers=admin_headers,
        json={
            "province_code": "VN-LD",
            "place_title": "Phường Xuân Hương - Đà Lạt",
            "place_type": "WARD_2025",
            "lat": 11.9524,
            "lng": 108.4418,
            "zoom": 15,
            "is_pinned": True,
            "note": "Khu vực khảo sát đất ở Đà Lạt",
        },
    )
    assert s2.status_code == 201
    assert s2.json()["data"]["history_id"] == h1["history_id"]
    assert s2.json()["data"]["is_pinned"] is True
    assert s2.json()["data"]["note"] == "Khu vực khảo sát đất ở Đà Lạt"

    # 3. List pinned history & delete
    listed = client.get("/api/v1/history?pinned_only=true", headers=admin_headers)
    assert listed.status_code == 200
    assert len(listed.json()["data"]) == 1

    patched = client.patch(
        f"/api/v1/history/{h1['history_id']}",
        headers=admin_headers,
        json={"is_pinned": False, "note": "Đã cập nhật ghi chú"},
    )
    assert patched.status_code == 200
    assert patched.json()["data"]["is_pinned"] is False

    deleted = client.delete(f"/api/v1/history/{h1['history_id']}", headers=admin_headers)
    assert deleted.status_code == 200
    assert client.get("/api/v1/history", headers=admin_headers).json()["data"] == []


def test_legal_procedures_cost_and_risk_alerts() -> None:
    admin_headers = {"Authorization": f"Bearer {_login('admin@diachinhvn.vn', 'Admin@2026')['access_token']}"}

    # 1. Lên Thổ cư (CONVERT_TO_RESIDENTIAL): exact NĐ 103/2024 Điều 8 math!
    # 100 m² × (10,000,000 - 500,000) = 950,000,000 VND + 0.5% × 100 × 10,000,000 = 5,000,000 VND
    conv = client.post(
        "/api/v1/legal/prescreen",
        headers=admin_headers,
        json={
            "province_code": "VN-LD",
            "procedure_type": "CONVERT_TO_RESIDENTIAL",
            "current_land_code": "CLN",
            "zoning_land_code": "ODT",
            "area_sqm": 100.0,
            "state_residential_price_vnd_sqm": 10_000_000,
            "state_agri_price_vnd_sqm": 500_000,
            "has_existing_certificate": True,
            "has_public_road_access": True,
            "has_vn2000_survey_map": True,
        },
    )
    assert conv.status_code == 200, conv.text
    c_data = conv.json()["data"]
    assert c_data["procedure_type"] == "CONVERT_TO_RESIDENTIAL"
    assert c_data["cost_estimation"]["has_price_basis"] is True
    assert c_data["cost_estimation"]["items"][0]["amount_vnd"] == 950_000_000
    assert c_data["cost_estimation"]["items"][1]["amount_vnd"] == 5_000_000
    assert len(c_data["roadmap_steps"]) == 4

    # 2. Lên Thổ cư on non-residential zoning (CLN) -> MUST block (RED) with CRITICAL risk alert!
    conv_block = client.post(
        "/api/v1/legal/prescreen",
        headers=admin_headers,
        json={
            "province_code": "VN-LD",
            "procedure_type": "CONVERT_TO_RESIDENTIAL",
            "current_land_code": "LUC",
            "zoning_land_code": "LUC",
            "area_sqm": 200.0,
            "has_existing_certificate": True,
        },
    )
    assert conv_block.status_code == 200
    cb_data = conv_block.json()["data"]
    assert cb_data["readiness_level"] == "RED"
    assert cb_data["risk_summary"]["critical_count"] >= 1
    assert cb_data["cost_estimation"]["has_price_basis"] is False  # Zero hallucination when no price entered!

    # 3. Mua bán / Sang tên (TRANSFER_BUY_SELL): 2% TNCN + 0.5% trước bạ + TT 257 notary + mortgage alert
    # Contract 3,000,000,000 -> TNCN = 60,000,000, Trước bạ = 15,000,000, Notary = 2,200,000
    transfer = client.post(
        "/api/v1/legal/prescreen",
        headers=admin_headers,
        json={
            "province_code": "VN-HCM",
            "procedure_type": "TRANSFER_BUY_SELL",
            "current_land_code": "ODT",
            "zoning_land_code": "ODT",
            "area_sqm": 60.0,
            "contract_price_vnd": 3_000_000_000,
            "has_existing_certificate": True,
            "is_mortgaged": True,
            "is_co_owned": True,
        },
    )
    assert transfer.status_code == 200, transfer.text
    t_data = transfer.json()["data"]
    assert t_data["cost_estimation"]["items"][0]["amount_vnd"] == 60_000_000
    assert t_data["cost_estimation"]["items"][1]["amount_vnd"] == 15_000_000
    assert t_data["cost_estimation"]["items"][2]["amount_vnd"] == 2_200_000
    risk_codes = {r["code"] for r in t_data["risk_alerts"]}
    assert "MORTGAGED_ENCUMBRANCE" in risk_codes
    assert "CO_OWNERSHIP_CONSENT" in risk_codes

    # 4. Tách thửa (SPLIT_PARCEL) without public road access -> RED + SPLIT_NO_PUBLIC_ROAD
    split = client.post(
        "/api/v1/legal/prescreen",
        headers=admin_headers,
        json={
            "province_code": "VN-DN",
            "procedure_type": "SPLIT_PARCEL",
            "current_land_code": "ODT",
            "zoning_land_code": "ODT",
            "area_sqm": 120.0,
            "split_count": 2,
            "has_existing_certificate": True,
            "has_public_road_access": False,
        },
    )
    assert split.status_code == 200
    s_data = split.json()["data"]
    assert s_data["readiness_level"] == "RED"
    assert any(r["code"] == "SPLIT_NO_PUBLIC_ROAD" for r in s_data["risk_alerts"])

    # 5. Xin phép Xây dựng (CONSTRUCTION_PERMIT) on CLN -> RED + BUILD_ON_AGRI_LAND_ILLEGAL
    build = client.post(
        "/api/v1/legal/prescreen",
        headers=admin_headers,
        json={
            "province_code": "VN-HN",
            "procedure_type": "CONSTRUCTION_PERMIT",
            "current_land_code": "CLN",
            "zoning_land_code": "ODT",
            "area_sqm": 80.0,
            "has_existing_certificate": True,
        },
    )
    assert build.status_code == 200
    b_data = build.json()["data"]
    assert b_data["readiness_level"] == "RED"
    assert any(r["code"] == "BUILD_ON_AGRI_LAND_ILLEGAL" for r in b_data["risk_alerts"])

    # 6. 5-Pillar Due-Diligence Dispute & Tax Arrears Engine:
    # Page-4 red-book tax debt -> HARD VETO (CRITICAL_DO_NOT_DEPOSIT, score <= 38)
    # Annual non-agri tax: 100 m² × 0.03% × 10,000,000 = 300,000 VND/year
    # Late payment penalty: 100,000,000 × 0.03% × 100 days = 3,000,000 VND
    dd = client.post(
        "/api/v1/legal/due-diligence",
        headers=admin_headers,
        json={
            "province_code": "VN-LD",
            "location_query": "Thị xã La Gi",
            "area_sqm": 100.0,
            "residential_quota_sqm": 150.0,
            "state_price_vnd_sqm": 10_000_000,
            "has_red_book_tax_debt_note": True,
            "unpaid_tax_amount_vnd": 100_000_000,
            "overdue_days": 100,
        },
    )
    assert dd.status_code == 200, dd.text
    dd_data = dd.json()["data"]
    assert dd_data["has_critical_veto"] is True
    assert dd_data["risk_tier"] == "CRITICAL_DO_NOT_DEPOSIT"
    assert dd_data["safety_score"] <= 38
    assert dd_data["tax_calculations"]["annual_non_agri_land_tax_vnd"] == 300_000
    assert dd_data["tax_calculations"]["late_payment_penalty_vnd"] == 3_000_000
    assert len(dd_data["pillars"]) == 5
    assert len(dd_data["official_registries"]) == 5


if __name__ == "__main__":
    test_health_and_34_provinces()
    test_registration_pending_approval_and_rbac_feature_flags()
    test_zero_hallucination_unsynced_province_and_legal_prescreen()
    test_fast_planning_ram_lookup_3_tier_alerts_and_tt08_decoder()
    test_location_history_save_pin_dedup_and_delete()
    test_legal_procedures_cost_and_risk_alerts()
    print("\n=== ALL BACKEND RBAC, ZERO-HALLUCINATION, FAST PLANNING, HISTORY & LEGAL COST/RISK TESTS PASSED ===")
