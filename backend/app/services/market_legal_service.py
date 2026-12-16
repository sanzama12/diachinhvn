"""State Land Prices (VT1-VT4), Heat Index (0-100) & Legal RAG Prescreening Business Service."""

from __future__ import annotations

from typing import Any

from diachinh_gis.spatial_index import h3_cell_to_polygon

from ..dtos.market_legal_dto import DueDiligenceRequest, LegalPrescreenRequest
from ..models.market_model import HEAT_INDEX_WEIGHTS, classify_heat_band
from ..repositories import repo
from ..utils.errors import NotFoundError
from .due_diligence_service import run_comprehensive_due_diligence
from .legal_rag_service import evaluate_legal_prescreen
from .market_listings_service import fetch_area_price_benchmark


class MarketLegalService:
    @staticmethod
    def list_state_prices(
        *,
        province_code: str | None = None,
        land_code: str | None = None,
        search: str | None = None,
    ) -> dict[str, Any]:
        province = repo.get_province(province_code) if province_code else None
        if province_code and not province:
            raise NotFoundError("Không tìm thấy tỉnh/thành.", code="PROVINCE_NOT_FOUND")

        items = repo.list_state_prices(province_code=province_code, land_code=land_code, search=search)
        return {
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
        }

    @staticmethod
    async def get_area_price_benchmark(
        *,
        province_code: str | None = None,
        q: str | None = None,
        lat: float | None = None,
        lng: float | None = None,
        property_type: str = "ALL",
        land_code: str | None = None,
        radius_km: float = 3.0,
    ) -> dict[str, Any]:
        try:
            return await fetch_area_price_benchmark(
                province_code=province_code,
                q=q,
                lat=lat,
                lng=lng,
                property_type=property_type,
                land_code=land_code,
                radius_km=radius_km,
            )
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")

    @staticmethod
    def list_heat_index(province_code: str | None = None) -> dict[str, Any]:
        province = repo.get_province(province_code) if province_code else None
        metrics = repo.list_heat_metrics(province_code=province_code)
        enriched: list[dict[str, Any]] = []
        for m in metrics:
            band, color = classify_heat_band(float(m["composite_heat_score"]))
            enriched.append(
                {
                    **m,
                    "heat_band_vi": band,
                    "heat_color_hex": color,
                    "hexagon_wgs84_ring": h3_cell_to_polygon(m["h3_index"]),
                }
            )

        return {
            "formula": HEAT_INDEX_WEIGHTS,
            "province": province,
            "sync_status": "OFFICIAL_SYNCED" if len(enriched) > 0 else "UNSYNCED",
            "items": enriched,
            "no_official_source_message": (
                None
                if len(enriched) > 0
                else "Chưa đồng bộ đủ dữ liệu nguồn chính thức (giá, hạ tầng, đấu giá) để tính Chỉ số Độ Hot tại địa bàn này. Admin có thể nạp dữ liệu đã xác minh trong Admin Portal."
            ),
        }

    @staticmethod
    def prescreen_legal(payload: LegalPrescreenRequest) -> dict[str, Any]:
        # Expose ONLY verified official State Land Prices already synced for this province
        # so the user can pick a real street VT1 in 1 click (STRICT ZERO-HALLUCINATION — never fabricated!)
        synced_prices = repo.list_state_prices(province_code=payload.province_code, land_code="ODT")
        ref_prices = [
            {
                "price_id": item["price_id"],
                "street_name": item["street_name"],
                "segment": f"{item.get('segment_from', '')} – {item.get('segment_to', '')}".strip(" –"),
                "land_code": item["land_code"],
                "vt1_vnd_sqm": item["vt1_vnd_sqm"],
                "vt2_vnd_sqm": item.get("vt2_vnd_sqm"),
                "vt3_vnd_sqm": item.get("vt3_vnd_sqm"),
                "vt4_vnd_sqm": item.get("vt4_vnd_sqm"),
                "legal_document": item.get("legal_document", ""),
            }
            for item in synced_prices[:8]
        ]
        return evaluate_legal_prescreen(
            payload.model_dump(),
            province_reference_prices=ref_prices,
        )

    @staticmethod
    async def run_due_diligence(payload: DueDiligenceRequest) -> dict[str, Any]:
        try:
            return await run_comprehensive_due_diligence(payload.model_dump())
        except KeyError as exc:
            raise NotFoundError(str(exc), code="PROVINCE_NOT_FOUND")
