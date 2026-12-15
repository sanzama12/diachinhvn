"""
Official Land Use Classification & RGB/HEX Symbology Dictionary
Strictly compliant with Thông tư 08/2024/TT-BTNMT (Phụ lục II & Phụ lục V).
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Any


@dataclass(frozen=True)
class LandUseCodeSpec:
    land_code: str
    name_vi: str
    land_group: str
    color_number: int
    rgb: tuple[int, int, int]
    hex_color: str
    is_buildable: bool
    is_convertible: bool
    is_public_acquisition: bool
    legal_explanation: str
    reference_clause: str = "Phụ lục II & V - Thông tư 08/2024/TT-BTNMT"

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["rgb"] = list(self.rgb)
        return data


LAND_USE_TT08: dict[str, LandUseCodeSpec] = {
    item.land_code: item
    for item in (
        LandUseCodeSpec(
            "ODT", "Đất ở tại đô thị", "Đất phi nông nghiệp", 46, (255, 160, 255), "#FFA0FF",
            True, False, False,
            "Được phép xây dựng nhà ở, công trình phục vụ đời sống đô thị theo giấy phép xây dựng, chỉ giới đường đỏ và mật độ xây dựng phân khu.",
        ),
        LandUseCodeSpec(
            "ONT", "Đất ở tại nông thôn", "Đất phi nông nghiệp", 45, (255, 208, 255), "#FFD0FF",
            True, False, False,
            "Được phép xây dựng nhà ở và công trình phục vụ đời sống nông thôn phù hợp quy hoạch chung xây dựng xã / điểm dân cư nông thôn.",
        ),
        LandUseCodeSpec(
            "LUC", "Đất chuyên trồng lúa", "Đất nông nghiệp", 5, (255, 252, 140), "#FFFC8C",
            False, True, False,
            "Đất nông nghiệp được bảo vệ nghiêm ngặt. Không được tự ý xây nhà; chuyển mục đích sang đất ở cần phù hợp quy hoạch sử dụng đất và quyết định cho phép của cơ quan có thẩm quyền theo Luật Đất đai 2024.",
        ),
        LandUseCodeSpec(
            "HNK", "Đất trồng cây hằng năm khác", "Đất nông nghiệp", 11, (255, 240, 180), "#FFF0B4",
            False, True, False,
            "Đất trồng cây hằng năm khác (chuẩn hóa từ mã BHK/NHK cũ). Có thể xem xét chuyển mục đích sang đất ở khi vị trí nằm trong vùng quy hoạch đất ở.",
        ),
        LandUseCodeSpec(
            "CLN", "Đất trồng cây lâu năm", "Đất nông nghiệp", 14, (255, 210, 160), "#FFD2A0",
            False, True, False,
            "Đất nông nghiệp trồng cây ăn quả, cây công nghiệp lâu năm. Không được xây dựng nhà ở kiên cố trước khi hoàn tất thủ tục chuyển mục đích sang ODT/ONT.",
        ),
        LandUseCodeSpec(
            "RSX", "Đất rừng sản xuất", "Đất nông nghiệp", 21, (180, 255, 180), "#B4FFB4",
            False, False, False,
            "Đất phục vụ sản xuất lâm nghiệp. Hạn chế chuyển sang đất ở, bắt buộc có chủ trương chuyển mục đích sử dụng rừng theo Luật Lâm nghiệp.",
        ),
        LandUseCodeSpec(
            "RPH", "Đất rừng phòng hộ", "Đất nông nghiệp", 24, (190, 255, 30), "#BEFF1E",
            False, False, True,
            "Đất rừng bảo vệ nguồn nước, phòng chống thiên tai. Nghiêm cấm xây dựng nhà ở và không cho phép chuyển mục đích sang đất ở.",
        ),
        LandUseCodeSpec(
            "RDD", "Đất rừng đặc dụng", "Đất nông nghiệp", 29, (110, 255, 100), "#6EFF64",
            False, False, True,
            "Đất vườn quốc gia, khu bảo tồn thiên nhiên. Thuộc diện bảo vệ tuyệt đối, không giao dịch dân sự hoặc cấp phép xây dựng nhà ở.",
        ),
        LandUseCodeSpec(
            "NTS", "Đất nuôi trồng thủy sản", "Đất nông nghiệp", 34, (170, 255, 255), "#AAFFFF",
            False, True, False,
            "Đất sử dụng chuyên mục đích nuôi trồng thủy sản. Chuyển mục đích sử dụng phải phù hợp kế hoạch sử dụng đất hằng năm.",
        ),
        LandUseCodeSpec(
            "TMD", "Đất thương mại, dịch vụ", "Đất phi nông nghiệp", 54, (255, 170, 160), "#FFAAA0",
            True, True, False,
            "Được phép xây dựng công trình thương mại, dịch vụ, khách sạn, văn phòng. Sử dụng có thời hạn (thường 50 năm), không hình thành đơn vị ở trừ khi được điều chỉnh quy hoạch.",
        ),
        LandUseCodeSpec(
            "SKC", "Đất cơ sở sản xuất phi nông nghiệp", "Đất phi nông nghiệp", 56, (250, 170, 160), "#FAAAA0",
            True, True, False,
            "Đất xây dựng cơ sở sản xuất công nghiệp, tiểu thủ công nghiệp, kho bãi ngoài KCN. Không được xây dựng nhà ở.",
        ),
        LandUseCodeSpec(
            "SKK", "Đất khu công nghiệp", "Đất phi nông nghiệp", 55, (250, 170, 160), "#FAAAA0",
            True, False, False,
            "Đất quy hoạch khu công nghiệp tập trung, sử dụng theo thời hạn dự án đầu tư hạ tầng KCN.",
        ),
        LandUseCodeSpec(
            "DGT", "Đất công trình giao thông", "Đất phi nông nghiệp (Công cộng)", 60, (255, 170, 50), "#FFAA32",
            False, False, True,
            "Đất thuộc quy hoạch mở đường, nút giao, hành lang lộ giới. Phần diện tích chồng lấn thuộc diện đất công/thu hồi khi triển khai dự án giao thông.",
        ),
        LandUseCodeSpec(
            "DTL", "Đất công trình thủy lợi", "Đất phi nông nghiệp (Công cộng)", 63, (170, 255, 255), "#AAFFFF",
            False, False, True,
            "Đất kênh mương, hồ thủy lợi, đê điều và hành lang bảo vệ công trình. Không được xây dựng dân dụng, thuộc diện thu hồi công cộng.",
        ),
        LandUseCodeSpec(
            "CQP", "Đất quốc phòng", "Đất phi nông nghiệp", 52, (255, 100, 80), "#FF6450",
            False, False, True,
            "Đất phục vụ mục đích quốc phòng do Bộ Quốc phòng quản lý. Tuyệt đối không cấp GCN dân sự hay chuyển nhượng.",
        ),
        LandUseCodeSpec(
            "CAN", "Đất an ninh", "Đất phi nông nghiệp", 53, (255, 80, 70), "#FF5046",
            False, False, True,
            "Đất phục vụ nhiệm vụ an ninh do Bộ Công an quản lý. Không xây dựng dân sự, không cấp sổ đỏ cho cá nhân.",
        ),
        LandUseCodeSpec(
            "DGD", "Đất xây dựng cơ sở giáo dục và đào tạo", "Đất phi nông nghiệp (Công cộng)", 66, (255, 159, 137), "#FF9F89",
            False, False, True,
            "Đất quy hoạch trường học, cơ sở giáo dục công lập/ngoài công lập. Phần chồng lấn có nguy cơ thuộc diện thu hồi giải phóng mặt bằng.",
        ),
        LandUseCodeSpec(
            "DYT", "Đất xây dựng cơ sở y tế", "Đất phi nông nghiệp (Công cộng)", 67, (255, 150, 128), "#FF9680",
            False, False, True,
            "Đất quy hoạch bệnh viện, trung tâm y tế, cơ sở chăm sóc sức khỏe công cộng.",
        ),
        LandUseCodeSpec(
            "DKV", "Đất khu vui chơi, giải trí công cộng", "Đất phi nông nghiệp (Công cộng)", 69, (208, 255, 160), "#D0FFA0",
            False, False, True,
            "Đất công viên, cây xanh công cộng, không gian sinh hoạt cộng đồng. Không được chuyển đổi sang đất ở.",
        ),
        LandUseCodeSpec(
            "MNC", "Đất có mặt nước chuyên dùng", "Đất phi nông nghiệp", 78, (160, 255, 255), "#A0FFFF",
            False, False, True,
            "Đất sông, kênh, rạch, hồ chuyên dùng. Không được san lấp hay xây dựng trái phép.",
        ),
        LandUseCodeSpec(
            "TSC", "Đất xây dựng trụ sở cơ quan", "Đất phi nông nghiệp (Công cộng)", 50, (255, 170, 160), "#FFAAA0",
            False, False, True,
            "Đất trụ sở cơ quan Nhà nước, tổ chức chính trị - xã hội. Thuộc quỹ đất công, không cấp sổ đỏ hay mua bán dân sự.",
        ),
        LandUseCodeSpec(
            "DSN", "Đất xây dựng công trình sự nghiệp", "Đất phi nông nghiệp (Công cộng)", 51, (255, 165, 155), "#FFA59B",
            False, False, True,
            "Đất xây dựng công trình sự nghiệp công lập (văn hóa, y tế, giáo dục, nghiên cứu). Thuộc diện đất công/thu hồi khi triển khai dự án.",
        ),
        LandUseCodeSpec(
            "DVH", "Đất xây dựng cơ sở văn hóa", "Đất phi nông nghiệp (Công cộng)", 64, (255, 160, 170), "#FFA0AA",
            False, False, True,
            "Đất nhà văn hóa, bảo tàng, thư viện, công trình văn hóa công cộng — không chuyển sang đất ở.",
        ),
        LandUseCodeSpec(
            "DTT", "Đất xây dựng cơ sở thể dục thể thao", "Đất phi nông nghiệp (Công cộng)", 68, (208, 255, 160), "#D0FFA0",
            False, False, True,
            "Đất sân vận động, trung tâm thể thao công cộng — thuộc diện công trình công cộng, hạn chế xây nhà dân.",
        ),
        LandUseCodeSpec(
            "DNL", "Đất công trình năng lượng, chiếu sáng", "Đất phi nông nghiệp (Hạ tầng)", 61, (255, 170, 50), "#FFAA32",
            False, False, True,
            "Đất trạm biến áp, hành lang lưới điện, công trình năng lượng — hành lang an toàn cấm xây nhà ở.",
        ),
        LandUseCodeSpec(
            "TON", "Đất tôn giáo", "Đất phi nông nghiệp", 73, (255, 170, 255), "#FFAAFF",
            False, False, False,
            "Đất chùa, nhà thờ, cơ sở tôn giáo hợp pháp — không chuyển nhượng làm nhà ở tư nhân.",
        ),
        LandUseCodeSpec(
            "NTD", "Đất nghĩa trang, nhà tang lễ, hỏa táng", "Đất phi nông nghiệp", 75, (210, 210, 210), "#D2D2D2",
            False, False, True,
            "Đất nghĩa trang tập trung, không được phép xây dựng nhà ở dân dụng.",
        ),
        LandUseCodeSpec(
            "SKN", "Đất cụm công nghiệp", "Đất phi nông nghiệp", 55, (250, 170, 160), "#FAAAA0",
            True, False, False,
            "Đất quy hoạch cụm công nghiệp tập trung cấp huyện/xã — chỉ phục vụ sản xuất, không tách thửa ở dân cư.",
        ),
        LandUseCodeSpec(
            "CSD", "Đất chưa sử dụng", "Đất chưa sử dụng", 85, (230, 230, 230), "#E6E6E6",
            False, False, False,
            "Đất chưa xác định mục đích sử dụng do UBND cấp xã quản lý.",
        ),
    )
}


_LEGACY_CODE_ALIASES: dict[str, str] = {
    "BHK": "HNK",
    "NHK": "HNK",
    "CHN": "HNK",
    "LUK": "LUC",
    "LUN": "LUC",
    "LUA": "LUC",
    "SKT": "SKC",
    "SKS": "SKC",
    "DKC": "DKV",
    "CX": "DKV",
    "CXT": "DKV",
    "DTS": "TSC",
    "CTS": "TSC",
    "TIN": "TON",
    "NKH": "CLN",
    "NNP": "CLN",
    "DDL": "TMD",
    "TMDV": "TMD",
    "DV": "TMD",
    "OTD": "ODT",
    "DATO": "ODT",
}


def get_land_use_info(land_code: str) -> LandUseCodeSpec | None:
    """Lookup Thông tư 08/2024 land-use metadata (auto-maps legacy/composite codes like BHK, LUK, ODT+DGT)."""
    raw = land_code.strip().upper()
    if not raw:
        return None
    if raw in LAND_USE_TT08:
        return LAND_USE_TT08[raw]
    if raw in _LEGACY_CODE_ALIASES:
        return LAND_USE_TT08.get(_LEGACY_CODE_ALIASES[raw])
    # Handle composite labels like "ODT+DGT", "ODT/CLN", "ONT - DGT"
    for sep in ("+", "/", "-", " ", ",", ";"):
        if sep in raw:
            parts = [p.strip() for p in raw.split(sep) if p.strip()]
            # Prioritize acquisition risk code if present in a composite planning code
            for p in parts:
                spec = get_land_use_info(p)
                if spec and spec.is_public_acquisition:
                    return spec
            for p in parts:
                spec = get_land_use_info(p)
                if spec:
                    return spec
    return None
