"""State Land Price (VT1-VT4) & Area Heat Index (0-100) Domain Models."""

from __future__ import annotations

from dataclasses import dataclass

HEAT_INDEX_WEIGHTS: dict[str, float] = {
    "price_momentum_weight": 0.25,
    "search_demand_weight": 0.30,
    "infra_planning_weight": 0.30,
    "auction_tx_weight": 0.15,
}


@dataclass(frozen=True)
class StateLandPriceEntity:
    price_id: str
    province_code: str
    ward_or_area_name: str
    street_name: str
    land_code: str
    vt1_vnd_sqm: int
    source_agency: str
    legal_document: str
    effective_date: str
    official_url: str


@dataclass(frozen=True)
class HeatIndexMetricEntity:
    metric_id: str
    province_code: str
    area_label: str
    h3_index: str
    composite_heat_score: float
    heat_band_vi: str
    heat_color_hex: str


def classify_heat_band(score: float) -> tuple[str, str]:
    """Classify a 0-100 composite Heat Index score into its canonical Light Cabin semantic band."""
    if score < 30.0:
        return ("Lạnh", "#60A5FA")
    if score < 55.0:
        return ("Ổn định", "#34D399")
    if score < 78.0:
        return ("Tăng nhiệt", "#FBBF24")
    return ("Sốt cục bộ", "#F87171")
