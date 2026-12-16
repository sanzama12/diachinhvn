"""
RAG Legal Prescreening, Statutory Cost/Tax Calculator & Risk Alert Engine
grounded strictly in current Vietnamese Land Law (2024–2026):
- Luật Đất đai số 31/2024/QH15 (hiệu lực 01/08/2024)
- Nghị định 101/2024/NĐ-CP (đăng ký đất đai, cấp GCN QSDĐ & thời hạn giải quyết)
- Nghị định 103/2024/NĐ-CP (tiền sử dụng đất, tiền thuê đất — công thức lên thổ cư & cấp sổ lần đầu)
- Nghị định 10/2022/NĐ-CP (lệ phí trước bạ nhà đất 0,5%)
- Luật Thuế Thu nhập cá nhân & Thông tư 111/2013/TT-BTC (thuế TNCN chuyển nhượng 2%)
- Thông tư 257/2016/TT-BTC (biểu phí công chứng hợp đồng chuyển nhượng BĐS lũy tiến)
- Luật Xây dựng 2014 (sửa đổi 2020) & Nghị định 16/2022/NĐ-CP (xử phạt vi phạm xây dựng)
- Thông tư 08/2024/TT-BTNMT (phân loại & ký hiệu loại đất)

STRICT ZERO-HALLUCINATION POLICY:
- Never invents State Land Prices or fake Tax Authority notices.
- Whenever State Land Price or Contract Value is missing, computes all fixed statutory fee ranges
  and clearly flags `has_price_basis = False` while displaying the exact statutory formula so the
  user knows precisely what value to fill in from their local UBND QĐ Bảng giá đất.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class LegalClauseRef:
    article: str
    document: str
    summary: str


LEGAL_KNOWLEDGE_BASE: dict[str, LegalClauseRef] = {
    "ART_45": LegalClauseRef(
        "Điều 45",
        "Luật Đất đai 31/2024/QH15",
        "Điều kiện chuyển nhượng, tặng cho, thế chấp QSDĐ: bắt buộc có Giấy chứng nhận (Sổ đỏ), đất không tranh chấp, không bị kê biên thi hành án, còn thời hạn sử dụng đất và không bị áp dụng biện pháp khẩn cấp tạm thời.",
    ),
    "ART_116": LegalClauseRef(
        "Điều 116 & Điều 121",
        "Luật Đất đai 31/2024/QH15",
        "Căn cứ cho phép hộ gia đình, cá nhân chuyển mục đích đất nông nghiệp sang đất ở (lên thổ cư) là Quy hoạch sử dụng đất cấp huyện hoặc Quy hoạch chung/phân khu đô thị đã được cơ quan có thẩm quyền phê duyệt.",
    ),
    "ART_122": LegalClauseRef(
        "Điều 122",
        "Luật Đất đai 31/2024/QH15",
        "Kiểm soát chặt chẽ chuyển mục đích đất trồng lúa (LUC), đất rừng phòng hộ, đất rừng đặc dụng; ngoài tiền sử dụng đất có thể phải đáp ứng điều kiện bảo vệ và phát triển đất trồng lúa theo quy định tỉnh.",
    ),
    "ART_137": LegalClauseRef(
        "Điều 137",
        "Luật Đất đai 31/2024/QH15",
        "Cấp Giấy chứng nhận QSDĐ lần đầu đối với hộ gia đình, cá nhân đang sử dụng đất có giấy tờ hợp lệ về quyền sử dụng đất.",
    ),
    "ART_138": LegalClauseRef(
        "Điều 138",
        "Luật Đất đai 31/2024/QH15",
        "Cấp GCN đối với hộ gia đình, cá nhân đang sử dụng đất ổn định không có giấy tờ về QSDĐ, không vi phạm pháp luật đất đai (mốc trước 18/12/1980, 15/10/1993, 01/07/2014).",
    ),
    "ART_139": LegalClauseRef(
        "Điều 139",
        "Luật Đất đai 31/2024/QH15",
        "Giải quyết cấp GCN đối với đất có vi phạm pháp luật đất đai trước 01/07/2014 nếu phù hợp quy hoạch sử dụng đất và không thuộc hành lang bảo vệ công trình công cộng/rừng phòng hộ.",
    ),
    "ART_140": LegalClauseRef(
        "Điều 140",
        "Luật Đất đai 31/2024/QH15",
        "Cấp GCN đối với đất được giao không đúng thẩm quyền trước 01/07/2014 nếu sử dụng ổn định, không tranh chấp và phù hợp quy hoạch.",
    ),
    "ART_151": LegalClauseRef(
        "Điều 151",
        "Luật Đất đai 31/2024/QH15",
        "Các trường hợp KHÔNG được cấp GCN QSDĐ: đất nông nghiệp công ích, đất thuê/mượn, đất đã có thông báo/quyết định thu hồi đất, đất nằm trong hành lang an toàn công trình/đất quốc phòng/an ninh.",
    ),
    "ART_159": LegalClauseRef(
        "Điều 156 & Điều 159",
        "Luật Đất đai 31/2024/QH15",
        "Bảng giá đất do UBND cấp tỉnh ban hành (điều chỉnh từ 01/08/2024 và xây dựng bảng giá đất hằng năm từ 01/01/2026 sát giá thị trường) làm căn cứ tính tiền sử dụng đất khi công nhận QSDĐ và chuyển mục đích lên thổ cư.",
    ),
    "ART_220": LegalClauseRef(
        "Điều 220",
        "Luật Đất đai 31/2024/QH15",
        "Nguyên tắc tách thửa, hợp thửa: phải có Sổ đỏ còn hạn, không tranh chấp/kê biên, CÁC THỬA SAU TÁCH BẮT BUỘC CÓ LỐI ĐI KẾT NỐI ĐƯỜNG CÔNG CỘNG HIỆN CÓ, bảo đảm cấp thoát nước và đạt diện tích/mặt tiền tối thiểu theo QĐ UBND tỉnh.",
    ),
    "ND101_ART28": LegalClauseRef(
        "Điều 22, 28 & 31",
        "Nghị định 101/2024/NĐ-CP",
        "Hồ sơ và thời hạn giải quyết thủ tục đất đai: cấp sổ lần đầu ≤ 23 ngày làm việc (niêm yết 15 ngày nếu không giấy tờ), chuyển mục đích ≤ 15 ngày, sang tên/đăng ký biến động ≤ 10 ngày, tách thửa ≤ 15 ngày làm việc.",
    ),
    "ND103_ART8": LegalClauseRef(
        "Điều 8",
        "Nghị định 103/2024/NĐ-CP",
        "Tiền sử dụng đất khi hộ gia đình/cá nhân chuyển từ đất nông nghiệp lên đất ở (thổ cư) = Diện tích chuyển mục đích × (Giá đất ở theo Bảng giá đất − Giá đất nông nghiệp theo Bảng giá đất).",
    ),
    "ND103_ART9_12": LegalClauseRef(
        "Điều 9 – Điều 12",
        "Nghị định 103/2024/NĐ-CP",
        "Tỷ lệ thu tiền sử dụng đất khi cấp GCN lần đầu theo mốc sử dụng ổn định: trước 15/10/1993 (miễn trong hạn mức), 15/10/1993–01/07/2004 (20% trong hạn mức), 01/07/2004–01/07/2014 (50%–70% trong hạn mức; 100% vượt hạn mức).",
    ),
    "ND10_2022": LegalClauseRef(
        "Điều 8 & Điều 10",
        "Nghị định 10/2022/NĐ-CP",
        "Lệ phí trước bạ nhà, đất là 0,5% trên giá trị tính lệ phí trước bạ (tối đa 500 triệu đồng/tài sản/lần); miễn lệ phí trước bạ đối với nhà ở riêng lẻ của hộ gia đình, cá nhân tự xây dựng để ở khi hoàn công.",
    ),
    "PIT_2PCT": LegalClauseRef(
        "Thông tư 111/2013/TT-BTC",
        "Luật Thuế Thu nhập cá nhân",
        "Thuế TNCN từ chuyển nhượng bất động sản là 2% × Giá chuyển nhượng (hoặc Bảng giá đất Nhà nước nếu giá hợp đồng thấp hơn). Miễn thuế khi chuyển nhượng giữa người thân ruột thịt hoặc nhà ở duy nhất đủ điều kiện (≥ 183 ngày).",
    ),
    "TT257_NOTARY": LegalClauseRef(
        "Điều 4",
        "Thông tư 257/2016/TT-BTC",
        "Biểu mức thu phí công chứng hợp đồng chuyển nhượng QSDĐ tính lũy tiến theo tổng giá trị tài sản/hợp đồng (từ 50.000đ đến tối đa 70.000.000đ/trường hợp).",
    ),
    "CONSTRUCTION_LAW": LegalClauseRef(
        "Điều 89, 102 Luật Xây dựng & NĐ 16/2022/NĐ-CP",
        "Pháp luật Xây dựng hiện hành",
        "Chỉ được cấp Giấy phép xây dựng nhà ở trên đất ở hợp pháp (ODT/ONT). Xây dựng không phép hoặc xây nhà trái phép trên đất nông nghiệp/lộ giới bị xử phạt nặng (60–100+ triệu đồng) và buộc tháo dỡ cưỡng chế.",
    ),
}

PUBLIC_BLOCKED_CODES = {"DGT", "DTL", "CQP", "CAN", "RPH", "RDD", "DGD", "DYT", "DKV", "MNC"}
RESIDENTIAL_CODES = {"ODT", "ONT"}
AGRI_CODES = {"CLN", "LUC", "HNK", "NTS", "BHK", "RSX", "NKH"}

PROCEDURE_META: dict[str, dict[str, str]] = {
    "FIRST_CERTIFICATE": {
        "label_vi": "Cấp Sổ đỏ (GCN QSDĐ) lần đầu",
        "short_vi": "Làm Sổ đỏ lần đầu",
        "sla_vi": "Tối đa 23 ngày làm việc (chưa kể 15 ngày niêm yết công khai & thời gian nộp thuế)",
    },
    "CONVERT_TO_RESIDENTIAL": {
        "label_vi": "Chuyển mục đích lên Thổ cư (Đất nông nghiệp → ODT/ONT)",
        "short_vi": "Lên Thổ cư",
        "sla_vi": "Tối đa 15 ngày làm việc (xã miền núi/vùng sâu ≤ 25 ngày làm việc)",
    },
    "TRANSFER_BUY_SELL": {
        "label_vi": "Chuyển nhượng / Mua bán / Sang tên Sổ đỏ",
        "short_vi": "Mua bán / Sang tên",
        "sla_vi": "Công chứng 01 ngày + Đăng ký biến động sang tên tối đa 10 ngày làm việc",
    },
    "SPLIT_PARCEL": {
        "label_vi": "Tách thửa / Hợp thửa đất (Điều 220 Luật Đất đai 2024)",
        "short_vi": "Tách / Hợp thửa",
        "sla_vi": "Tối đa 15 ngày làm việc kể từ ngày nhận đủ hồ sơ hợp lệ",
    },
    "CONSTRUCTION_PERMIT": {
        "label_vi": "Xin Giấy phép Xây dựng & Hoàn công nhà ở",
        "short_vi": "Xây dựng / Hoàn công",
        "sla_vi": "Tối đa 15 ngày làm việc đối với nhà ở riêng lẻ",
    },
}


def _fmt_vnd(amount: int | float | None) -> str:
    if amount is None:
        return "Chưa đủ đơn giá"
    val = int(round(amount))
    if val >= 1_000_000_000:
        return f"{val / 1_000_000_000:,.2f} tỷ ₫".replace(",", ".")
    if val >= 1_000_000:
        return f"{val / 1_000_000:,.1f} triệu ₫".replace(",", ".")
    return f"{val:,} ₫".replace(",", ".")


def _calculate_notary_fee_tt257(value_vnd: int) -> int:
    """Exact progressive notary fee per Điều 4 Thông tư 257/2016/TT-BTC."""
    if value_vnd < 50_000_000:
        return 50_000
    if value_vnd < 100_000_000:
        return 100_000
    if value_vnd < 1_000_000_000:
        return int(round(value_vnd * 0.001))
    if value_vnd < 3_000_000_000:
        return int(round(1_000_000 + (value_vnd - 1_000_000_000) * 0.0006))
    if value_vnd < 5_000_000_000:
        return int(round(2_200_000 + (value_vnd - 3_000_000_000) * 0.0005))
    if value_vnd < 10_000_000_000:
        return int(round(3_200_000 + (value_vnd - 5_000_000_000) * 0.0004))
    if value_vnd < 100_000_000_000:
        return int(round(5_200_000 + (value_vnd - 10_000_000_000) * 0.0003))
    fee = int(round(32_200_000 + (value_vnd - 100_000_000_000) * 0.0002))
    return min(fee, 70_000_000)


def _add_risk(
    risks: list[dict[str, str]],
    *,
    severity: str,
    code: str,
    title_vi: str,
    impact_vi: str,
    mitigation_vi: str,
    legal_basis: str,
) -> None:
    if any(r["code"] == code for r in risks):
        return
    risks.append(
        {
            "severity": severity,
            "code": code,
            "title_vi": title_vi,
            "impact_vi": impact_vi,
            "mitigation_vi": mitigation_vi,
            "legal_basis": legal_basis,
        }
    )


def _add_cost_item(
    items: list[dict[str, Any]],
    *,
    name_vi: str,
    formula_vi: str,
    amount_vnd: int | None,
    min_vnd: int | None = None,
    max_vnd: int | None = None,
    amount_range_vi: str | None = None,
    legal_basis: str,
    payer_vi: str,
    is_official_tax: bool,
    note_vi: str | None = None,
) -> None:
    lo = min_vnd if min_vnd is not None else amount_vnd
    hi = max_vnd if max_vnd is not None else amount_vnd
    if amount_range_vi is None:
        if amount_vnd is not None:
            amount_range_vi = _fmt_vnd(amount_vnd)
        elif lo is not None and hi is not None:
            amount_range_vi = f"{_fmt_vnd(lo)} – {_fmt_vnd(hi)}"
        else:
            amount_range_vi = "Cần nhập Đơn giá Bảng giá đất UBND tỉnh"
    items.append(
        {
            "name_vi": name_vi,
            "formula_vi": formula_vi,
            "amount_vnd": amount_vnd,
            "min_vnd": lo,
            "max_vnd": hi,
            "amount_range_vi": amount_range_vi,
            "legal_basis": legal_basis,
            "payer_vi": payer_vi,
            "is_official_tax": is_official_tax,
            "note_vi": note_vi,
        }
    )


def evaluate_legal_prescreen(
    payload: dict[str, Any],
    *,
    province_reference_prices: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Comprehensive, deterministic, statute-grounded Legal Readiness + Statutory Cost/Tax Estimation
    + Full Risk Alert Report + Procedural Roadmap for all 5 Vietnamese real estate procedures.
    """
    procedure_type = str(payload.get("procedure_type", "FIRST_CERTIFICATE")).upper()
    if procedure_type not in PROCEDURE_META:
        procedure_type = "FIRST_CERTIFICATE"
    proc_meta = PROCEDURE_META[procedure_type]

    current_code = str(payload.get("current_land_code", "CLN")).upper()
    zoning_code = str(payload.get("zoning_land_code", "UNSYNCED")).upper()
    overlap_public_pct = float(payload.get("public_zoning_overlap_pct", 0.0))
    area_sqm = float(payload.get("area_sqm", 100.0))
    quota_sqm = float(payload.get("residential_quota_sqm", 150.0))
    frontage_m = payload.get("frontage_width_m")
    frontage_m = float(frontage_m) if frontage_m is not None else None
    split_count = int(payload.get("split_count", 2))

    state_res_price = payload.get("state_residential_price_vnd_sqm")
    state_res_price = int(state_res_price) if state_res_price is not None else None
    state_agri_price = payload.get("state_agri_price_vnd_sqm")
    state_agri_price = int(state_agri_price) if state_agri_price is not None else None
    contract_price = payload.get("contract_price_vnd")
    contract_price = int(contract_price) if contract_price is not None else None

    has_existing_cert = bool(payload.get("has_existing_certificate", False))
    is_mortgaged = bool(payload.get("is_mortgaged", False))
    is_co_owned = bool(payload.get("is_co_owned", False))
    has_road_access = bool(payload.get("has_public_road_access", True))
    land_expiry_expired = bool(payload.get("land_expiry_expired", False))
    has_construction_violation = bool(payload.get("has_construction_violation", False))

    has_dispute = bool(payload.get("has_dispute", False))
    has_acquisition_notice = bool(payload.get("has_acquisition_notice", False))
    document_status = str(payload.get("document_status", "NO_DOC_STABLE_BEFORE_2014"))
    stable_since_year = int(payload.get("stable_use_since_year", 2010))
    commune_confirmed = bool(payload.get("commune_confirmed_no_dispute", False))
    has_vn2000_map = bool(payload.get("has_vn2000_survey_map", False))
    satellite_verified = bool(payload.get("satellite_continuity_verified", False))
    location_label = payload.get("location_label")

    checks: list[dict[str, Any]] = []
    citations: list[dict[str, str]] = []
    missing_docs: list[str] = []
    risk_alerts: list[dict[str, str]] = []
    cost_items: list[dict[str, Any]] = []
    roadmap_steps: list[dict[str, Any]] = []

    score = 100
    hard_block = False

    # =========================================================================
    # A. COMMON HARD BLOCKERS & UNIVERSAL LEGAL RISKS (ALL 5 PROCEDURES)
    # =========================================================================
    if has_dispute:
        hard_block = True
        score -= 55
        checks.append({
            "criterion": "Tình trạng tranh chấp đất đai",
            "status": "FAIL",
            "detail": "Thửa đất đang có tranh chấp chưa giải quyết dứt điểm — BỊ CHẶN toàn bộ thủ tục cấp sổ, lên thổ cư, sang tên và tách thửa.",
            "clause": "Điều 45, 137, 138, 220 Luật Đất đai 2024",
        })
        _add_risk(
            risks=risk_alerts,
            severity="CRITICAL",
            code="DISPUTE_BLOCK",
            title_vi="Đất đang tranh chấp — Nguy cơ đóng băng giao dịch & mất tiền cọc",
            impact_vi="Văn phòng Đăng ký đất đai từ chối tiếp nhận hồ sơ cấp sổ, chuyển mục đích, tách thửa và chuyển nhượng cho đến khi có Bản án/Quyết định giải quyết có hiệu lực pháp luật.",
            mitigation_vi="Tuyệt đối không đặt cọc hoặc thanh toán trước. Yêu cầu xác nhận không tranh chấp bằng văn bản từ UBND cấp xã và kiểm tra biên bản ký giáp ranh 4 phía.",
            legal_basis="Điều 45, 137, 138 Luật Đất đai 2024",
        )
    else:
        checks.append({
            "criterion": "Tình trạng tranh chấp đất đai",
            "status": "PASS",
            "detail": "Không ghi nhận tranh chấp tại thời điểm sàng lọc.",
            "clause": "Điều 45, 137, 138 Luật Đất đai 2024",
        })

    if has_acquisition_notice:
        hard_block = True
        score -= 60
        checks.append({
            "criterion": "Thông báo / Quyết định thu hồi đất",
            "status": "FAIL",
            "detail": "Đã có thông báo hoặc quyết định thu hồi đất đang hiệu lực — thuộc diện KHÔNG được cấp sổ, không được chuyển mục đích hay tách thửa.",
            "clause": "Khoản 1 Điều 151 Luật Đất đai 2024",
        })
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_151"].__dict__)
        _add_risk(
            risks=risk_alerts,
            severity="CRITICAL",
            code="ACQUISITION_NOTICE",
            title_vi="Đất nằm trong diện có Thông báo / Quyết định thu hồi",
            impact_vi="Quyền sử dụng đất bị hạn chế nghiêm ngặt; phần đầu tư xây dựng mới hoặc mua bán sau thông báo thu hồi sẽ không được bồi thường tài sản và không thể làm sổ/tách thửa.",
            mitigation_vi="Kiểm tra thời hạn hiệu lực thông báo thu hồi (quá 03 năm không thực hiện kế hoạch sử dụng đất hằng năm thì có thể kiến nghị hủy bỏ theo Luật Đất đai 2024).",
            legal_basis="Điều 76 & Khoản 1 Điều 151 Luật Đất đai 2024",
        )

    # Zoning & Public Land Overlap Check (TT 08/2024)
    if zoning_code in PUBLIC_BLOCKED_CODES or overlap_public_pct >= 50.0:
        hard_block = True
        score -= 50
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất (TT 08/2024)",
            "status": "FAIL",
            "detail": (
                f"Vướng quy hoạch đất công/hành lang bảo vệ ({zoning_code}, chồng lấn {overlap_public_pct:.1f}%). "
                "Phần diện tích vướng quy hoạch công cộng không đủ điều kiện cấp GCN đất ở, không được lên thổ cư hay xây dựng kiên cố."
            ),
            "clause": "Điều 151 Luật Đất đai 2024",
        })
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_151"].__dict__)
        _add_risk(
            risks=risk_alerts,
            severity="CRITICAL",
            code="PUBLIC_ZONING_CONFLICT",
            title_vi=f"Vướng quy hoạch đất công / hành lang bảo vệ ({zoning_code} — {overlap_public_pct:.0f}%)",
            impact_vi="Nguy cơ bị thu hồi giải phóng mặt bằng trong kỳ quy hoạch 2021–2030, mất trắng khả năng lên thổ cư và ngân hàng từ chối nhận thế chấp.",
            mitigation_vi="Yêu cầu trích lục bản đồ quy hoạch tỷ lệ 1/500 – 1/2000 có dấu đỏ tại Phòng Tài nguyên/UBND huyện để xác định chính xác ranh lộ giới trước khi quyết định.",
            legal_basis="Điều 151 Luật Đất đai 2024 & TT 08/2024/TT-BTNMT",
        )
    elif overlap_public_pct > 0.0:
        score -= 22
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất (TT 08/2024)",
            "status": "WARN",
            "detail": (
                f"Thửa đất bị chồng lấn một phần ({overlap_public_pct:.1f}% ≈ {area_sqm * overlap_public_pct / 100:.1f} m²) "
                "vào quy hoạch lộ giới/công trình công cộng. Chỉ phần diện tích ngoài lộ giới mới an toàn xây dựng & lên thổ cư."
            ),
            "clause": "Điều 138 & Điều 151 Luật Đất đai 2024",
        })
        missing_docs.append("Bản trích đo địa chính VN-2000 thể hiện rõ phần diện tích vướng lộ giới/quy hoạch công và phần diện tích an toàn.")
        _add_risk(
            risks=risk_alerts,
            severity="HIGH",
            code="PARTIAL_ROAD_SETBACK",
            title_vi=f"Thửa đất dính lộ giới / quy hoạch một phần ({overlap_public_pct:.0f}% ≈ {area_sqm * overlap_public_pct / 100:.1f} m²)",
            impact_vi="Phần diện tích dính lộ giới không được xây dựng kiên cố, không được tính giá trị đất ở đầy đủ khi ngân hàng định giá và bị khấu trừ diện tích sử dụng hữu ích.",
            mitigation_vi="Đàm phán trừ thẳng phần diện tích dính lộ giới ra khỏi đơn giá mua bán và đo cắm mốc ranh giới thực tế ngoài thực địa.",
            legal_basis="Điều 151 Luật Đất đai 2024",
        )
    elif zoning_code == "UNSYNCED":
        score -= 15
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất",
            "status": "WARN",
            "detail": "Vị trí chưa xác nhận mã quy hoạch chính thức trên hệ thống — bắt buộc xác minh văn bản quy hoạch gốc tại UBND/VPĐKĐĐ trước khi xuống tiền.",
            "clause": "Nghị định 101/2024/NĐ-CP",
        })
        missing_docs.append("Văn bản cung cấp thông tin quy hoạch chính thức (có dấu đỏ) từ Văn phòng Đăng ký đất đai / UBND địa phương.")
        _add_risk(
            risks=risk_alerts,
            severity="HIGH",
            code="UNVERIFIED_ZONING",
            title_vi="Chưa có văn bản xác nhận quy hoạch gốc tại vị trí này",
            impact_vi="Rủi ro mua nhầm đất quy hoạch cây xanh, hành lang giao thông hoặc đất dự án chưa công bố rộng rãi.",
            mitigation_vi="Nộp phiếu yêu cầu cung cấp thông tin quy hoạch tại Bộ phận Một cửa cấp huyện (lệ phí ~200.000–300.000đ, trả sau 3–5 ngày) trước khi đặt cọc.",
            legal_basis="Nghị định 101/2024/NĐ-CP",
        )
    else:
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất (TT 08/2024)",
            "status": "PASS",
            "detail": f"Quy hoạch hiện ghi nhận mã {zoning_code}, không chồng lấn hành lang công trình công cộng/quốc phòng.",
            "clause": "Thông tư 08/2024/TT-BTNMT",
        })

    # Universal Encumbrance Risks (Mortgage, Co-ownership, Expired term, Illegal construction)
    if is_mortgaged and procedure_type in {"CONVERT_TO_RESIDENTIAL", "TRANSFER_BUY_SELL", "SPLIT_PARCEL", "CONSTRUCTION_PERMIT"}:
        score -= 20
        checks.append({
            "criterion": "Tình trạng thế chấp / Giao dịch bảo đảm",
            "status": "WARN",
            "detail": "Sổ đỏ đang thế chấp tại ngân hàng — bắt buộc có văn bản đồng ý giải chấp & xóa đăng ký thế chấp trước khi công chứng hoặc biến động đất đai.",
            "clause": "Điều 45 Luật Đất đai 2024",
        })
        missing_docs.append("Văn bản đồng ý giải chấp của Ngân hàng & Đơn yêu cầu xóa đăng ký thế chấp tại VPĐKĐĐ.")
        _add_risk(
            risks=risk_alerts,
            severity="HIGH",
            code="MORTGAGED_ENCUMBRANCE",
            title_vi="Tài sản đang thế chấp ngân hàng — Nguy cơ rủi ro dòng tiền khi mua bán",
            impact_vi="Không thể công chứng chuyển nhượng, tách thửa hay chuyển mục đích khi ngân hàng đang giữ sổ gốc và chưa xóa đăng ký giao dịch bảo đảm.",
            mitigation_vi="Chỉ giao dịch thông qua thỏa thuận 3 bên (Bên bán – Bên mua – Ngân hàng) tại quầy ngân hàng; tiền giải chấp chuyển trực tiếp vào tài khoản tất toán khoản vay, không giao tiền mặt trực tiếp cho chủ đất.",
            legal_basis="Điều 45 Luật Đất đai 2024 & NĐ 99/2022/NĐ-CP",
        )

    if is_co_owned and procedure_type in {"CONVERT_TO_RESIDENTIAL", "TRANSFER_BUY_SELL", "SPLIT_PARCEL"}:
        score -= 10
        checks.append({
            "criterion": "Quyền đồng sở hữu / Tài sản chung hộ gia đình",
            "status": "WARN",
            "detail": "Đất đứng tên đồng sở hữu/hộ gia đình/tài sản chung vợ chồng — bắt buộc đủ 100% chữ ký đồng thuận tại phòng công chứng.",
            "clause": "Điều 27 Luật Đất đai 2024 & Bộ luật Dân sự",
        })
        missing_docs.append("Văn bản đồng thuận/ủy quyền công chứng của tất cả các đồng sở hữu, vợ/chồng hoặc hàng thừa kế hợp pháp.")
        _add_risk(
            risks=risk_alerts,
            severity="HIGH",
            code="CO_OWNERSHIP_CONSENT",
            title_vi="Đất đồng sở hữu / Cấp cho Hộ gia đình — Nguy cơ hợp đồng vô hiệu nếu thiếu chữ ký",
            impact_vi="Chỉ cần 01 thành viên có tên trong hộ khẩu tại thời điểm cấp đất (hoặc vợ/chồng, người thừa kế) không ký tên, giao dịch có thể bị tòa án tuyên vô hiệu toàn bộ.",
            mitigation_vi="Kiểm tra kỹ trang 1 Sổ đỏ xem ghi 'Ông/Bà' hay 'Hộ ông/bà'; yêu cầu giấy xác nhận tình trạng hôn nhân và xác nhận nhân khẩu tại thời điểm cấp sổ.",
            legal_basis="Điều 27 & Điều 45 Luật Đất đai 2024",
        )

    if land_expiry_expired and procedure_type in {"CONVERT_TO_RESIDENTIAL", "TRANSFER_BUY_SELL", "SPLIT_PARCEL"}:
        hard_block = True
        score -= 35
        checks.append({
            "criterion": "Thời hạn sử dụng đất",
            "status": "FAIL",
            "detail": "Đất đã hết thời hạn sử dụng ghi trên GCN — phải làm thủ tục gia hạn sử dụng đất trước khi giao dịch/tách thửa/chuyển mục đích.",
            "clause": "Điều 45 & Điều 172 Luật Đất đai 2024",
        })
        missing_docs.append("Hồ sơ xác nhận tiếp tục sử dụng đất nông nghiệp hoặc Quyết định gia hạn thời hạn sử dụng đất.")
        _add_risk(
            risks=risk_alerts,
            severity="CRITICAL",
            code="LAND_TERM_EXPIRED",
            title_vi="Đất đã hết thời hạn sử dụng ghi trên Sổ đỏ",
            impact_vi="Không đủ điều kiện công chứng chuyển nhượng, tách thửa hay chuyển mục đích theo Điều 45 Luật Đất đai 2024 (đặc biệt với đất TMD/SKC có thể phải nộp tiền thuê đất bổ sung khi gia hạn).",
            mitigation_vi="Yêu cầu chủ đất hoàn tất thủ tục xác nhận gia hạn thời hạn sử dụng đất lên trang 4 Sổ đỏ trước khi công chứng.",
            legal_basis="Điều 45 & Điều 172 Luật Đất đai 2024",
        )

    if has_construction_violation:
        score -= 18 if procedure_type != "CONSTRUCTION_PERMIT" else 40
        checks.append({
            "criterion": "Hiện trạng công trình xây dựng trên đất",
            "status": "FAIL" if procedure_type == "CONSTRUCTION_PERMIT" else "WARN",
            "detail": "Ghi nhận công trình xây sai phép, không phép hoặc lấn ranh — nguy cơ bị xử phạt, cưỡng chế tháo dỡ và không thể hoàn công.",
            "clause": "Nghị định 16/2022/NĐ-CP",
        })
        _add_risk(
            risks=risk_alerts,
            severity="CRITICAL" if procedure_type == "CONSTRUCTION_PERMIT" else "HIGH",
            code="CONSTRUCTION_VIOLATION",
            title_vi="Công trình xây dựng sai phép / không phép / lấn chỉ giới",
            impact_vi="Có thể bị phạt tiền từ 60–100+ triệu đồng, buộc tháo dỡ phần sai phạm, bị từ chối hoàn công tài sản lên Sổ đỏ và ngân hàng hạ mạnh hạn mức cho vay.",
            mitigation_vi="Đo vẽ đối chiếu hiện trạng xây dựng thực tế với bản vẽ hoàn công/GPXD; yêu cầu bên bán khắc phục hoặc định giá chỉ theo giá trị đất trống.",
            legal_basis="Nghị định 16/2022/NĐ-CP",
        )

    # =========================================================================
    # B. PROCEDURE-SPECIFIC LEGAL CHECKS, EXACT STATUTORY COSTS & ROADMAP
    # =========================================================================
    citations.append(LEGAL_KNOWLEDGE_BASE["ND101_ART28"].__dict__)

    has_price_basis = False
    price_basis_note_vi = ""

    # -------------------------------------------------------------------------
    # PROCEDURE 1: FIRST_CERTIFICATE (Cấp Sổ đỏ lần đầu)
    # -------------------------------------------------------------------------
    if procedure_type == "FIRST_CERTIFICATE":
        citations.append(LEGAL_KNOWLEDGE_BASE["ND103_ART9_12"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["ND10_2022"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_159"].__dict__)

        if document_status == "HAS_LEGAL_DOCS_ART137":
            citations.append(LEGAL_KNOWLEDGE_BASE["ART_137"].__dict__)
            checks.append({
                "criterion": "Giấy tờ nguồn gốc sử dụng đất",
                "status": "PASS",
                "detail": "Có giấy tờ hợp lệ thuộc danh mục Điều 137 Luật Đất đai 2024 — mức tiền sử dụng đất ưu đãi nhất (thường miễn trong hạn mức).",
                "clause": "Điều 137 Luật Đất đai 2024",
            })
        elif document_status == "NO_DOC_STABLE_BEFORE_2014":
            citations.append(LEGAL_KNOWLEDGE_BASE["ART_138"].__dict__)
            if stable_since_year <= 2014:
                score -= 10
                checks.append({
                    "criterion": "Sử dụng ổn định không giấy tờ (mốc trước 01/07/2014)",
                    "status": "PASS" if commune_confirmed else "WARN",
                    "detail": (
                        f"Sử dụng ổn định từ năm {stable_since_year} (trước 01/07/2014). "
                        + (
                            "Đã có xác nhận UBND cấp xã."
                            if commune_confirmed
                            else "Bắt buộc xin xác nhận UBND cấp xã về quá trình sử dụng ổn định, không tranh chấp & niêm yết công khai 15 ngày."
                        )
                    ),
                    "clause": "Khoản 1–3 Điều 138 Luật Đất đai 2024",
                })
                if not commune_confirmed:
                    score -= 12
                    missing_docs.append("Phiếu lấy ý kiến khu dân cư & Giấy xác nhận UBND cấp xã về sử dụng ổn định, không tranh chấp (niêm yết 15 ngày).")
                _add_risk(
                    risks=risk_alerts,
                    severity="MEDIUM",
                    code="NO_DOC_PROOF_BURDEN",
                    title_vi="Đất không giấy tờ phụ thuộc hồ sơ chứng minh mốc thời gian sử dụng",
                    impact_vi="Nếu không chứng minh được thời điểm bắt đầu ở ổn định (trước 1993 / 2004 / 2014) qua sổ hộ khẩu, hóa đơn điện nước, thuế đất hoặc ảnh vệ tinh lịch sử, mức thu tiền sử dụng đất có thể nhảy từ 0% lên 20%–70% Bảng giá đất!",
                    mitigation_vi="Thu thập đầy đủ biên lai nộp thuế nhà đất phi nông nghiệp, hộ khẩu cũ, hóa đơn điện/nước và phiếu lấy ý kiến khu dân cư từ những người cư trú cùng thời điểm.",
                    legal_basis="Điều 138 Luật Đất đai 2024 & Điều 10 NĐ 103/2024/NĐ-CP",
                )
            else:
                hard_block = True
                score -= 45
                checks.append({
                    "criterion": "Mốc thời gian sử dụng đất không giấy tờ",
                    "status": "FAIL",
                    "detail": f"Bắt đầu sử dụng từ năm {stable_since_year} (sau 01/07/2014) không có giấy tờ — KHÔNG đủ điều kiện công nhận theo Điều 138 Luật Đất đai 2024.",
                    "clause": "Điều 138 Luật Đất đai 2024",
                })
                _add_risk(
                    risks=risk_alerts,
                    severity="CRITICAL",
                    code="AFTER_2014_NO_DOC",
                    title_vi="Đất không giấy tờ sử dụng SAU mốc 01/07/2014 — Không thể làm Sổ đỏ!",
                    impact_vi="Luật Đất đai 2024 khóa mốc xem xét cấp sổ không giấy tờ ở thời điểm trước ngày 01/07/2014. Đất lấn chiếm/sử dụng không giấy tờ từ 2015 trở đi có nguy cơ bị xử phạt và thu hồi.",
                    mitigation_vi="Tuyệt đối không mua bán đất chưa sổ khai hoang/lấn chiếm sau 01/07/2014 bằng giấy viết tay hoặc vi bằng.",
                    legal_basis="Điều 138 Luật Đất đai 2024",
                )
        elif document_status == "UNAUTHORIZED_ALLOCATION_ART140":
            citations.append(LEGAL_KNOWLEDGE_BASE["ART_140"].__dict__)
            score -= 20
            checks.append({
                "criterion": "Đất giao không đúng thẩm quyền trước 01/07/2014",
                "status": "WARN",
                "detail": "Xem xét theo Điều 140 Luật Đất đai 2024; cần kiểm tra biên lai đã nộp tiền giao đất (nếu có) và xác nhận phù hợp quy hoạch.",
                "clause": "Điều 140 Luật Đất đai 2024",
            })
            missing_docs.append("Biên lai thu tiền/giấy tờ giao đất của cơ quan/tổ chức giao đất trước đây (nếu có).")
            _add_risk(
                risks=risk_alerts,
                severity="HIGH",
                code="UNAUTHORIZED_ALLOCATION_FEE",
                title_vi="Đất giao trái thẩm quyền — Nghĩa vụ tài chính có thể rất cao (50%–100% Bảng giá đất)",
                impact_vi="Nếu không còn giữ biên lai đã nộp tiền sử dụng đất trước đây, chủ đất có thể phải nộp từ 50% đến 100% tiền sử dụng đất theo Bảng giá đất hiện hành.",
                mitigation_vi="Rà soát kho lưu trữ xã/huyện tìm biên lai thu tiền cũ trước khi nộp hồ sơ đăng ký cấp GCN.",
                legal_basis="Điều 140 Luật Đất đai 2024 & Điều 12 NĐ 103/2024/NĐ-CP",
            )
        elif document_status == "VIOLATION_BEFORE_2014_ART139":
            citations.append(LEGAL_KNOWLEDGE_BASE["ART_139"].__dict__)
            score -= 28
            checks.append({
                "criterion": "Đất có vi phạm pháp luật đất đai trước 01/07/2014",
                "status": "WARN",
                "detail": "Chỉ được xem xét cấp GCN nếu phù hợp quy hoạch, không thuộc hành lang bảo vệ công trình công cộng, rừng phòng hộ/đặc dụng.",
                "clause": "Điều 139 Luật Đất đai 2024",
            })
            _add_risk(
                risks=risk_alerts,
                severity="HIGH",
                code="VIOLATION_LAND_PENALTY",
                title_vi="Đất có lịch sử vi phạm trước 01/07/2014 — Nguy cơ nộp 50%–100% tiền sử dụng đất",
                impact_vi="Phải hoàn tất xử lý hành vi vi phạm (nếu còn thời hiệu/biện pháp khắc phục) và nộp tiền sử dụng đất ở mức cao theo Điều 11 Nghị định 103/2024/NĐ-CP.",
                mitigation_vi="Xin ý kiến rà soát của Phòng Nông nghiệp & Môi trường cấp huyện về sự phù hợp quy hoạch trước khi làm hồ sơ.",
                legal_basis="Điều 139 Luật Đất đai 2024 & Điều 11 NĐ 103/2024/NĐ-CP",
            )

        if not has_vn2000_map:
            score -= 10
            missing_docs.append("Mảnh trích đo bản đồ địa chính hệ tọa độ VN-2000 có ký giáp ranh các hộ liền kề.")
            checks.append({
                "criterion": "Hồ sơ trích đo địa chính VN-2000",
                "status": "WARN",
                "detail": "Chưa có mảnh trích đo địa chính VN-2000 — bắt buộc đo đạc & ký giáp ranh theo NĐ 101/2024/NĐ-CP.",
                "clause": "Điều 28 Nghị định 101/2024/NĐ-CP",
            })
        else:
            checks.append({
                "criterion": "Hồ sơ trích đo địa chính VN-2000",
                "status": "PASS",
                "detail": "Đã có dữ liệu tọa độ góc ranh VN-2000 phục vụ kiểm tra ranh giới.",
                "clause": "Điều 28 Nghị định 101/2024/NĐ-CP",
            })

        checks.append({
            "criterion": "Chuỗi ảnh viễn thám lịch sử (Sentinel-2 Time-Series)",
            "status": "PASS" if satellite_verified else "WARN",
            "detail": (
                "Đã đối chiếu hiện trạng sử dụng đất ổn định qua ảnh viễn thám lịch sử."
                if satellite_verified
                else "Khuyến nghị đối chiếu bổ sung ảnh vệ tinh/hàng không lịch sử để củng cố mốc thời gian sử dụng đất ổn định."
            ),
            "clause": "Hỗ trợ chứng minh hiện trạng Điều 138",
        })

        # --- Exact Statutory Cost Calculation for FIRST_CERTIFICATE (NĐ 103/2024) ---
        in_quota_area = min(area_sqm, quota_sqm)
        over_quota_area = max(0.0, area_sqm - quota_sqm)

        if document_status == "HAS_LEGAL_DOCS_ART137":
            in_rate_lo, in_rate_hi = 0.0, 0.0
            over_rate_lo, over_rate_hi = 0.5, 1.0
            rate_desc = "0% trong hạn mức (Điều 9 NĐ 103/2024); 50%–100% phần vượt hạn mức (nếu có)"
        elif document_status == "NO_DOC_STABLE_BEFORE_2014":
            if stable_since_year < 1993:
                in_rate_lo, in_rate_hi = 0.0, 0.0
                over_rate_lo, over_rate_hi = 0.2, 0.5
                rate_desc = "Trước 15/10/1993: Miễn 0% trong hạn mức; 20%–50% phần vượt hạn mức (K2 Điều 10 NĐ 103)"
            elif stable_since_year < 2004:
                in_rate_lo, in_rate_hi = 0.2, 0.2
                over_rate_lo, over_rate_hi = 0.5, 1.0
                rate_desc = "15/10/1993–01/07/2004: 20% trong hạn mức; 50%–100% phần vượt hạn mức (K3 Điều 10 NĐ 103)"
            elif stable_since_year <= 2014:
                in_rate_lo, in_rate_hi = 0.5, 0.7
                over_rate_lo, over_rate_hi = 1.0, 1.0
                rate_desc = "01/07/2004–01/07/2014: 50%–70% trong hạn mức; 100% vượt hạn mức (K4 Điều 10 NĐ 103)"
            else:
                in_rate_lo, in_rate_hi = 1.0, 1.0
                over_rate_lo, over_rate_hi = 1.0, 1.0
                rate_desc = "Sau 01/07/2014: KHÔNG đủ điều kiện cấp GCN không giấy tờ"
        elif document_status == "UNAUTHORIZED_ALLOCATION_ART140":
            in_rate_lo, in_rate_hi = 0.5, 0.7
            over_rate_lo, over_rate_hi = 1.0, 1.0
            rate_desc = "Giao không đúng thẩm quyền (Điều 12 NĐ 103): 50%–70% trong hạn mức (nếu chưa có biên lai nộp tiền), 100% vượt hạn mức"
        else:  # VIOLATION_BEFORE_2014_ART139
            in_rate_lo, in_rate_hi = 0.5, 0.7
            over_rate_lo, over_rate_hi = 1.0, 1.0
            rate_desc = "Đất vi phạm trước 01/07/2014 (Điều 11 NĐ 103): 50%–70% trong hạn mức, 100% vượt hạn mức"

        if state_res_price is not None and state_res_price > 0:
            has_price_basis = True
            price_basis_note_vi = f"Tính theo Đơn giá đất ở Bảng giá Nhà nước: {_fmt_vnd(state_res_price)}/m² × {area_sqm:g} m² (hạn mức {quota_sqm:g} m²)."
            levy_min = int(round((in_quota_area * in_rate_lo + over_quota_area * over_rate_lo) * state_res_price))
            levy_max = int(round((in_quota_area * in_rate_hi + over_quota_area * over_rate_hi) * state_res_price))
            reg_fee = min(int(round(area_sqm * state_res_price * 0.005)), 500_000_000)

            _add_cost_item(
                cost_items,
                name_vi="1. Tiền sử dụng đất khi công nhận QSDĐ lần đầu",
                formula_vi=f"{rate_desc} × {_fmt_vnd(state_res_price)}/m² (trong HM {in_quota_area:g} m², vượt HM {over_quota_area:g} m²)",
                amount_vnd=levy_min if levy_min == levy_max else None,
                min_vnd=levy_min,
                max_vnd=levy_max,
                legal_basis="Điều 9–12 Nghị định 103/2024/NĐ-CP",
                payer_vi="Người sử dụng đất",
                is_official_tax=True,
                note_vi="Chi cục Thuế xác định chính xác tỷ lệ sau khi UBND xã xác nhận mốc thời gian & loại đất.",
            )
            _add_cost_item(
                cost_items,
                name_vi="2. Lệ phí trước bạ nhà đất (0,5%)",
                formula_vi=f"0,5% × {area_sqm:g} m² × {_fmt_vnd(state_res_price)}/m²",
                amount_vnd=reg_fee,
                legal_basis="Điều 8 Nghị định 10/2022/NĐ-CP",
                payer_vi="Người sử dụng đất",
                is_official_tax=True,
            )
        else:
            has_price_basis = False
            price_basis_note_vi = "Chưa nhập Đơn giá đất ở Bảng giá UBND tỉnh tại tuyến đường này → Hiển thị công thức chuẩn NĐ 103/2024 (tuyệt đối không bịa giá)."
            _add_cost_item(
                cost_items,
                name_vi="1. Tiền sử dụng đất khi công nhận QSDĐ lần đầu",
                formula_vi=f"{rate_desc} × Giá đất ở Bảng giá UBND tỉnh",
                amount_vnd=None,
                legal_basis="Điều 9–12 Nghị định 103/2024/NĐ-CP",
                payer_vi="Người sử dụng đất",
                is_official_tax=True,
            )
            _add_cost_item(
                cost_items,
                name_vi="2. Lệ phí trước bạ nhà đất (0,5%)",
                formula_vi=f"0,5% × {area_sqm:g} m² × Giá đất ở Bảng giá UBND tỉnh",
                amount_vnd=None,
                legal_basis="Điều 8 Nghị định 10/2022/NĐ-CP",
                payer_vi="Người sử dụng đất",
                is_official_tax=True,
            )

        if not has_vn2000_map:
            survey_lo = 3_000_000 if area_sqm <= 500 else 5_500_000
            survey_hi = 7_000_000 if area_sqm <= 500 else 14_000_000
            _add_cost_item(
                cost_items,
                name_vi="3. Phí đo đạc lập Mảnh trích đo VN-2000",
                formula_vi="Đơn giá dịch vụ đo đạc địa chính có giấy phép (theo diện tích & địa bàn)",
                amount_vnd=None,
                min_vnd=survey_lo,
                max_vnd=survey_hi,
                legal_basis="Điều 28 Nghị định 101/2024/NĐ-CP",
                payer_vi="Người sử dụng đất",
                is_official_tax=False,
            )
        _add_cost_item(
            cost_items,
            name_vi="4. Phí thẩm định hồ sơ & Lệ phí cấp bìa Sổ đỏ",
            formula_vi="Mức thu Nghị quyết HĐND cấp tỉnh (lệ phí cấp GCN ≤ 100.000đ + thẩm định hồ sơ)",
            amount_vnd=None,
            min_vnd=600_000,
            max_vnd=2_500_000,
            legal_basis="Thông tư 85/2019/TT-BTC & NQ HĐND tỉnh",
            payer_vi="Người sử dụng đất",
            is_official_tax=True,
        )

        roadmap_steps = [
            {
                "step_no": 1,
                "title_vi": "Đo đạc lập Mảnh trích đo địa chính VN-2000 & ký giáp ranh",
                "agency_vi": "Đơn vị đo đạc có giấy phép / Chi nhánh VPĐKĐĐ",
                "duration_days_vi": "5 – 10 ngày",
                "detail_vi": "Xác định ranh giới thực tế không chồng lấn hàng xóm, xin chữ ký giáp ranh 4 phía.",
            },
            {
                "step_no": 2,
                "title_vi": "Xác nhận nguồn gốc sử dụng đất & niêm yết công khai",
                "agency_vi": "UBND cấp xã / phường nơi có đất",
                "duration_days_vi": "15 ngày niêm yết công khai (nếu đất không giấy tờ)",
                "detail_vi": "UBND xã xác nhận sử dụng ổn định, không tranh chấp và phù hợp quy hoạch.",
            },
            {
                "step_no": 3,
                "title_vi": "Nộp hồ sơ đăng ký cấp GCN (Mẫu 04/ĐK) tại Bộ phận Một cửa",
                "agency_vi": "Trung tâm Phục vụ HCC / Chi nhánh VPĐKĐĐ",
                "duration_days_vi": "≤ 20 ngày làm việc thẩm định",
                "detail_vi": "VPĐKĐĐ kiểm tra hồ sơ, trích chuyển thông tin địa chính sang Chi cục Thuế.",
            },
            {
                "step_no": 4,
                "title_vi": "Thực hiện nghĩa vụ tài chính & Nhận Sổ đỏ gốc",
                "agency_vi": "Chi cục Thuế & UBND cấp có thẩm quyền",
                "duration_days_vi": "≤ 03 ngày làm việc sau khi nộp đủ thuế/phí",
                "detail_vi": "Nộp tiền sử dụng đất & lệ phí trước bạ theo Thông báo thuế (có thể xin ghi nợ nếu đủ điều kiện) rồi nhận GCN.",
            },
        ]

    # -------------------------------------------------------------------------
    # PROCEDURE 2: CONVERT_TO_RESIDENTIAL (Lên Thổ cư — Chuyển mục đích)
    # -------------------------------------------------------------------------
    elif procedure_type == "CONVERT_TO_RESIDENTIAL":
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_116"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_159"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["ND103_ART8"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["ND10_2022"].__dict__)

        if not has_existing_cert:
            hard_block = True
            score -= 45
            checks.append({
                "criterion": "Giấy chứng nhận QSDĐ (Sổ đỏ) hiện có",
                "status": "FAIL",
                "detail": "Chưa có Sổ đỏ đất nông nghiệp — BẮT BUỘC phải hoàn tất cấp Sổ đỏ lần đầu trước khi xin chuyển mục đích lên thổ cư.",
                "clause": "Điều 121 Luật Đất đai 2024",
            })
            missing_docs.append("Bản gốc Giấy chứng nhận QSDĐ (Sổ đỏ) của thửa đất nông nghiệp.")
            _add_risk(
                risks=risk_alerts,
                severity="CRITICAL",
                code="NO_CERT_FOR_CONVERSION",
                title_vi="Chưa có Sổ đỏ — KHÔNG thể làm thủ tục lên Thổ cư ngay",
                impact_vi="Cơ quan Nhà nước chỉ tiếp nhận hồ sơ xin chuyển mục đích lên đất ở đối với thửa đất đã được cấp Giấy chứng nhận hợp pháp.",
                mitigation_vi="Phải thực hiện bước 'Cấp Sổ đỏ lần đầu' trước, sau đó mới nộp đơn xin chuyển mục đích sử dụng đất.",
                legal_basis="Điều 121 Luật Đất đai 2024 & NĐ 101/2024/NĐ-CP",
            )
        else:
            checks.append({
                "criterion": "Giấy chứng nhận QSDĐ (Sổ đỏ) hiện có",
                "status": "PASS",
                "detail": "Thửa đất đã có Sổ đỏ hợp pháp để lập hồ sơ xin chuyển mục đích.",
                "clause": "Điều 121 Luật Đất đai 2024",
            })

        # CRITICAL CHECK: Planning MUST be ODT or ONT!
        if zoning_code in RESIDENTIAL_CODES:
            checks.append({
                "criterion": "Sự phù hợp Quy hoạch đất ở (Điều 116 Luật Đất đai 2024)",
                "status": "PASS",
                "detail": f"Thửa đất nằm trong quy hoạch đất ở ({zoning_code}) — ĐÁP ỨNG điều kiện cốt lõi để xin lên thổ cư theo Khoản 5 Điều 116.",
                "clause": "Khoản 5 Điều 116 Luật Đất đai 2024",
            })
        elif zoning_code == "UNSYNCED":
            score -= 20
            checks.append({
                "criterion": "Sự phù hợp Quy hoạch đất ở (Điều 116)",
                "status": "WARN",
                "detail": "Chưa xác định được vị trí có phủ quy hoạch đất ở (ODT/ONT) hay không — không thể đảm bảo được duyệt lên thổ cư.",
                "clause": "Khoản 5 Điều 116 Luật Đất đai 2024",
            })
            _add_risk(
                risks=risk_alerts,
                severity="HIGH",
                code="PROMISE_CONVERSION_SCAM",
                title_vi="Cảnh báo rủi ro mua đất vườn/nông nghiệp hứa 'bao lên thổ cư' khi chưa rõ quy hoạch",
                impact_vi="Nếu quy hoạch sử dụng đất cấp huyện KHÔNG phủ màu hồng đất ở (ODT/ONT), hồ sơ lên thổ cư chắc chắn bị bác bỏ dù đất nằm cạnh khu dân cư.",
                mitigation_vi="Bắt buộc xin văn bản cung cấp thông tin quy hoạch có dấu đỏ xác nhận phủ đất ở (ODT/ONT) và còn chỉ tiêu/kế hoạch chuyển mục đích trước khi mua.",
                legal_basis="Điều 116 Luật Đất đai 2024",
            )
        else:
            hard_block = True
            score -= 55
            checks.append({
                "criterion": "Sự phù hợp Quy hoạch đất ở (Điều 116 Luật Đất đai 2024)",
                "status": "FAIL",
                "detail": f"Quy hoạch hiện tại là {zoning_code} (KHÔNG PHẢI đất ở ODT/ONT) — KHÔNG ĐƯỢC PHÉP chuyển mục đích lên thổ cư!",
                "clause": "Điều 116 & Điều 121 Luật Đất đai 2024",
            })
            _add_risk(
                risks=risk_alerts,
                severity="CRITICAL",
                code="NOT_RESIDENTIAL_ZONING",
                title_vi=f"Quy hoạch là {zoning_code} (không phải đất ở ODT/ONT) — BỊ CẤM LÊN THỔ CƯ!",
                impact_vi="Đơn xin chuyển mục đích sang đất ở sẽ bị UBND cấp huyện từ chối 100%. Nếu cố xây nhà ở trên nền đất này sẽ bị xử phạt và cưỡng chế tháo dỡ.",
                mitigation_vi="Chỉ mua nếu mục đích là canh tác/đầu tư dài hạn chờ điều chỉnh quy hoạch kỳ sau (rủi ro cao), tuyệt đối không tin lời cam kết miệng 'chạy lên thổ cư'.",
                legal_basis="Điều 116 Luật Đất đai 2024",
            )

        # Special rule for Rice Land (LUC)
        if current_code == "LUC":
            score -= 12
            citations.append(LEGAL_KNOWLEDGE_BASE["ART_122"].__dict__)
            checks.append({
                "criterion": "Điều kiện đặc thù đất chuyên trồng lúa nước (LUC)",
                "status": "WARN",
                "detail": "Đất trồng lúa (LUC) chịu quản lý chặt theo Điều 122 Luật Đất đai 2024; ngoài tiền sử dụng đất có thể phải nộp thêm phí bảo vệ, phát triển đất trồng lúa và phụ thuộc hạn mức/chỉ tiêu tỉnh.",
                "clause": "Điều 122 Luật Đất đai 2024",
            })
            _add_risk(
                risks=risk_alerts,
                severity="HIGH",
                code="RICE_LAND_LUC_RESTRICTION",
                title_vi="Đất chuyên trồng lúa (LUC) — Thủ tục khắt khe & phát sinh phí bảo vệ đất lúa",
                impact_vi="Thời gian xét duyệt thường kéo dài hơn đất trồng cây lâu năm (CLN), bị siết chặt diện tích cho phép chuyển và phát sinh thêm khoản nộp bảo vệ, phát triển đất trồng lúa (tính theo % diện tích × giá đất lúa).",
                mitigation_vi="Kiểm tra trực tiếp tại Phòng Nông nghiệp & Môi trường huyện xem thửa đất LUC có nằm trong chỉ tiêu chuyển mục đích năm nay hay không.",
                legal_basis="Điều 122 Luật Đất đai 2024 & NĐ 112/2024/NĐ-CP",
            )
        elif current_code in RESIDENTIAL_CODES:
            checks.append({
                "criterion": "Loại đất hiện tại trên Sổ đỏ",
                "status": "PASS",
                "detail": f"Thửa đất đã là đất ở ({current_code}) — không cần làm thủ tục lên thổ cư trừ trường hợp chuyển thêm phần đất vườn liền kề.",
                "clause": "Thông tư 08/2024/TT-BTNMT",
            })

        if not has_road_access:
            score -= 15
            checks.append({
                "criterion": "Lối đi & hạ tầng tiếp giáp đường giao thông",
                "status": "WARN",
                "detail": "Thửa đất không tiếp giáp đường giao thông công cộng — nhiều địa phương từ chối hoặc yêu cầu mở lối đi hợp pháp trước khi duyệt chuyển lên đất ở.",
                "clause": "Điều 116 & Điều 220 Luật Đất đai 2024",
            })
            _add_risk(
                risks=risk_alerts,
                severity="HIGH",
                code="NO_ROAD_FOR_CONVERSION",
                title_vi="Đất không giáp đường giao thông công cộng",
                impact_vi="Khó được phê duyệt chuyển mục đích sang đất ở, không xin được giấy phép xây dựng và không thể tách thửa về sau.",
                mitigation_vi="Yêu cầu xác minh lối đi thể hiện trên bản đồ địa chính chính quy (không phải đường đi nhờ qua đất người khác).",
                legal_basis="Điều 220 Luật Đất đai 2024",
            )

        # ALWAYS surface the 2025–2026 New State Land Price Table Financial Shock Risk!
        _add_risk(
            risks=risk_alerts,
            severity="MEDIUM",
            code="LAND_PRICE_TABLE_2026_SURGE",
            title_vi="Lưu ý chi phí lên thổ cư theo Bảng giá đất mới 2025–2026 (Luật Đất đai 2024)",
            impact_vi="Từ Luật Đất đai 2024 (và Bảng giá đất mới áp dụng từ 01/01/2026), bảng giá đất Nhà nước đã được điều chỉnh tăng tiệm cận giá thị trường và KHÔNG còn phân biệt nộp 50% trong hạn mức như NĐ 45/2014 cũ — tiền sử dụng đất tính 100% chênh lệch (Giá đất ở − Giá đất nông nghiệp)!",
            mitigation_vi="Luôn kiểm tra Quyết định Bảng giá đất mới nhất của UBND tỉnh tại đúng tuyến đường/vị trí (VT1–VT4) trước khi tính toán biên lợi nhuận đầu tư.",
            legal_basis="Điều 159 Luật Đất đai 2024 & Điều 8 NĐ 103/2024/NĐ-CP",
        )

        # --- Exact Statutory Cost Calculation for CONVERT_TO_RESIDENTIAL (Điều 8 NĐ 103/2024) ---
        agri_used = state_agri_price if state_agri_price is not None else 0
        if state_res_price is not None and state_res_price > 0:
            has_price_basis = True
            diff_per_sqm = max(0, state_res_price - agri_used)
            land_use_levy = int(round(area_sqm * diff_per_sqm))
            reg_fee = min(int(round(area_sqm * state_res_price * 0.005)), 500_000_000)

            price_basis_note_vi = (
                f"Áp dụng công thức chuẩn Điều 8 NĐ 103/2024: Giá đất ở {_fmt_vnd(state_res_price)}/m² − "
                f"Giá đất nông nghiệp {_fmt_vnd(agri_used)}/m²"
                + (" (bạn chưa nhập giá đất nông nghiệp — đang tạm trừ 0đ, thực tế sẽ giảm nhẹ khi trừ giá đất NN)." if state_agri_price is None else ".")
            )

            _add_cost_item(
                cost_items,
                name_vi="1. Tiền sử dụng đất chuyển mục đích lên Thổ cư",
                formula_vi=f"{area_sqm:g} m² × ({_fmt_vnd(state_res_price)} − {_fmt_vnd(agri_used)}) = {area_sqm:g} × {_fmt_vnd(diff_per_sqm)}/m²",
                amount_vnd=land_use_levy,
                legal_basis="Điều 8 Nghị định 103/2024/NĐ-CP",
                payer_vi="Chủ sử dụng đất",
                is_official_tax=True,
                note_vi="Khoản tiền lớn nhất! Nộp tại Kho bạc/Ngân hàng theo Thông báo của Chi cục Thuế.",
            )
            _add_cost_item(
                cost_items,
                name_vi="2. Lệ phí trước bạ (tối đa 0,5% giá đất ở)",
                formula_vi=f"0,5% × {area_sqm:g} m² × {_fmt_vnd(state_res_price)}/m²",
                amount_vnd=reg_fee,
                legal_basis="Điều 8 Nghị định 10/2022/NĐ-CP",
                payer_vi="Chủ sử dụng đất",
                is_official_tax=True,
                note_vi="Trường hợp trước đây đã nộp trước bạ đất nông nghiệp, cơ quan thuế đối chiếu bù trừ theo quy định địa phương.",
            )
            if current_code == "LUC" and agri_used > 0:
                rice_fee_lo = int(round(area_sqm * agri_used * 0.5))
                rice_fee_hi = int(round(area_sqm * agri_used * 1.0))
                _add_cost_item(
                    cost_items,
                    name_vi="3. Tiền bảo vệ, phát triển đất trồng lúa (đặc thù đất LUC)",
                    formula_vi=f"(50% – 100%) × {area_sqm:g} m² × Giá đất trồng lúa ({_fmt_vnd(agri_used)}/m²)",
                    amount_vnd=None,
                    min_vnd=rice_fee_lo,
                    max_vnd=rice_fee_hi,
                    legal_basis="Điều 122 Luật Đất đai 2024 & NĐ 112/2024/NĐ-CP",
                    payer_vi="Chủ sử dụng đất",
                    is_official_tax=True,
                )
        else:
            has_price_basis = False
            price_basis_note_vi = "Chưa nhập Đơn giá đất ở theo Bảng giá đất UBND tỉnh → Hiển thị công thức chuẩn Điều 8 NĐ 103/2024 (tuyệt đối không tự bịa số tiền)."
            _add_cost_item(
                cost_items,
                name_vi="1. Tiền sử dụng đất chuyển mục đích lên Thổ cư",
                formula_vi=f"{area_sqm:g} m² × (Giá đất ở Bảng giá UBND tỉnh − Giá đất nông nghiệp Bảng giá UBND tỉnh)",
                amount_vnd=None,
                legal_basis="Điều 8 Nghị định 103/2024/NĐ-CP",
                payer_vi="Chủ sử dụng đất",
                is_official_tax=True,
            )
            _add_cost_item(
                cost_items,
                name_vi="2. Lệ phí trước bạ nhà đất (0,5%)",
                formula_vi=f"0,5% × {area_sqm:g} m² × Giá đất ở Bảng giá UBND tỉnh",
                amount_vnd=None,
                legal_basis="Điều 8 Nghị định 10/2022/NĐ-CP",
                payer_vi="Chủ sử dụng đất",
                is_official_tax=True,
            )

        _add_cost_item(
            cost_items,
            name_vi="Phí đo đạc tách ranh phần lên thổ cư VN-2000",
            formula_vi="Đo đạc xác định ranh diện tích chuyển mục đích (nếu chuyển một phần thửa hoặc sổ cũ chưa có tọa độ)",
            amount_vnd=None,
            min_vnd=0 if has_vn2000_map else 2_500_000,
            max_vnd=1_500_000 if has_vn2000_map else 6_000_000,
            legal_basis="Nghị định 101/2024/NĐ-CP",
            payer_vi="Chủ sử dụng đất",
            is_official_tax=False,
        )
        _add_cost_item(
            cost_items,
            name_vi="Phí thẩm định hồ sơ & Lệ phí cấp đổi / chỉnh lý Sổ đỏ",
            formula_vi="Theo Nghị quyết HĐND cấp tỉnh",
            amount_vnd=None,
            min_vnd=600_000,
            max_vnd=3_000_000,
            legal_basis="Thông tư 85/2019/TT-BTC & NQ HĐND tỉnh",
            payer_vi="Chủ sử dụng đất",
            is_official_tax=True,
        )

        if not has_vn2000_map:
            missing_docs.append("Trích lục bản đồ địa chính hoặc trích đo tách ranh phần diện tích xin chuyển mục đích (VN-2000).")
        missing_docs.append("Đơn xin chuyển mục đích sử dụng đất (Mẫu số 02c ban hành kèm NĐ 102/2024/NĐ-CP).")

        roadmap_steps = [
            {
                "step_no": 1,
                "title_vi": "Kiểm tra Quy hoạch sử dụng đất cấp huyện (phải phủ ODT/ONT)",
                "agency_vi": "Phòng Nông nghiệp & Môi trường / Chi nhánh VPĐKĐĐ",
                "duration_days_vi": "3 – 5 ngày",
                "detail_vi": "Xác nhận chắc chắn vị trí thửa đất thuộc quy hoạch đất ở và phù hợp kế hoạch chuyển mục đích.",
            },
            {
                "step_no": 2,
                "title_vi": "Nộp hồ sơ xin chuyển mục đích sử dụng đất tại Bộ phận Một cửa",
                "agency_vi": "UBND cấp huyện / Trung tâm Phục vụ HCC",
                "duration_days_vi": "≤ 15 ngày làm việc thẩm định & ra Quyết định",
                "detail_vi": "Gồm Đơn Mẫu 02c, bản gốc Sổ đỏ, trích đo VN-2000. Cơ quan TN&MT thẩm định thực địa và trình UBND cấp huyện ký Quyết định cho phép chuyển mục đích.",
            },
            {
                "step_no": 3,
                "title_vi": "Nhận Thông báo nộp tiền sử dụng đất & thanh toán tại Ngân hàng",
                "agency_vi": "Chi cục Thuế khu vực",
                "duration_days_vi": "Nộp trong 30 ngày (50%) và 90 ngày (50% còn lại) kể từ ngày ký TB",
                "detail_vi": "Chi cục Thuế tính chính xác tiền sử dụng đất theo Bảng giá đất hiện hành và lệ phí trước bạ.",
            },
            {
                "step_no": 4,
                "title_vi": "Cập nhật mục đích đất ở (ODT/ONT) lên Sổ đỏ / Cấp đổi sổ mới",
                "agency_vi": "Chi nhánh Văn phòng Đăng ký đất đai",
                "duration_days_vi": "3 – 5 ngày sau khi nộp biên lai thuế",
                "detail_vi": "Nhận lại Sổ đỏ đã chuyển sang mục đích Đất ở đô thị (ODT) hoặc Đất ở nông thôn (ONT).",
            },
        ]

    # -------------------------------------------------------------------------
    # PROCEDURE 3: TRANSFER_BUY_SELL (Mua bán / Chuyển nhượng / Sang tên)
    # -------------------------------------------------------------------------
    elif procedure_type == "TRANSFER_BUY_SELL":
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_45"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["PIT_2PCT"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["ND10_2022"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["TT257_NOTARY"].__dict__)

        if not has_existing_cert:
            hard_block = True
            score -= 60
            checks.append({
                "criterion": "Điều kiện bắt buộc có Sổ đỏ khi chuyển nhượng (Điều 45)",
                "status": "FAIL",
                "detail": "Đất CHƯA CÓ SỔ ĐỎ — KHÔNG đủ điều kiện công chứng chuyển nhượng hợp pháp! Mua bán giấy tay/vi bằng tiềm ẩn rủi ro mất trắng tài sản.",
                "clause": "Khoản 1 Điều 45 Luật Đất đai 2024",
            })
            missing_docs.append("Bản gốc Giấy chứng nhận QSDĐ (Sổ đỏ) hợp pháp đứng tên bên bán.")
            _add_risk(
                risks=risk_alerts,
                severity="CRITICAL",
                code="HANDWRITTEN_SALE_VOID",
                title_vi="CẢNH BÁO ĐỎ: CẤM MUA BÁN ĐẤT CHƯA SỔ BẰNG GIẤY TAY / VI BẰNG!",
                impact_vi="Vi bằng của Thừa phát lại KHÔNG có giá trị thay thế công chứng chuyển nhượng QSDĐ. Hợp đồng viết tay có nguy cơ bị tuyên vô hiệu, chủ đất bán cho nhiều người hoặc không bao giờ ra được sổ.",
                mitigation_vi="Tuyệt đối dừng giao dịch cho đến khi bên bán hoàn tất thủ tục cấp Sổ đỏ chính chủ đứng tên mình.",
                legal_basis="Điều 27 & Điều 45 Luật Đất đai 2024",
            )
        else:
            checks.append({
                "criterion": "Điều kiện bắt buộc có Sổ đỏ khi chuyển nhượng (Điều 45)",
                "status": "PASS",
                "detail": "Đất đã có Sổ đỏ — đáp ứng điều kiện tiên quyết để công chứng chuyển nhượng.",
                "clause": "Khoản 1 Điều 45 Luật Đất đai 2024",
            })

        # ALWAYS remind buyers about 2-price tax evasion risk & actual area mismatch!
        _add_risk(
            risks=risk_alerts,
            severity="MEDIUM",
            code="TWO_PRICE_TAX_RISK",
            title_vi="Rủi ro kê khai giá hợp đồng công chứng thấp hơn thực tế (2 giá)",
            impact_vi="Cơ quan Thuế sẽ ấn định lại thuế theo Bảng giá đất 2025–2026 nếu giá hợp đồng thấp hơn Bảng giá Nhà nước; trường hợp kê khai gian dối chênh lệch lớn có thể bị phạt 1–3 lần tiền thuế trốn hoặc truy cứu hình sự, đồng thời khi hủy hợp đồng bên mua chỉ được hoàn theo giá ghi trên hợp đồng công chứng!",
            mitigation_vi="Kê khai đúng giá giao dịch thực tế trên hợp đồng công chứng và thanh toán qua chuyển khoản ngân hàng ghi rõ nội dung mua bán thửa đất.",
            legal_basis="Luật Quản lý thuế & Thông tư 111/2013/TT-BTC",
        )
        if not has_vn2000_map:
            _add_risk(
                risks=risk_alerts,
                severity="MEDIUM",
                code="BOUNDARY_MISMATCH_RISK",
                title_vi="Rủi ro sai lệch diện tích thực tế so với Sổ đỏ cũ",
                impact_vi="Sổ đỏ cấp cũ (chưa đo tọa độ VN-2000) thường chênh diện tích 5%–15% hoặc chồng lấn ranh với nhà bên cạnh, gây ách tắc khi sang tên hoặc xây nhà.",
                mitigation_vi="Thuê đo đạc kiểm tra diện tích thực tế và đối chiếu mốc ranh trên thực địa trước ngày công chứng thanh toán.",
                legal_basis="Nghị định 101/2024/NĐ-CP",
            )

        # --- Exact Statutory Cost Calculation for TRANSFER_BUY_SELL ---
        state_total_value = int(round(area_sqm * state_res_price)) if (state_res_price and state_res_price > 0) else None
        if contract_price and contract_price > 0 and state_total_value:
            taxable_value = max(contract_price, state_total_value)
            basis_source = (
                f"Giá hợp đồng {_fmt_vnd(contract_price)} (cao hơn giá Nhà nước {_fmt_vnd(state_total_value)})"
                if contract_price >= state_total_value
                else f"Bảng giá Nhà nước {_fmt_vnd(state_total_value)} (cao hơn giá HĐ {_fmt_vnd(contract_price)} → Thuế áp theo giá NN!)"
            )
            has_price_basis = True
        elif contract_price and contract_price > 0:
            taxable_value = contract_price
            basis_source = f"Giá giao dịch hợp đồng {_fmt_vnd(contract_price)} (cần đối chiếu không thấp hơn Bảng giá đất UBND tỉnh)"
            has_price_basis = True
        elif state_total_value:
            taxable_value = state_total_value
            basis_source = f"Giá trị theo Bảng giá đất Nhà nước ({area_sqm:g} m² × {_fmt_vnd(state_res_price)}/m² = {_fmt_vnd(state_total_value)})"
            has_price_basis = True
        else:
            taxable_value = None
            basis_source = "Chưa nhập Giá giao dịch hợp đồng hoặc Đơn giá Bảng giá Nhà nước"
            has_price_basis = False

        price_basis_note_vi = f"Giá trị tính thuế/phí: {basis_source}."

        if taxable_value is not None:
            pit_tax = int(round(taxable_value * 0.02))
            reg_fee = min(int(round(taxable_value * 0.005)), 500_000_000)
            notary_fee = _calculate_notary_fee_tt257(contract_price or taxable_value)

            _add_cost_item(
                cost_items,
                name_vi="1. Thuế Thu nhập cá nhân (TNCN — 2%)",
                formula_vi=f"2% × {_fmt_vnd(taxable_value)}",
                amount_vnd=pit_tax,
                legal_basis="Thông tư 111/2013/TT-BTC",
                payer_vi="Bên bán (hoặc theo thỏa thuận)",
                is_official_tax=True,
                note_vi="Được MIỄN 0đ nếu là tài sản nhà/đất duy nhất tại VN sở hữu ≥ 183 ngày hoặc chuyển nhượng giữa cha mẹ – con – vợ chồng – anh chị em ruột.",
            )
            _add_cost_item(
                cost_items,
                name_vi="2. Lệ phí trước bạ sang tên (0,5%)",
                formula_vi=f"0,5% × {_fmt_vnd(taxable_value)} (tối đa 500 triệu ₫)",
                amount_vnd=reg_fee,
                legal_basis="Điều 8 Nghị định 10/2022/NĐ-CP",
                payer_vi="Bên mua (hoặc theo thỏa thuận)",
                is_official_tax=True,
            )
            _add_cost_item(
                cost_items,
                name_vi="3. Phí công chứng Hợp đồng chuyển nhượng",
                formula_vi=f"Biểu phí lũy tiến Thông tư 257 trên giá trị {_fmt_vnd(contract_price or taxable_value)}",
                amount_vnd=notary_fee,
                legal_basis="Điều 4 Thông tư 257/2016/TT-BTC",
                payer_vi="Bên mua / Thỏa thuận 2 bên",
                is_official_tax=True,
                note_vi="Chưa gồm thù lao soạn thảo/sao y tại văn phòng công chứng (~300.000 – 1.000.000đ).",
            )
        else:
            _add_cost_item(
                cost_items,
                name_vi="1. Thuế Thu nhập cá nhân (TNCN — 2%)",
                formula_vi="2% × max(Giá hợp đồng công chứng, Diện tích × Bảng giá đất Nhà nước)",
                amount_vnd=None,
                legal_basis="Thông tư 111/2013/TT-BTC",
                payer_vi="Bên bán",
                is_official_tax=True,
            )
            _add_cost_item(
                cost_items,
                name_vi="2. Lệ phí trước bạ sang tên (0,5%)",
                formula_vi="0,5% × max(Giá hợp đồng công chứng, Diện tích × Bảng giá đất Nhà nước)",
                amount_vnd=None,
                legal_basis="Điều 8 Nghị định 10/2022/NĐ-CP",
                payer_vi="Bên mua",
                is_official_tax=True,
            )
            _add_cost_item(
                cost_items,
                name_vi="3. Phí công chứng Hợp đồng chuyển nhượng",
                formula_vi="Lũy tiến 0,02% – 0,1% theo giá trị hợp đồng (tối đa 70 triệu ₫)",
                amount_vnd=None,
                legal_basis="Điều 4 Thông tư 257/2016/TT-BTC",
                payer_vi="Bên mua / Thỏa thuận",
                is_official_tax=True,
            )

        _add_cost_item(
            cost_items,
            name_vi="4. Phí thẩm định hồ sơ đăng ký biến động & Cấp đổi phôi sổ",
            formula_vi="Mức thu HĐND cấp tỉnh (cấp phôi sổ mới hoặc chỉnh lý trang 4)",
            amount_vnd=None,
            min_vnd=500_000,
            max_vnd=2_500_000,
            legal_basis="Thông tư 85/2019/TT-BTC & NQ HĐND tỉnh",
            payer_vi="Bên mua",
            is_official_tax=True,
        )

        missing_docs.extend([
            "CCCD gắn chip, Giấy đăng ký kết hôn (hoặc Giấy xác nhận tình trạng hôn nhân) của cả 2 bên.",
            "Hợp đồng chuyển nhượng QSDĐ đã được công chứng tại tổ chức hành nghề công chứng.",
            "Tờ khai Thuế TNCN (Mẫu 03/BĐS-TNCN), Tờ khai Lệ phí trước bạ & Đơn đăng ký biến động (Mẫu 11/ĐK).",
        ])

        roadmap_steps = [
            {
                "step_no": 1,
                "title_vi": "Kiểm tra Sổ đỏ thật, tình trạng ngăn chặn/thế chấp & quy hoạch gốc",
                "agency_vi": "Văn phòng Công chứng (tra hệ thống UCHI) & VPĐKĐĐ",
                "duration_days_vi": "1 – 2 ngày trước khi đặt cọc",
                "detail_vi": "Xác minh không có quyết định kê biên, ngăn chặn giao dịch, đang thế chấp hoặc tranh chấp.",
            },
            {
                "step_no": 2,
                "title_vi": "Ký Hợp đồng chuyển nhượng công chứng & thanh toán qua ngân hàng",
                "agency_vi": "Phòng / Văn phòng Công chứng nơi có đất",
                "duration_days_vi": "01 ngày làm việc",
                "detail_vi": "Đủ 100% đồng sở hữu/vợ chồng ký tên lăn tay; giữ lại một phần nhỏ (nếu thỏa thuận) cho tới khi hoàn tất bàn giao hồ sơ.",
            },
            {
                "step_no": 3,
                "title_vi": "Nộp hồ sơ đăng ký biến động & kê khai Thuế TNCN + Trước bạ",
                "agency_vi": "Chi nhánh VPĐKĐĐ / Bộ phận Một cửa cấp huyện",
                "duration_days_vi": "Trong vòng 10 ngày kể từ ngày công chứng (quá 30 ngày bị phạt chậm đăng ký!)",
                "detail_vi": "VPĐKĐĐ chuyển phiếu thông tin sang Chi cục Thuế để ra Thông báo nộp thuế TNCN 2% và trước bạ 0,5%.",
            },
            {
                "step_no": 4,
                "title_vi": "Nộp thuế tại Ngân hàng & Nhận Sổ đỏ đứng tên chủ mới",
                "agency_vi": "Chi nhánh Văn phòng Đăng ký đất đai",
                "duration_days_vi": "≤ 10 ngày làm việc (không tính ngày nộp thuế)",
                "detail_vi": "Kiểm tra kỹ họ tên, số CCCD, diện tích, mục đích sử dụng đất trên Sổ đỏ mới/trang 4.",
            },
        ]

    # -------------------------------------------------------------------------
    # PROCEDURE 4: SPLIT_PARCEL (Tách thửa / Hợp thửa — Điều 220)
    # -------------------------------------------------------------------------
    elif procedure_type == "SPLIT_PARCEL":
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_220"].__dict__)

        if not has_existing_cert:
            hard_block = True
            score -= 50
            checks.append({
                "criterion": "Sổ đỏ hợp pháp của thửa đất gốc",
                "status": "FAIL",
                "detail": "Chưa có Sổ đỏ — không đủ điều kiện tách thửa theo Khoản 1 Điều 220 Luật Đất đai 2024.",
                "clause": "Khoản 1 Điều 220 Luật Đất đai 2024",
            })
            missing_docs.append("Bản gốc Giấy chứng nhận QSDĐ (Sổ đỏ) còn thời hạn sử dụng.")
        else:
            checks.append({
                "criterion": "Sổ đỏ hợp pháp của thửa đất gốc",
                "status": "PASS",
                "detail": "Thửa đất đã có Sổ đỏ hợp pháp.",
                "clause": "Khoản 1 Điều 220 Luật Đất đai 2024",
            })

        if not has_road_access:
            hard_block = True
            score -= 50
            checks.append({
                "criterion": "Điều kiện lối đi kết nối đường công cộng (Điều 220)",
                "status": "FAIL",
                "detail": "KHÔNG có lối đi kết nối đường giao thông công cộng hiện có — BỊ TỪ CHỐI TÁCH THỬA theo Khoản 1 Điều 220 Luật Đất đai 2024!",
                "clause": "Khoản 1 Điều 220 Luật Đất đai 2024",
            })
            _add_risk(
                risks=risk_alerts,
                severity="CRITICAL",
                code="SPLIT_NO_PUBLIC_ROAD",
                title_vi="BỊ CHẶN TÁCH THỬA: Các thửa sau tách bắt buộc có lối đi nối đường công cộng!",
                impact_vi="Luật Đất đai 2024 siết chặt tách thửa: mọi thửa hình thành sau tách đều phải có lối đi nối đường giao thông công cộng, bảo đảm cấp thoát nước; tự chừa đường nội bộ trên đất nông nghiệp không được chấp thuận nếu không phù hợp quy hoạch.",
                mitigation_vi="Kiểm tra phương án chừa lối đi chung hợp lệ theo Quyết định tách thửa riêng của UBND tỉnh nơi có đất.",
                legal_basis="Khoản 1 Điều 220 Luật Đất đai 2024",
            )
        else:
            checks.append({
                "criterion": "Điều kiện lối đi kết nối đường công cộng (Điều 220)",
                "status": "PASS",
                "detail": "Thửa đất có tiếp giáp đường giao thông công cộng; lưu ý mỗi thửa sau tách đều phải bảo đảm tiếp giáp lối đi tối thiểu theo quy định tỉnh.",
                "clause": "Khoản 1 Điều 220 Luật Đất đai 2024",
            })

        # Minimum Area & Frontage per resulting lot
        avg_lot_area = area_sqm / max(2, split_count)
        is_agri_current = current_code in AGRI_CODES
        min_area_threshold = 500.0 if is_agri_current else (36.0 if current_code == "ODT" else 50.0)
        if avg_lot_area < min_area_threshold:
            hard_block = True
            score -= 40
            checks.append({
                "criterion": f"Diện tích bình quân mỗi thửa sau tách ({split_count} thửa)",
                "status": "FAIL",
                "detail": (
                    f"Mỗi thửa bình quân chỉ đạt {avg_lot_area:.1f} m² — NHỎ HƠN ngưỡng tối thiểu phổ biến "
                    f"({min_area_threshold:g} m² cho đất {current_code}). Khả năng rất cao bị từ chối tách thửa!"
                ),
                "clause": "Khoản 2 Điều 220 Luật Đất đai 2024",
            })
            _add_risk(
                risks=risk_alerts,
                severity="CRITICAL",
                code="SPLIT_UNDER_MIN_AREA",
                title_vi=f"Không đủ diện tích tối thiểu tách thửa ({avg_lot_area:.1f} m²/thửa < {min_area_threshold:g} m²)",
                impact_vi=(
                    "Đất nông nghiệp tại đa số tỉnh yêu cầu tối thiểu 500–1.000 m²/thửa sau tách; đất ở tối thiểu 36–80 m²/thửa tùy quận/huyện. "
                    "Hồ sơ không đạt diện tích tối thiểu sẽ bị trả lại ngay."
                ),
                mitigation_vi="Giảm số thửa muốn tách, hoặc hợp thửa với thửa liền kề, hoặc chuyển mục đích sang đất ở (nếu phủ quy hoạch ODT/ONT) trước khi tách.",
                legal_basis="Khoản 2 & 4 Điều 220 Luật Đất đai 2024",
            )
        else:
            checks.append({
                "criterion": f"Diện tích bình quân mỗi thửa sau tách ({split_count} thửa)",
                "status": "PASS",
                "detail": f"Mỗi thửa bình quân đạt {avg_lot_area:.1f} m² (đối chiếu thêm hạn mức tối thiểu cụ thể theo QĐ UBND tỉnh sở tại).",
                "clause": "Khoản 2 Điều 220 Luật Đất đai 2024",
            })

        if frontage_m is not None and frontage_m > 0:
            avg_frontage = frontage_m / max(2, split_count)
            if avg_frontage < 3.5:
                score -= 20
                checks.append({
                    "criterion": "Chiều rộng mặt tiền mỗi thửa sau tách",
                    "status": "WARN",
                    "detail": f"Mặt tiền chia bình quân chỉ ~{avg_frontage:.2f} m/thửa (đa số tỉnh yêu cầu tối thiểu 3m–4m mặt tiền và chiều sâu ≥ 4m–5m).",
                    "clause": "Khoản 2 Điều 220 Luật Đất đai 2024",
                })
                _add_risk(
                    risks=risk_alerts,
                    severity="HIGH",
                    code="SPLIT_NARROW_FRONTAGE",
                    title_vi=f"Mặt tiền sau tách hẹp (~{avg_frontage:.2f} m/thửa) — Nguy cơ không đạt chuẩn chiều ngang",
                    impact_vi="Nhiều UBND tỉnh quy định bắt buộc bề rộng mặt tiền thửa tách ≥ 3,5m – 4,0m (thậm chí ≥ 5m ở khu đô thị mới).",
                    mitigation_vi="Tra cứu đúng Quyết định quy định điều kiện tách thửa hiện hành của UBND tỉnh trước khi lập bản vẽ tách thửa.",
                    legal_basis="Khoản 4 Điều 220 Luật Đất đai 2024",
                )
            else:
                checks.append({
                    "criterion": "Chiều rộng mặt tiền mỗi thửa sau tách",
                    "status": "PASS",
                    "detail": f"Mặt tiền bình quân mỗi thửa ~{avg_frontage:.2f} m — khả quan theo chuẩn mặt tiền phổ biến.",
                    "clause": "Khoản 2 Điều 220 Luật Đất đai 2024",
                })

        # --- Exact Statutory Cost Calculation for SPLIT_PARCEL ---
        has_price_basis = True
        price_basis_note_vi = (
            f"Tách thành {split_count} thửa giữ nguyên chủ sở hữu KHÔNG mất Thuế TNCN 2% và KHÔNG mất Lệ phí trước bạ 0,5% "
            "(chỉ tốn phí đo đạc VN-2000, thẩm định và lệ phí cấp sổ mới)."
        )
        survey_lo = 3_000_000 + max(0, split_count - 2) * 800_000
        survey_hi = 6_500_000 + max(0, split_count - 2) * 1_500_000
        appraise_lo = 800_000 + split_count * 250_000
        appraise_hi = 2_000_000 + split_count * 600_000

        _add_cost_item(
            cost_items,
            name_vi=f"1. Phí đo đạc tách {split_count} thửa & lập Bản vẽ kỹ thuật VN-2000",
            formula_vi=f"Đo hiện trạng + phân chia ranh tọa độ VN-2000 cho {split_count} thửa mới",
            amount_vnd=None,
            min_vnd=survey_lo,
            max_vnd=survey_hi,
            legal_basis="Điều 220 Luật Đất đai 2024 & NĐ 101/2024",
            payer_vi="Chủ sử dụng đất",
            is_official_tax=False,
        )
        _add_cost_item(
            cost_items,
            name_vi=f"2. Phí thẩm định hồ sơ & Lệ phí cấp {split_count} phôi Sổ đỏ mới",
            formula_vi=f"Theo Nghị quyết HĐND cấp tỉnh × {split_count} GCN cấp mới",
            amount_vnd=None,
            min_vnd=appraise_lo,
            max_vnd=appraise_hi,
            legal_basis="Thông tư 85/2019/TT-BTC & NQ HĐND tỉnh",
            payer_vi="Chủ sử dụng đất",
            is_official_tax=True,
        )
        _add_cost_item(
            cost_items,
            name_vi="3. Thuế TNCN (2%) & Lệ phí trước bạ (0,5%)",
            formula_vi="0 ₫ nếu tách thửa vẫn giữ nguyên tên chủ sở hữu (chỉ phát sinh nếu đồng thời chuyển nhượng/tặng cho ngoài diện miễn)",
            amount_vnd=0,
            legal_basis="Luật Thuế TNCN & NĐ 10/2022/NĐ-CP",
            payer_vi="Không phát sinh",
            is_official_tax=True,
        )

        missing_docs.extend([
            "Đơn đề nghị tách thửa / hợp thửa đất (Mẫu số 01/ĐK ban hành kèm NĐ 101/2024/NĐ-CP).",
            f"Bản vẽ tách thửa đất (hệ tọa độ VN-2000) thể hiện rõ diện tích, mặt tiền & lối đi của đủ {split_count} thửa mới.",
        ])

        roadmap_steps = [
            {
                "step_no": 1,
                "title_vi": "Đo đạc lập Bản vẽ tách thửa & kiểm tra chuẩn diện tích tối thiểu UBND tỉnh",
                "agency_vi": "Chi nhánh VPĐKĐĐ hoặc đơn vị đo đạc có giấy phép",
                "duration_days_vi": "5 – 10 ngày",
                "detail_vi": "Kiểm tra ranh lộ giới, diện tích phần còn lại và lối đi chung cho từng thửa.",
            },
            {
                "step_no": 2,
                "title_vi": "Nộp hồ sơ tách thửa (Mẫu 01/ĐK + Sổ đỏ gốc + Bản vẽ tách thửa)",
                "agency_vi": "Bộ phận Một cửa / Chi nhánh VPĐKĐĐ cấp huyện",
                "duration_days_vi": "≤ 15 ngày làm việc",
                "detail_vi": "VPĐKĐĐ kiểm tra điều kiện tách thửa theo Điều 220 và trình ký cấp GCN mới.",
            },
            {
                "step_no": 3,
                "title_vi": f"Nộp phí thẩm định & Nhận {split_count} Giấy chứng nhận (Sổ đỏ) mới",
                "agency_vi": "Chi nhánh Văn phòng Đăng ký đất đai",
                "duration_days_vi": "1 – 2 ngày sau thông báo",
                "detail_vi": "Kiểm tra chính xác số tờ, số thửa mới, tọa độ góc ranh và kích thước cạnh trên từng sổ.",
            },
        ]

    # -------------------------------------------------------------------------
    # PROCEDURE 5: CONSTRUCTION_PERMIT (Xin phép Xây dựng & Hoàn công)
    # -------------------------------------------------------------------------
    elif procedure_type == "CONSTRUCTION_PERMIT":
        citations.append(LEGAL_KNOWLEDGE_BASE["CONSTRUCTION_LAW"].__dict__)
        citations.append(LEGAL_KNOWLEDGE_BASE["ND10_2022"].__dict__)

        if not has_existing_cert:
            hard_block = True
            score -= 45
            checks.append({
                "criterion": "Giấy tờ hợp pháp về đất đai để xin GPXD",
                "status": "FAIL",
                "detail": "Chưa có Sổ đỏ / giấy tờ hợp pháp về QSDĐ — không đủ điều kiện cấp Giấy phép xây dựng.",
                "clause": "Điều 95 Luật Xây dựng",
            })
            missing_docs.append("Bản sao chứng thực Sổ đỏ hoặc giấy tờ hợp pháp về đất đai theo NĐ 53/2017/NĐ-CP.")
        else:
            checks.append({
                "criterion": "Giấy tờ hợp pháp về đất đai để xin GPXD",
                "status": "PASS",
                "detail": "Đã có Giấy chứng nhận QSDĐ hợp pháp.",
                "clause": "Điều 95 Luật Xây dựng",
            })

        if current_code not in RESIDENTIAL_CODES:
            hard_block = True
            score -= 55
            checks.append({
                "criterion": "Mục đích sử dụng đất được phép xây nhà ở",
                "status": "FAIL",
                "detail": f"Đất hiện tại đang là {current_code} (KHÔNG PHẢI đất ở ODT/ONT) — CẤM XÂY DỰNG NHÀ Ở! Phải lên thổ cư trước khi xin GPXD.",
                "clause": "Điều 5 Luật Đất đai 2024 & NĐ 16/2022/NĐ-CP",
            })
            _add_risk(
                risks=risk_alerts,
                severity="CRITICAL",
                code="BUILD_ON_AGRI_LAND_ILLEGAL",
                title_vi=f"CẤM XÂY NHÀ TRÊN ĐẤT {current_code} — Nguy cơ phạt 60–100+ triệu & CƯỠNG CHẾ THÁO DỠ!",
                impact_vi="Xây nhà trái phép trên đất nông nghiệp/trồng cây lâu năm/đất lúa bị xử phạt hành chính nặng theo NĐ 16/2022 & NĐ 123/2024, buộc khôi phục nguyên trạng (đập bỏ) và KHÔNG BAO GIỜ được hoàn công.",
                mitigation_vi="Bắt buộc hoàn tất thủ tục chuyển mục đích sang đất ở (ODT/ONT) trước khi khởi công xây dựng.",
                legal_basis="Nghị định 16/2022/NĐ-CP & NĐ 123/2024/NĐ-CP",
            )
        else:
            checks.append({
                "criterion": "Mục đích sử dụng đất được phép xây nhà ở",
                "status": "PASS",
                "detail": f"Đất ở ({current_code}) đủ điều kiện mục đích sử dụng để lập hồ sơ xin GPXD nhà ở riêng lẻ.",
                "clause": "Điều 89 Luật Xây dựng",
            })

        if overlap_public_pct > 0:
            _add_risk(
                risks=risk_alerts,
                severity="HIGH",
                code="BUILD_IN_SETBACK_NO_COMPENSATION",
                title_vi="Phần diện tích dính lộ giới chỉ được xem xét GPXD có thời hạn (nếu đủ điều kiện) — Không bồi thường khi thu hồi",
                impact_vi="Chủ nhà phải ký cam kết tự tháo dỡ không điều kiện phần công trình trong chỉ giới đường đỏ khi Nhà nước thực hiện quy hoạch mở đường.",
                mitigation_vi="Thiết kế phần kết cấu chính lùi hẳn sau chỉ giới đường đỏ (khoảng lùi xây dựng) để bảo toàn giá trị công trình lâu dài.",
                legal_basis="Điều 94 Luật Xây dựng",
            )

        has_price_basis = True
        price_basis_note_vi = "Chi phí xin Giấy phép xây dựng nhà ở riêng lẻ rất thấp về lệ phí Nhà nước; chi phí chính là hồ sơ bản vẽ thiết kế & hoàn công."

        _add_cost_item(
            cost_items,
            name_vi="1. Lệ phí cấp Giấy phép xây dựng nhà ở riêng lẻ",
            formula_vi="Mức thu cố định theo Nghị quyết HĐND cấp tỉnh",
            amount_vnd=None,
            min_vnd=50_000,
            max_vnd=75_000,
            legal_basis="Thông tư 85/2019/TT-BTC",
            payer_vi="Chủ đầu tư / Chủ nhà",
            is_official_tax=True,
        )
        _add_cost_item(
            cost_items,
            name_vi="2. Chi phí lập Bản vẽ xin phép xây dựng & Bản vẽ hiện trạng hoàn công",
            formula_vi="Đơn vị tư vấn thiết kế có chứng chỉ năng lực (tùy số tầng & diện tích sàn)",
            amount_vnd=None,
            min_vnd=8_000_000,
            max_vnd=25_000_000,
            legal_basis="Nghị định 15/2021/NĐ-CP",
            payer_vi="Chủ đầu tư / Chủ nhà",
            is_official_tax=False,
        )
        _add_cost_item(
            cost_items,
            name_vi="3. Lệ phí trước bạ gắn tài sản nhà ở lên Sổ đỏ (Hoàn công)",
            formula_vi="MIỄN 0 ₫ đối với nhà ở riêng lẻ hộ gia đình tự xây để ở (Khoản 11 Điều 10 NĐ 10/2022)",
            amount_vnd=0,
            legal_basis="Khoản 11 Điều 10 Nghị định 10/2022/NĐ-CP",
            payer_vi="Miễn lệ phí trước bạ",
            is_official_tax=True,
            note_vi="Vẫn phải nộp thuế xây dựng cơ bản (GTGT + TNCN nhà thầu) nếu thuê tổ chức/cá nhân thi công không xuất hóa đơn VAT.",
        )

        missing_docs.extend([
            "Đơn đề nghị cấp Giấy phép xây dựng (Mẫu số 01 Phụ lục II NĐ 15/2021/NĐ-CP).",
            "02 bộ bản vẽ thiết kế xây dựng (mặt bằng định vị trên lô đất, mặt bằng các tầng, mặt đứng, mặt cắt, móng, sơ đồ điện nước).",
            "Bản cam kết bảo đảm an toàn đối với công trình liền kề (đối với nhà phố xây chen).",
        ])

        roadmap_steps = [
            {
                "step_no": 1,
                "title_vi": "Xin thông tin chỉ giới đường đỏ, mật độ xây dựng & chiều cao tầng tối đa",
                "agency_vi": "Phòng Quản lý Đô thị / Phòng Kinh tế Hạ tầng cấp huyện",
                "duration_days_vi": "3 – 5 ngày",
                "detail_vi": "Tránh vẽ vượt tầng, vượt mật độ xây dựng hoặc vi phạm khoảng lùi ban công.",
            },
            {
                "step_no": 2,
                "title_vi": "Lập hồ sơ bản vẽ xin phép & Nộp tại Bộ phận Một cửa cấp huyện",
                "agency_vi": "UBND cấp huyện / Thành phố thuộc tỉnh",
                "duration_days_vi": "≤ 15 ngày làm việc",
                "detail_vi": "Cơ quan cấp phép kiểm tra thực địa và cấp Giấy phép xây dựng nhà ở riêng lẻ.",
            },
            {
                "step_no": 3,
                "title_vi": "Thông báo khởi công, thi công đúng phép & Đo vẽ hoàn công cập nhật Sổ đỏ",
                "agency_vi": "UBND cấp xã (giám sát) & Chi nhánh VPĐKĐĐ (hoàn công)",
                "duration_days_vi": "Thông báo trước khởi công 03 ngày; hoàn công ≤ 15 ngày sau xây xong",
                "detail_vi": "Tuyệt đối thi công đúng diện tích, chiều cao, mật độ trong GPXD để hoàn công trơn tru và dễ bán/vay ngân hàng.",
            },
        ]

    # =========================================================================
    # C. FINAL READINESS SCORE, TOTAL COST AGGREGATION & EXECUTIVE VERDICT
    # =========================================================================
    final_score = max(0, min(100, score))
    if hard_block or final_score < 45:
        readiness_level = "RED"
        readiness_label_vi = f"Rủi ro cao / Bị chặn điều kiện ({proc_meta['short_vi']})"
    elif final_score < 78 or len(missing_docs) > 0 or any(r["severity"] in {"CRITICAL", "HIGH"} for r in risk_alerts):
        readiness_level = "AMBER"
        readiness_label_vi = f"Có thể thực hiện — Cần bổ sung hồ sơ & xử lý rủi ro ({proc_meta['short_vi']})"
    else:
        readiness_level = "GREEN"
        readiness_label_vi = f"Đạt chuẩn sàng lọc pháp lý sơ bộ ({proc_meta['short_vi']})"

    # Aggregate financial totals cleanly (only sum items that have known numeric values)
    known_min = sum(item["min_vnd"] for item in cost_items if item["min_vnd"] is not None)
    known_max = sum(item["max_vnd"] for item in cost_items if item["max_vnd"] is not None)
    has_missing_tax_items = any(item["min_vnd"] is None and item["amount_vnd"] is None for item in cost_items)

    total_min_vnd: int | None = known_min if not has_missing_tax_items else None
    total_max_vnd: int | None = known_max if not has_missing_tax_items else None
    total_estimated_vnd: int | None = (
        int(round((known_min + known_max) / 2)) if not has_missing_tax_items else None
    )

    if total_min_vnd is not None and total_max_vnd is not None:
        if total_min_vnd == total_max_vnd:
            total_summary_vi = _fmt_vnd(total_min_vnd)
        else:
            total_summary_vi = f"{_fmt_vnd(total_min_vnd)} – {_fmt_vnd(total_max_vnd)}"
    else:
        total_summary_vi = (
            f"Phí cố định ~{_fmt_vnd(known_min)}–{_fmt_vnd(known_max)} + Thuế/Tiền SDĐ (nhập Đơn giá Bảng giá UBND tỉnh để cộng đủ)"
            if known_max > 0
            else "Nhập Đơn giá Bảng giá đất UBND tỉnh hoặc Giá hợp đồng để tính tổng tiền chính xác"
        )

    # Sort risk alerts by severity: CRITICAL -> HIGH -> MEDIUM -> LOW
    sev_order = {"CRITICAL": 0, "HIGH": 1, "MEDIUM": 2, "LOW": 3}
    risk_alerts.sort(key=lambda r: sev_order.get(r["severity"], 9))

    critical_count = sum(1 for r in risk_alerts if r["severity"] == "CRITICAL")
    high_count = sum(1 for r in risk_alerts if r["severity"] == "HIGH")

    loc_prefix = f"Tại {location_label}: " if location_label else ""
    if readiness_level == "RED":
        executive_summary_vi = (
            f"{loc_prefix}Phát hiện {critical_count} cảnh báo ĐỎ chặn trực tiếp thủ tục {proc_meta['short_vi']}. "
            f"Tuyệt đối không xuống tiền/đặt cọc trước khi xử lý dứt điểm các vướng mắc pháp lý được cảnh báo bên dưới."
        )
    elif readiness_level == "AMBER":
        executive_summary_vi = (
            f"{loc_prefix}Hồ sơ {proc_meta['short_vi']} có khả năng triển khai nhưng cần lưu ý {critical_count + high_count} rủi ro quan trọng "
            f"và dự trù tổng ngân sách: {total_summary_vi}."
        )
    else:
        executive_summary_vi = (
            f"{loc_prefix}Đáp ứng tốt các điều kiện pháp lý cốt lõi cho thủ tục {proc_meta['short_vi']}. "
            f"Tổng nghĩa vụ tài chính & phí dự kiến: {total_summary_vi} · Thời gian luật định: {proc_meta['sla_vi']}."
        )

    # Deduplicate citations preserving order
    unique_citations: list[dict[str, str]] = []
    seen_art: set[str] = set()
    for c in citations:
        if c["article"] not in seen_art:
            seen_art.add(c["article"])
            unique_citations.append(c)

    # Deduplicate missing docs
    unique_missing_docs = list(dict.fromkeys(missing_docs))

    return {
        "procedure_type": procedure_type,
        "procedure_label_vi": proc_meta["label_vi"],
        "estimated_sla_vi": proc_meta["sla_vi"],
        "readiness_level": readiness_level,
        "readiness_label_vi": readiness_label_vi,
        "readiness_score": final_score,
        "executive_summary_vi": executive_summary_vi,
        "risk_summary": {
            "total_alerts": len(risk_alerts),
            "critical_count": critical_count,
            "high_count": high_count,
            "medium_count": sum(1 for r in risk_alerts if r["severity"] == "MEDIUM"),
        },
        "risk_alerts": risk_alerts,
        "cost_estimation": {
            "currency": "VND",
            "has_price_basis": has_price_basis,
            "price_basis_note_vi": price_basis_note_vi,
            "area_sqm": area_sqm,
            "state_residential_price_used": state_res_price,
            "state_agri_price_used": state_agri_price,
            "contract_price_used": contract_price,
            "total_min_vnd": total_min_vnd,
            "total_max_vnd": total_max_vnd,
            "total_estimated_vnd": total_estimated_vnd,
            "total_summary_vi": total_summary_vi,
            "items": cost_items,
            "province_reference_prices": province_reference_prices or [],
        },
        "roadmap_steps": roadmap_steps,
        "checks": checks,
        "missing_documents": unique_missing_docs,
        "statutory_citations": unique_citations,
        "disclaimer": (
            "Báo cáo sàng lọc pháp lý, dự toán thuế/tiền sử dụng đất và cảnh báo rủi ro căn cứ Luật Đất đai 31/2024/QH15, "
            "Nghị định 101/2024/NĐ-CP, Nghị định 103/2024/NĐ-CP và Nghị định 10/2022/NĐ-CP chỉ mang tính tham khảo dự trù ngân sách. "
            "Số tiền chính thức phải nộp do Chi cục Thuế ban hành Thông báo và quyết định cuối cùng thuộc UBND/Văn phòng Đăng ký đất đai sau khi thẩm định hồ sơ gốc."
        ),
    }
