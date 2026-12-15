"""
Canonical 34 Provinces/Municipalities of Vietnam after Administrative Reorganization
(Nghị quyết 202/2025/QH15 ngày 12/06/2025, hiệu lực từ 01/07/2025)
with official VN-2000 Central Meridians (3° zone, k0=0.9999) & Legacy Pre-2025 Sub-Meridians.
"""

from __future__ import annotations

from dataclasses import dataclass, asdict
from typing import Any


@dataclass(frozen=True)
class LegacyMeridianOption:
    label: str
    meridian_deg: float


@dataclass(frozen=True)
class ProvinceRecord:
    province_code: str
    name_vi: str
    short_name: str
    admin_type: str
    region: str
    capital_name: str
    merged_from: tuple[str, ...]
    is_merged: bool
    central_meridian_deg: float
    zone_width_deg: int
    scale_factor: float
    legacy_meridians: tuple[LegacyMeridianOption, ...]
    centroid_lat: float
    centroid_lng: float
    bbox: tuple[float, float, float, float]  # (min_lng, min_lat, max_lng, max_lat)
    official_portal_url: str
    national_portal_url: str = "https://quyhoach.xaydung.gov.vn"
    planning_sync_status: str = "UNSYNCED"
    price_sync_status: str = "UNSYNCED"
    heat_sync_status: str = "UNSYNCED"

    def to_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        payload["merged_from"] = list(self.merged_from)
        payload["legacy_meridians"] = [
            {"label": m.label, "meridian_deg": m.meridian_deg}
            for m in self.legacy_meridians
        ]
        payload["bbox"] = list(self.bbox)
        return payload


