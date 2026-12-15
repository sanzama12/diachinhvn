"""
RAG Legal Prescreening Engine grounded strictly in:
- Luật Đất đai số 31/2024/QH15 (có hiệu lực 01/08/2024)
- Nghị định số 101/2024/NĐ-CP ngày 29/07/2024 về điều tra cơ bản đất đai; đăng ký, cấp GCN QSDĐ
- Thông tư 08/2024/TT-BTNMT (phân loại đất)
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
    "ART_137": LegalClauseRef(
        "Điều 137",
        "Luật Đất đai 31/2024/QH15",
        "Cấp Giấy chứng nhận QSDĐ, quyền sở hữu tài sản gắn liền với đất đối với hộ gia đình, cá nhân đang sử dụng đất có giấy tờ về quyền sử dụng đất.",
    ),
    "ART_138": LegalClauseRef(
        "Điều 138",
        "Luật Đất đai 31/2024/QH15",
        "Cấp GCN đối với hộ gia đình, cá nhân đang sử dụng đất ổn định không có giấy tờ về quyền sử dụng đất, không vi phạm pháp luật đất đai và không thuộc trường hợp giao đất không đúng thẩm quyền (mốc trước 18/12/1980, 15/10/1993, 01/07/2014).",
    ),
    "ART_139": LegalClauseRef(
        "Điều 139",
        "Luật Đất đai 31/2024/QH15",
        "Giải quyết đối với hộ gia đình, cá nhân sử dụng đất có vi phạm pháp luật đất đai trước ngày 01/07/2014 — xem xét cấp GCN nếu phù hợp quy hoạch sử dụng đất và không thuộc hành lang bảo vệ công trình công cộng.",
    ),
    "ART_140": LegalClauseRef(
        "Điều 140",
        "Luật Đất đai 31/2024/QH15",
        "Cấp GCN đối với đất được giao không đúng thẩm quyền cho hộ gia đình, cá nhân trước ngày 01/07/2014 nếu sử dụng ổn định, không tranh chấp và phù hợp quy hoạch.",
    ),
    "ART_151": LegalClauseRef(
        "Điều 151",
        "Luật Đất đai 31/2024/QH15",
        "Các trường hợp KHÔNG được cấp GCN QSDĐ: đất nông nghiệp công ích, đất thuê/mượn của người sử dụng đất khác, đất đã có thông báo/quyết định thu hồi đất (trừ trường hợp quá 03 năm không thực hiện), đất nằm trong hành lang an toàn công trình/đất quốc phòng/an ninh.",
    ),
    "ND101_ART28": LegalClauseRef(
        "Điều 28 & Điều 31",
        "Nghị định 101/2024/NĐ-CP",
        "Hồ sơ đăng ký đất đai, cấp GCN lần đầu gồm Đơn đăng ký (Mẫu số 04/ĐK), giấy tờ chứng minh nguồn gốc/quá trình sử dụng ổn định, trích đo địa chính thửa đất và niêm yết công khai 15 ngày tại UBND cấp xã.",
    ),
}

PUBLIC_BLOCKED_CODES = {"DGT", "DTL", "CQP", "CAN", "RPH", "RDD", "DGD", "DYT", "DKV", "MNC"}


def evaluate_legal_prescreen(payload: dict[str, Any]) -> dict[str, Any]:
    """
    Deterministic, statute-grounded Readiness Score (GREEN / AMBER / RED)
    for First-Time Land Use Right Certificate (Sổ đỏ) eligibility.
    """
    zoning_code = str(payload.get("zoning_land_code", "UNSYNCED")).upper()
    overlap_public_pct = float(payload.get("public_zoning_overlap_pct", 0.0))
    has_dispute = bool(payload.get("has_dispute", False))
    has_acquisition_notice = bool(payload.get("has_acquisition_notice", False))
    document_status = str(payload.get("document_status", "NO_DOC_STABLE_BEFORE_2014"))
    stable_since_year = int(payload.get("stable_use_since_year", 2010))
    commune_confirmed_no_dispute = bool(payload.get("commune_confirmed_no_dispute", False))
    has_vn2000_survey_map = bool(payload.get("has_vn2000_survey_map", False))
    satellite_continuity_verified = bool(payload.get("satellite_continuity_verified", False))

    checks: list[dict[str, Any]] = []
    citations: list[dict[str, str]] = []
    missing_docs: list[str] = []
    score = 100
    hard_block = False

    # 1. Check hard statutory blockers (Điều 151 Luật Đất đai 2024)
    if has_dispute:
        hard_block = True
        score -= 55
        checks.append({
            "criterion": "Tình trạng tranh chấp đất đai",
            "status": "FAIL",
            "detail": "Thửa đất đang có tranh chấp chưa được giải quyết dứt điểm — không đủ điều kiện cấp GCN lần đầu.",
            "clause": "Điều 137, 138 Luật Đất đai 2024",
        })
    else:
        checks.append({
            "criterion": "Tình trạng tranh chấp đất đai",
            "status": "PASS",
            "detail": "Không ghi nhận tranh chấp tại thời điểm sàng lọc.",
            "clause": "Điều 137, 138 Luật Đất đai 2024",
        })

    if has_acquisition_notice:
        hard_block = True
        score -= 60
        checks.append({
            "criterion": "Thông báo / Quyết định thu hồi đất",
            "status": "FAIL",
            "detail": "Đã có quyết định/thông báo thu hồi đất đang hiệu lực — thuộc trường hợp không cấp GCN.",
            "clause": "Khoản 1 Điều 151 Luật Đất đai 2024",
        })
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_151"].__dict__)

    if zoning_code in PUBLIC_BLOCKED_CODES or overlap_public_pct >= 50.0:
        hard_block = True
        score -= 50
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất (TT 08/2024)",
            "status": "FAIL",
            "detail": (
                f"Vướng quy hoạch đất công/hành lang bảo vệ ({zoning_code}, chồng lấn {overlap_public_pct:.1f}%). "
                "Phần diện tích vướng quy hoạch công cộng không đủ điều kiện cấp GCN đất ở."
            ),
            "clause": "Điều 151 Luật Đất đai 2024",
        })
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_151"].__dict__)
    elif overlap_public_pct > 0.0:
        score -= 22
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất (TT 08/2024)",
            "status": "WARN",
            "detail": (
                f"Thửa đất bị chồng lấn một phần ({overlap_public_pct:.1f}%) vào quy hoạch công trình công cộng/lộ giới. "
                "Cần trích đo tách phần diện tích phù hợp quy hoạch."
            ),
            "clause": "Điều 138 & Điều 151 Luật Đất đai 2024",
        })
        missing_docs.append("Bản trích đo địa chính thể hiện rõ ranh giới phần diện tích không vướng lộ giới/quy hoạch công.")
    elif zoning_code == "UNSYNCED":
        score -= 15
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất",
            "status": "WARN",
            "detail": "Vị trí chưa đồng bộ lớp quy hoạch chính thức trên hệ thống — bắt buộc xác minh trực tiếp tại UBND/Phòng Tài nguyên trước khi nộp hồ sơ.",
            "clause": "Nghị định 101/2024/NĐ-CP",
        })
        missing_docs.append("Văn bản cung cấp thông tin quy hoạch chính thức từ Văn phòng Đăng ký đất đai / UBND địa phương.")
    else:
        checks.append({
            "criterion": "Đối chiếu Quy hoạch sử dụng đất (TT 08/2024)",
            "status": "PASS",
            "detail": f"Phù hợp định hướng quy hoạch ({zoning_code}), không ghi nhận chồng lấn đất công/quốc phòng.",
            "clause": "Thông tư 08/2024/TT-BTNMT",
        })

    # 2. Check origin of land use & statutory basis (Điều 137 / 138 / 139 / 140)
    if document_status == "HAS_LEGAL_DOCS_ART137":
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_137"].__dict__)
        checks.append({
            "criterion": "Giấy tờ nguồn gốc sử dụng đất",
            "status": "PASS",
            "detail": "Có giấy tờ hợp lệ thuộc danh mục Điều 137 Luật Đất đai 2024.",
            "clause": "Điều 137 Luật Đất đai 2024",
        })
    elif document_status == "NO_DOC_STABLE_BEFORE_2014":
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_138"].__dict__)
        if stable_since_year <= 2014:
            score -= 10
            checks.append({
                "criterion": "Sử dụng ổn định không giấy tờ (mốc trước 01/07/2014)",
                "status": "PASS" if commune_confirmed_no_dispute else "WARN",
                "detail": (
                    f"Sử dụng ổn định từ năm {stable_since_year} (trước 01/07/2014). "
                    + ("Đã có xác nhận UBND cấp xã." if commune_confirmed_no_dispute else "Cần UBND cấp xã xác nhận sử dụng ổn định, không tranh chấp và niêm yết 15 ngày.")
                ),
                "clause": "Khoản 1-3 Điều 138 Luật Đất đai 2024",
            })
            if not commune_confirmed_no_dispute:
                score -= 12
                missing_docs.append("Phiếu lấy ý kiến khu dân cư & Giấy xác nhận UBND cấp xã về quá trình sử dụng đất ổn định, không tranh chấp.")
        else:
            hard_block = True
            score -= 45
            checks.append({
                "criterion": "Mốc thời gian sử dụng đất không giấy tờ",
                "status": "FAIL",
                "detail": f"Bắt đầu sử dụng từ năm {stable_since_year} (sau mốc 01/07/2014) không có giấy tờ — không thuộc diện công nhận theo Điều 138.",
                "clause": "Điều 138 Luật Đất đai 2024",
            })
    elif document_status == "UNAUTHORIZED_ALLOCATION_ART140":
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_140"].__dict__)
        score -= 20
        checks.append({
            "criterion": "Đất giao không đúng thẩm quyền",
            "status": "WARN",
            "detail": "Thuộc diện xem xét theo Điều 140 Luật Đất đai 2024; cần chứng từ nộp tiền (nếu có) và xác nhận phù hợp quy hoạch.",
            "clause": "Điều 140 Luật Đất đai 2024",
        })
        missing_docs.append("Biên lai thu tiền/giấy tờ giao đất của cơ quan/tổ chức giao đất trước đây (nếu có).")
    elif document_status == "VIOLATION_BEFORE_2014_ART139":
        citations.append(LEGAL_KNOWLEDGE_BASE["ART_139"].__dict__)
        score -= 28
        checks.append({
            "criterion": "Đất có vi phạm pháp luật đất đai trước 01/07/2014",
            "status": "WARN",
            "detail": "Cần rà soát điều kiện xử lý theo Điều 139 Luật Đất đai 2024 (không thuộc hành lang bảo vệ công trình, rừng đặc dụng/phòng hộ).",
            "clause": "Điều 139 Luật Đất đai 2024",
        })

    # 3. Cadastral Survey & Satellite Time-Series Support (NĐ 101/2024/NĐ-CP)
    citations.append(LEGAL_KNOWLEDGE_BASE["ND101_ART28"].__dict__)
    if not has_vn2000_survey_map:
        score -= 10
        missing_docs.append("Mảnh trích đo bản đồ địa chính hệ tọa độ VN-2000 có ký giáp ranh các hộ liền kề.")
        checks.append({
            "criterion": "Hồ sơ trích đo địa chính VN-2000",
            "status": "WARN",
            "detail": "Chưa có mảnh trích đo địa chính hệ tọa độ VN-2000 — bắt buộc bổ sung theo Nghị định 101/2024/NĐ-CP.",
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
        "status": "PASS" if satellite_continuity_verified else "WARN",
        "detail": (
            "Người dùng đã đối chiếu hiện trạng sử dụng đất ổn định qua ảnh viễn thám lịch sử."
            if satellite_continuity_verified
            else "Khuyến nghị đối chiếu bổ sung chuỗi ảnh viễn thám lịch sử Sentinel-2 / ảnh hàng không để củng cố hồ sơ hiện trạng ổn định."
        ),
        "clause": "Hỗ trợ chứng minh hiện trạng Điều 138",
    })

    final_score = max(0, min(100, score))
    if hard_block or final_score < 45:
        readiness_level = "RED"
        readiness_label_vi = "Rủi ro cao / Vướng quy hoạch hoặc điều kiện pháp lý"
    elif final_score < 78 or len(missing_docs) > 0:
        readiness_level = "AMBER"
        readiness_label_vi = "Có khả năng cấp sổ — Cần bổ sung hồ sơ & xác minh"
    else:
        readiness_level = "GREEN"
        readiness_label_vi = "Đạt chuẩn sàng lọc sơ bộ cấp Giấy chứng nhận"

    # Deduplicate citations preserving order
    unique_citations: list[dict[str, str]] = []
    seen_art: set[str] = set()
    for c in citations:
        if c["article"] not in seen_art:
            seen_art.add(c["article"])
            unique_citations.append(c)

    return {
        "readiness_level": readiness_level,
        "readiness_label_vi": readiness_label_vi,
        "readiness_score": final_score,
        "checks": checks,
        "missing_documents": missing_docs,
        "statutory_citations": unique_citations,
        "disclaimer": (
            "Kết quả sàng lọc tự động căn cứ Luật Đất đai 2024 (31/2024/QH15) và Nghị định 101/2024/NĐ-CP chỉ mang tính chất tham khảo. "
            "Quyết định cấp Giấy chứng nhận thuộc thẩm quyền UBND cấp có thẩm quyền và Văn phòng Đăng ký đất đai sau khi thẩm định hồ sơ gốc."
        ),
    }
