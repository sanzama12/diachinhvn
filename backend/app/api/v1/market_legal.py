"""State Land Prices (VT1-VT4), Heat Index (0-100) & Legal Prescreening APIs."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from diachinh_gis.spatial_index import h3_cell_to_polygon

from ...core.security import require_feature_flag
from ...db.repository import repo
from ...schemas.api_models import LegalPrescreenRequest
from ...services.legal_rag_service import evaluate_legal_prescreen

router = APIRouter(tags=["State Prices, Heat Index & Legal RAG"])


@router.get("/prices")
def list_state_land_prices(
    province_code: str | None = Query(default=None),
    land_code: str | None = Query(default=None),
    q: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_state_price")),
) -> dict[str, Any]:
    province = repo.get_province(province_code) if province_code else None
    if province_code and not province:
        raise HTTPException(status_code=404, detail={"code": "PROVINCE_NOT_FOUND", "message": "Không tìm thấy tỉnh/thành."})

    items = repo.list_state_prices(province_code=province_code, land_code=land_code, search=q)
    return {
        "success": True,
        "data": {
            "items": items,
            "province": province,
            "sync_status": "OFFICIAL_SYNCED" if len(items) > 0 else "UNSYNCED",
            "no_official_source_message": (
                None
                if len(items) > 0
                else "Chưa đồng bộ dữ liệu Quyết định Bảng giá đất nguồn chính thức tại địa bàn này. Hệ thống tuân thủ nguyên tắc tuyệt đối không bịa giá đất."
            ),
            "disclaimer": (
                "Bảng giá đất Nhà nước trích từ Quyết định UBND cấp tỉnh công khai. "
                "Mọi giao dịch và nghĩa vụ tài chính cần đối chiếu bản gốc tại cơ quan Thuế và Văn phòng Đăng ký đất đai."
            ),
        },
        "meta": {"total": len(items)},
    }


@router.get("/heat-index")
def list_heat_index(
    province_code: str | None = Query(default=None),
    _user: dict[str, Any] = Depends(require_feature_flag("perm_heat_index")),
) -> dict[str, Any]:
    province = repo.get_province(province_code) if province_code else None
    metrics = repo.list_heat_metrics(province_code=province_code)
    enriched: list[dict[str, Any]] = []
    for m in metrics:
        score = float(m["composite_heat_score"])
        if score < 30:
            band, color = "Lạnh", "#60A5FA"
        elif score < 55:
            band, color = "Ổn định", "#34D399"
        elif score < 78:
            band, color = "Tăng nhiệt", "#FBBF24"
        else:
            band, color = "Sốt cục bộ", "#F87171"
        enriched.append(
            {
                **m,
                "heat_band_vi": band,
                "heat_color_hex": color,
                "hexagon_wgs84_ring": h3_cell_to_polygon(m["h3_index"]),
            }
        )

    return {
        "success": True,
        "data": {
            "formula": {
                "price_momentum_weight": 0.25,
                "search_demand_weight": 0.30,
                "infra_planning_weight": 0.30,
                "auction_tx_weight": 0.15,
            },
            "province": province,
            "sync_status": "OFFICIAL_SYNCED" if len(enriched) > 0 else "UNSYNCED",
            "items": enriched,
            "no_official_source_message": (
                None
                if len(enriched) > 0
                else "Chưa đồng bộ đủ dữ liệu nguồn chính thức (giá, hạ tầng, đấu giá) để tính Chỉ số Độ Hot tại địa bàn này. Admin có thể nạp dữ liệu đã xác minh trong Admin Portal."
            ),
        },
        "meta": {"total": len(enriched)},
    }


@router.post("/legal/prescreen")
def legal_prescreen(
    payload: LegalPrescreenRequest,
    _user: dict[str, Any] = Depends(require_feature_flag("perm_legal_prescreen")),
) -> dict[str, Any]:
    result = evaluate_legal_prescreen(payload.model_dump())
    return {"success": True, "data": result}