PROVINCES_34: tuple[ProvinceRecord, ...] = (
    # --- 6 Thành phố trực thuộc Trung ương ---
    ProvinceRecord(
        province_code="VN-HN",
        name_vi="Thành phố Hà Nội",
        short_name="Hà Nội",
        admin_type="Thành phố trực thuộc TW",
        region="Đồng bằng sông Hồng",
        capital_name="Hà Nội",
        merged_from=("TP. Hà Nội",),
        is_merged=False,
        central_meridian_deg=105.00,
        zone_width_deg=3,
        scale_factor=0.9999,
        legacy_meridians=(LegacyMeridianOption("Hà Nội (105°00')", 105.00),),
        centroid_lat=21.0285,
        centroid_lng=105.8542,
        bbox=(105.28, 20.56, 106.03, 21.39),
        official_portal_url="https://qhkhsdd.hanoi.gov.vn",
        planning_sync_status="PARTIAL_SYNCED",
        price_sync_status="OFFICIAL_SYNCED",
        heat_sync_status="PARTIAL_SYNCED",
    ),
    ProvinceRecord(
        province_code="VN-HCM",
        name_vi="Thành phố Hồ Chí Minh",
        short_name="TP. Hồ Chí Minh",
        admin_type="Thành phố trực thuộc TW",
        region="Đông Nam Bộ",
        capital_name="TP. Hồ Chí Minh",
        merged_from=("TP. Hồ Chí Minh", "Bình Dương", "Bà Rịa - Vũng Tàu"),
        is_merged=True,
        central_meridian_deg=105.75,
        zone_width_deg=3,
        scale_factor=0.9999,
        legacy_meridians=(
            LegacyMeridianOption("TP.HCM / Bình Dương (105°45')", 105.75),
            LegacyMeridianOption("Bà Rịa - Vũng Tàu cũ (107°45')", 107.75),
        ),
        centroid_lat=10.7769,
        centroid_lng=106.7009,
        bbox=(106.35, 10.32, 107.60, 11.48),
        official_portal_url="https://thongtinquyhoach.hochiminhcity.gov.vn",
        planning_sync_status="PARTIAL_SYNCED",
        price_sync_status="OFFICIAL_SYNCED",
        heat_sync_status="PARTIAL_SYNCED",
    ),
    ProvinceRecord(
        province_code="VN-HP",
        name_vi="Thành phố Hải Phòng",
        short_name="Hải Phòng",
        admin_type="Thành phố trực thuộc TW",
        region="Đồng bằng sông Hồng",
        capital_name="Hải Phòng",
        merged_from=("TP. Hải Phòng", "Hải Dương"),
        is_merged=True,
        central_meridian_deg=105.75,
        zone_width_deg=3,
        scale_factor=0.9999,
        legacy_meridians=(
            LegacyMeridianOption("Hải Phòng (105°45')", 105.75),
            LegacyMeridianOption("Hải Dương cũ (105°30')", 105.50),
        ),
        centroid_lat=20.8449,
        centroid_lng=106.6881,
        bbox=(106.13, 20.58, 107.09, 21.23),
        official_portal_url="https://quyhoach.xaydung.gov.vn",
    ),
    ProvinceRecord(
        province_code="VN-DN",
        name_vi="Thành phố Đà Nẵng",
        short_name="Đà Nẵng",
        admin_type="Thành phố trực thuộc TW",
        region="Duyên hải Nam Trung Bộ",
        capital_name="Đà Nẵng",
        merged_from=("TP. Đà Nẵng", "Quảng Nam"),
        is_merged=True,
        central_meridian_deg=107.75,
        zone_width_deg=3,
        scale_factor=0.9999,
        legacy_meridians=(LegacyMeridianOption("Đà Nẵng / Quảng Nam (107°45')", 107.75),),
        centroid_lat=16.0544,
        centroid_lng=108.2022,
        bbox=(107.22, 14.95, 108.74, 16.22),
        official_portal_url="https://gis.danang.gov.vn",
        planning_sync_status="PARTIAL_SYNCED",
        price_sync_status="OFFICIAL_SYNCED",
        heat_sync_status="PARTIAL_SYNCED",
    ),
    ProvinceRecord(
        province_code="VN-CT",
        name_vi="Thành phố Cần Thơ",
        short_name="Cần Thơ",
        admin_type="Thành phố trực thuộc TW",
        region="Đồng bằng sông Cửu Long",
        capital_name="Cần Thơ",
        merged_from=("TP. Cần Thơ", "Sóc Trăng", "Hậu Giang"),
        is_merged=True,
        central_meridian_deg=105.00,
        zone_width_deg=3,
        scale_factor=0.9999,
        legacy_meridians=(
            LegacyMeridianOption("Cần Thơ / Hậu Giang (105°00')", 105.00),
            LegacyMeridianOption("Sóc Trăng cũ (105°30')", 105.50),
        ),
        centroid_lat=10.0452,
        centroid_lng=105.7469,
        bbox=(105.22, 9.24, 106.30, 10.33),
        official_portal_url="https://quyhoach.xaydung.gov.vn",
    ),
    ProvinceRecord(
        province_code="VN-HUE",
        name_vi="Thành phố Huế",
        short_name="Huế",
        admin_type="Thành phố trực thuộc TW",
        region="Bắc Trung Bộ",
        capital_name="Huế",
        merged_from=("Thành phố Huế",),
        is_merged=False,
        central_meridian_deg=107.00,
        zone_width_deg=3,
        scale_factor=0.9999,
        legacy_meridians=(LegacyMeridianOption("Huế (107°00')", 107.00),),
        centroid_lat=16.4637,
        centroid_lng=107.5909,
        bbox=(107.02, 15.99, 108.20, 16.74),
        official_portal_url="https://quyhoach.xaydung.gov.vn",
    ),
    # --- 28 Tỉnh ---
    ProvinceRecord("VN-CB", "Tỉnh Cao Bằng", "Cao Bằng", "Tỉnh", "Trung du và miền núi phía Bắc", "Cao Bằng",
                   ("Cao Bằng",), False, 105.75, 3, 0.9999, (LegacyMeridianOption("Cao Bằng (105°45')", 105.75),),
                   22.6667, 106.2500, (105.27, 22.35, 106.84, 23.12), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-DB", "Tỉnh Điện Biên", "Điện Biên", "Tỉnh", "Trung du và miền núi phía Bắc", "Điện Biên Phủ",
                   ("Điện Biên",), False, 103.00, 3, 0.9999, (LegacyMeridianOption("Điện Biên (103°00')", 103.00),),
                   21.3860, 103.0230, (102.14, 20.90, 103.60, 22.55), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-HT", "Tỉnh Hà Tĩnh", "Hà Tĩnh", "Tỉnh", "Bắc Trung Bộ", "Hà Tĩnh",
                   ("Hà Tĩnh",), False, 105.50, 3, 0.9999, (LegacyMeridianOption("Hà Tĩnh (105°30')", 105.50),),
                   18.3428, 105.9057, (105.11, 17.90, 106.50, 18.76), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-LCH", "Tỉnh Lai Châu", "Lai Châu", "Tỉnh", "Trung du và miền núi phía Bắc", "Lai Châu",
                   ("Lai Châu",), False, 103.00, 3, 0.9999, (LegacyMeridianOption("Lai Châu (103°00')", 103.00),),
                   22.3864, 103.4703, (102.32, 21.68, 103.98, 22.82), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-LS", "Tỉnh Lạng Sơn", "Lạng Sơn", "Tỉnh", "Trung du và miền núi phía Bắc", "Lạng Sơn",
                   ("Lạng Sơn",), False, 107.25, 3, 0.9999, (LegacyMeridianOption("Lạng Sơn (107°15')", 107.25),),
                   21.8537, 106.7615, (106.10, 21.32, 107.37, 22.46), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-NA", "Tỉnh Nghệ An", "Nghệ An", "Tỉnh", "Bắc Trung Bộ", "Vinh",
                   ("Nghệ An",), False, 104.75, 3, 0.9999, (LegacyMeridianOption("Nghệ An (104°45')", 104.75),),
                   18.6796, 105.6813, (103.87, 18.55, 105.82, 19.99), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-QNI", "Tỉnh Quảng Ninh", "Quảng Ninh", "Tỉnh", "Đồng bằng sông Hồng", "Hạ Long",
                   ("Quảng Ninh",), False, 107.75, 3, 0.9999, (LegacyMeridianOption("Quảng Ninh (107°45')", 107.75),),
                   20.9599, 107.0425, (106.43, 20.72, 108.12, 21.66), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-SL", "Tỉnh Sơn La", "Sơn La", "Tỉnh", "Trung du và miền núi phía Bắc", "Sơn La",
                   ("Sơn La",), False, 104.00, 3, 0.9999, (LegacyMeridianOption("Sơn La (104°00')", 104.00),),
                   21.3256, 103.9188, (103.18, 20.66, 105.03, 22.03), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-TH", "Tỉnh Thanh Hóa", "Thanh Hóa", "Tỉnh", "Bắc Trung Bộ", "Thanh Hóa",
                   ("Thanh Hóa",), False, 105.00, 3, 0.9999, (LegacyMeridianOption("Thanh Hóa (105°00')", 105.00),),
                   19.8067, 105.7852, (104.38, 19.30, 106.08, 20.67), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-AG", "Tỉnh An Giang", "An Giang", "Tỉnh", "Đồng bằng sông Cửu Long", "Rạch Giá",
                   ("An Giang", "Kiên Giang"), True, 104.75, 3, 0.9999,
                   (LegacyMeridianOption("An Giang (104°45')", 104.75), LegacyMeridianOption("Kiên Giang cũ (104°30')", 104.50)),
                   10.3864, 105.4352, (103.84, 9.39, 105.58, 10.96), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-BN", "Tỉnh Bắc Ninh", "Bắc Ninh", "Tỉnh", "Đồng bằng sông Hồng", "Bắc Giang",
                   ("Bắc Ninh", "Bắc Giang"), True, 107.00, 3, 0.9999,
                   (LegacyMeridianOption("Bắc Ninh mới / Bắc Giang (107°00')", 107.00), LegacyMeridianOption("Bắc Ninh cũ (105°30')", 105.50)),
                   21.2731, 106.1946, (105.90, 20.97, 107.03, 21.63), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-CM", "Tỉnh Cà Mau", "Cà Mau", "Tỉnh", "Đồng bằng sông Cửu Long", "Cà Mau",
                   ("Cà Mau", "Bạc Liêu"), True, 104.50, 3, 0.9999,
                   (LegacyMeridianOption("Cà Mau (104°30')", 104.50), LegacyMeridianOption("Bạc Liêu cũ (105°00')", 105.00)),
                   9.1768, 105.1524, (104.70, 8.56, 105.85, 9.63), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-DL", "Tỉnh Đắk Lắk", "Đắk Lắk", "Tỉnh", "Tây Nguyên - Nam Trung Bộ", "Buôn Ma Thuột",
                   ("Đắk Lắk", "Phú Yên"), True, 108.50, 3, 0.9999,
                   (LegacyMeridianOption("Đắk Lắk / Phú Yên (108°30')", 108.50),),
                   12.6667, 108.0500, (107.49, 12.16, 109.46, 13.70), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-DNA", "Tỉnh Đồng Nai", "Đồng Nai", "Tỉnh", "Đông Nam Bộ", "Biên Hòa",
                   ("Đồng Nai", "Bình Phước"), True, 107.75, 3, 0.9999,
                   (LegacyMeridianOption("Đồng Nai (107°45')", 107.75), LegacyMeridianOption("Bình Phước cũ (106°15')", 106.25)),
                   10.9465, 106.8427, (106.42, 10.58, 107.58, 12.29), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-DT", "Tỉnh Đồng Tháp", "Đồng Tháp", "Tỉnh", "Đồng bằng sông Cửu Long", "Mỹ Tho",
                   ("Đồng Tháp", "Tiền Giang"), True, 105.00, 3, 0.9999,
                   (LegacyMeridianOption("Đồng Tháp (105°00')", 105.00), LegacyMeridianOption("Tiền Giang cũ (105°45')", 105.75)),
                   10.4550, 105.6331, (105.19, 10.14, 106.79, 10.97), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-GL", "Tỉnh Gia Lai", "Gia Lai", "Tỉnh", "Tây Nguyên - Nam Trung Bộ", "Quy Nhơn",
                   ("Gia Lai", "Bình Định"), True, 108.50, 3, 0.9999,
                   (LegacyMeridianOption("Gia Lai (108°30')", 108.50), LegacyMeridianOption("Bình Định cũ (108°15')", 108.25)),
                   13.9833, 108.0000, (107.45, 13.03, 109.32, 14.70), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-HY", "Tỉnh Hưng Yên", "Hưng Yên", "Tỉnh", "Đồng bằng sông Hồng", "Hưng Yên",
                   ("Hưng Yên", "Thái Bình"), True, 105.50, 3, 0.9999,
                   (LegacyMeridianOption("Hưng Yên / Thái Bình (105°30')", 105.50),),
                   20.6464, 106.0511, (105.89, 20.30, 106.64, 21.02), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-KH", "Tỉnh Khánh Hòa", "Khánh Hòa", "Tỉnh", "Duyên hải Nam Trung Bộ", "Nha Trang",
                   ("Khánh Hòa", "Ninh Thuận"), True, 108.25, 3, 0.9999,
                   (LegacyMeridianOption("Khánh Hòa / Ninh Thuận (108°15')", 108.25),),
                   12.2388, 109.1967, (108.66, 11.30, 109.46, 12.87), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-LD", "Tỉnh Lâm Đồng", "Lâm Đồng", "Tỉnh", "Tây Nguyên - Nam Trung Bộ", "Đà Lạt",
                   ("Lâm Đồng", "Đắk Nông", "Bình Thuận"), True, 107.75, 3, 0.9999,
                   (LegacyMeridianOption("Lâm Đồng (107°45')", 107.75), LegacyMeridianOption("Đắk Nông / Bình Thuận cũ (108°30')", 108.50)),
                   11.9404, 108.4583, (107.20, 10.55, 108.95, 12.80), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-LCA", "Tỉnh Lào Cai", "Lào Cai", "Tỉnh", "Trung du và miền núi phía Bắc", "Yên Bái",
                   ("Lào Cai", "Yên Bái"), True, 104.75, 3, 0.9999,
                   (LegacyMeridianOption("Lào Cai / Yên Bái (104°45')", 104.75),),
                   22.4856, 103.9707, (103.53, 21.33, 105.10, 22.85), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-NB", "Tỉnh Ninh Bình", "Ninh Bình", "Tỉnh", "Đồng bằng sông Hồng", "Hoa Lư",
                   ("Ninh Bình", "Hà Nam", "Nam Định"), True, 105.00, 3, 0.9999,
                   (LegacyMeridianOption("Ninh Bình / Hà Nam (105°00')", 105.00), LegacyMeridianOption("Nam Định cũ (105°30')", 105.50)),
                   20.2506, 105.9745, (105.54, 19.95, 106.59, 20.69), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-PT", "Tỉnh Phú Thọ", "Phú Thọ", "Tỉnh", "Trung du và miền núi phía Bắc", "Việt Trì",
                   ("Phú Thọ", "Vĩnh Phúc", "Hòa Bình"), True, 104.75, 3, 0.9999,
                   (
                       LegacyMeridianOption("Phú Thọ (104°45')", 104.75),
                       LegacyMeridianOption("Vĩnh Phúc cũ (105°00')", 105.00),
                       LegacyMeridianOption("Hòa Bình cũ (106°00')", 106.00),
                   ),
                   21.3227, 105.4019, (104.80, 20.30, 105.84, 21.72), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-QNG", "Tỉnh Quảng Ngãi", "Quảng Ngãi", "Tỉnh", "Duyên hải Nam Trung Bộ", "Quảng Ngãi",
                   ("Quảng Ngãi", "Kon Tum"), True, 108.00, 3, 0.9999,
                   (LegacyMeridianOption("Quảng Ngãi (108°00')", 108.00), LegacyMeridianOption("Kon Tum cũ (107°30')", 107.50)),
                   15.1214, 108.8044, (107.33, 13.92, 109.15, 15.42), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-QT", "Tỉnh Quảng Trị", "Quảng Trị", "Tỉnh", "Bắc Trung Bộ", "Đồng Hới",
                   ("Quảng Trị", "Quảng Bình"), True, 106.00, 3, 0.9999,
                   (LegacyMeridianOption("Quảng Trị mới / Quảng Bình (106°00')", 106.00), LegacyMeridianOption("Quảng Trị cũ (106°15')", 106.25)),
                   16.8163, 107.1003, (105.61, 16.30, 107.40, 18.08), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-TN", "Tỉnh Tây Ninh", "Tây Ninh", "Tỉnh", "Đông Nam Bộ", "Tân An",
                   ("Tây Ninh", "Long An"), True, 105.75, 3, 0.9999,
                   (LegacyMeridianOption("Tây Ninh mới / Long An (105°45')", 105.75), LegacyMeridianOption("Tây Ninh cũ (105°30')", 105.50)),
                   11.3352, 106.1099, (105.51, 10.40, 106.72, 11.77), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-TNG", "Tỉnh Thái Nguyên", "Thái Nguyên", "Tỉnh", "Trung du và miền núi phía Bắc", "Thái Nguyên",
                   ("Thái Nguyên", "Bắc Kạn"), True, 106.50, 3, 0.9999,
                   (LegacyMeridianOption("Thái Nguyên / Bắc Kạn (106°30')", 106.50),),
                   21.5672, 105.8252, (105.42, 21.32, 106.25, 22.74), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-TQ", "Tỉnh Tuyên Quang", "Tuyên Quang", "Tỉnh", "Trung du và miền núi phía Bắc", "Tuyên Quang",
                   ("Tuyên Quang", "Hà Giang"), True, 106.00, 3, 0.9999,
                   (LegacyMeridianOption("Tuyên Quang (106°00')", 106.00), LegacyMeridianOption("Hà Giang cũ (105°30')", 105.50)),
                   21.8236, 105.2142, (104.33, 21.50, 105.62, 23.38), "https://quyhoach.xaydung.gov.vn"),
    ProvinceRecord("VN-VL", "Tỉnh Vĩnh Long", "Vĩnh Long", "Tỉnh", "Đồng bằng sông Cửu Long", "Vĩnh Long",
                   ("Vĩnh Long", "Bến Tre", "Trà Vinh"), True, 105.50, 3, 0.9999,
                   (LegacyMeridianOption("Vĩnh Long / Trà Vinh (105°30')", 105.50), LegacyMeridianOption("Bến Tre cũ (105°45')", 105.75)),
                   10.2537, 105.9722, (105.69, 9.53, 106.80, 10.34), "https://quyhoach.xaydung.gov.vn"),
)

assert len(PROVINCES_34) == 34, f"Expected exactly 34 provinces, found {len(PROVINCES_34)}"

PROVINCE_BY_CODE: dict[str, ProvinceRecord] = {p.province_code: p for p in PROVINCES_34}


def get_province_by_code(province_code: str) -> ProvinceRecord:
    """Resolve a province record by its canonical code (e.g. 'VN-HN', 'VN-HCM')."""
    normalized = province_code.strip().upper()
    if normalized not in PROVINCE_BY_CODE:
        raise KeyError(f"Không tìm thấy mã tỉnh/thành hợp lệ: {province_code}")
    return PROVINCE_BY_CODE[normalized]


def detect_province_for_point(lat: float, lng: float) -> ProvinceRecord:
    """Return the nearest / enclosing province among the 34 provinces for a WGS-84 coordinate."""
    candidates: list[ProvinceRecord] = [
        p for p in PROVINCES_34
        if p.bbox[0] <= lng <= p.bbox[2] and p.bbox[1] <= lat <= p.bbox[3]
    ]
    pool = candidates if candidates else list(PROVINCES_34)
    return min(
        pool,
        key=lambda p: (p.centroid_lat - lat) ** 2 + (p.centroid_lng - lng) ** 2,
    )
