/**
 * Canonical 34 Provinces / Municipalities of Vietnam (Nghị quyết 202/2025/QH15, effective 01/07/2025)
 * Mirror of `gis-engine/diachinh_gis/provinces_34.py` for zero-latency client dropdowns & live cursor VN-2000.
 */

import type { ProvinceRecord } from "@/models/domain.model";

export const PROVINCES_34: ProvinceRecord[] = [
  {
    province_code: "VN-HN",
    name_vi: "Thành phố Hà Nội",
    short_name: "Hà Nội",
    admin_type: "Thành phố trực thuộc TW",
    region: "Đồng bằng sông Hồng",
    capital_name: "Hà Nội",
    merged_from: ["TP. Hà Nội"],
    is_merged: false,
    central_meridian_deg: 105.0,
    zone_width_deg: 3,
    scale_factor: 0.9999,
    legacy_meridians: [{ label: "Hà Nội (105°00')", meridian_deg: 105.0 }],
    centroid_lat: 21.0285,
    centroid_lng: 105.8542,
    bbox: [105.28, 20.56, 106.03, 21.39],
    official_portal_url: "https://qhkhsdd.hanoi.gov.vn",
    national_portal_url: "https://quyhoach.xaydung.gov.vn",
    planning_sync_status: "PARTIAL_SYNCED",
    price_sync_status: "OFFICIAL_SYNCED",
    heat_sync_status: "PARTIAL_SYNCED",
  },
  {
    province_code: "VN-HCM",
    name_vi: "Thành phố Hồ Chí Minh",
    short_name: "TP. Hồ Chí Minh",
    admin_type: "Thành phố trực thuộc TW",
    region: "Đông Nam Bộ",
    capital_name: "TP. Hồ Chí Minh",
    merged_from: ["TP. Hồ Chí Minh", "Bình Dương", "Bà Rịa - Vũng Tàu"],
    is_merged: true,
    central_meridian_deg: 105.75,
    zone_width_deg: 3,
    scale_factor: 0.9999,
    legacy_meridians: [
      { label: "TP.HCM / Bình Dương (105°45')", meridian_deg: 105.75 },
      { label: "Bà Rịa - Vũng Tàu cũ (107°45')", meridian_deg: 107.75 },
    ],
    centroid_lat: 10.7769,
    centroid_lng: 106.7009,
    bbox: [106.35, 10.32, 107.6, 11.48],
    official_portal_url: "https://thongtinquyhoach.hochiminhcity.gov.vn",
    national_portal_url: "https://quyhoach.xaydung.gov.vn",
    planning_sync_status: "OFFICIAL_SYNCED",
    price_sync_status: "OFFICIAL_SYNCED",
    heat_sync_status: "PARTIAL_SYNCED",
  },
  {
    province_code: "VN-HP",
    name_vi: "Thành phố Hải Phòng",
    short_name: "Hải Phòng",
    admin_type: "Thành phố trực thuộc TW",
    region: "Đồng bằng sông Hồng",
    capital_name: "Hải Phòng",
    merged_from: ["TP. Hải Phòng", "Hải Dương"],
    is_merged: true,
    central_meridian_deg: 105.75,
    zone_width_deg: 3,
    scale_factor: 0.9999,
    legacy_meridians: [
      { label: "Hải Phòng (105°45')", meridian_deg: 105.75 },
      { label: "Hải Dương cũ (105°30')", meridian_deg: 105.5 },
    ],
    centroid_lat: 20.8449,
    centroid_lng: 106.6881,
    bbox: [106.13, 20.58, 107.09, 21.23],
    official_portal_url: "https://quyhoach.xaydung.gov.vn",
    national_portal_url: "https://quyhoach.xaydung.gov.vn",
    planning_sync_status: "UNSYNCED",
    price_sync_status: "UNSYNCED",
    heat_sync_status: "UNSYNCED",
  },
  {
    province_code: "VN-DN",
    name_vi: "Thành phố Đà Nẵng",
    short_name: "Đà Nẵng",
    admin_type: "Thành phố trực thuộc TW",
    region: "Duyên hải Nam Trung Bộ",
    capital_name: "Đà Nẵng",
    merged_from: ["TP. Đà Nẵng", "Quảng Nam"],
    is_merged: true,
    central_meridian_deg: 107.75,
    zone_width_deg: 3,
    scale_factor: 0.9999,
    legacy_meridians: [{ label: "Đà Nẵng / Quảng Nam (107°45')", meridian_deg: 107.75 }],
    centroid_lat: 16.0544,
    centroid_lng: 108.2022,
    bbox: [107.22, 14.95, 108.74, 16.22],
    official_portal_url: "https://thongtinquyhoachxaydung.danang.gov.vn",
    national_portal_url: "https://quyhoach.xaydung.gov.vn",
    planning_sync_status: "OFFICIAL_SYNCED",
    price_sync_status: "OFFICIAL_SYNCED",
    heat_sync_status: "PARTIAL_SYNCED",
  },
  {
    province_code: "VN-CT",
    name_vi: "Thành phố Cần Thơ",
    short_name: "Cần Thơ",
    admin_type: "Thành phố trực thuộc TW",
    region: "Đồng bằng sông Cửu Long",
    capital_name: "Cần Thơ",
    merged_from: ["TP. Cần Thơ", "Sóc Trăng", "Hậu Giang"],
    is_merged: true,
    central_meridian_deg: 105.0,
    zone_width_deg: 3,
    scale_factor: 0.9999,
    legacy_meridians: [
      { label: "Cần Thơ / Hậu Giang (105°00')", meridian_deg: 105.0 },
      { label: "Sóc Trăng cũ (105°30')", meridian_deg: 105.5 },
    ],
    centroid_lat: 10.0452,
    centroid_lng: 105.7469,
    bbox: [105.22, 9.24, 106.3, 10.33],
    official_portal_url: "https://quyhoach.xaydung.gov.vn",
    national_portal_url: "https://quyhoach.xaydung.gov.vn",
    planning_sync_status: "UNSYNCED",
    price_sync_status: "UNSYNCED",
    heat_sync_status: "UNSYNCED",
  },
  {
    province_code: "VN-HUE",
    name_vi: "Thành phố Huế",
    short_name: "Huế",
    admin_type: "Thành phố trực thuộc TW",
    region: "Bắc Trung Bộ",
    capital_name: "Huế",
    merged_from: ["Thành phố Huế"],
    is_merged: false,
    central_meridian_deg: 107.0,
    zone_width_deg: 3,
    scale_factor: 0.9999,
    legacy_meridians: [{ label: "Huế (107°00')", meridian_deg: 107.0 }],
    centroid_lat: 16.4637,
    centroid_lng: 107.5909,
    bbox: [107.02, 15.99, 108.2, 16.74],
    official_portal_url: "https://quyhoach.xaydung.gov.vn",
    national_portal_url: "https://quyhoach.xaydung.gov.vn",
    planning_sync_status: "UNSYNCED",
    price_sync_status: "UNSYNCED",
    heat_sync_status: "UNSYNCED",
  },
  // 28 Provinces
  ...[
    ["VN-CB", "Tỉnh Cao Bằng", "Cao Bằng", "Trung du và miền núi phía Bắc", "Cao Bằng", ["Cao Bằng"], false, 105.75, 22.6667, 106.25, [105.27, 22.35, 106.84, 23.12]],
    ["VN-DB", "Tỉnh Điện Biên", "Điện Biên", "Trung du và miền núi phía Bắc", "Điện Biên Phủ", ["Điện Biên"], false, 103.0, 21.386, 103.023, [102.14, 20.9, 103.6, 22.55]],
    ["VN-HT", "Tỉnh Hà Tĩnh", "Hà Tĩnh", "Bắc Trung Bộ", "Hà Tĩnh", ["Hà Tĩnh"], false, 105.5, 18.3428, 105.9057, [105.11, 17.9, 106.5, 18.76]],
    ["VN-LCH", "Tỉnh Lai Châu", "Lai Châu", "Trung du và miền núi phía Bắc", "Lai Châu", ["Lai Châu"], false, 103.0, 22.3864, 103.4703, [102.32, 21.68, 103.98, 22.82]],
    ["VN-LS", "Tỉnh Lạng Sơn", "Lạng Sơn", "Trung du và miền núi phía Bắc", "Lạng Sơn", ["Lạng Sơn"], false, 107.25, 21.8537, 106.7615, [106.1, 21.32, 107.37, 22.46]],
    ["VN-NA", "Tỉnh Nghệ An", "Nghệ An", "Bắc Trung Bộ", "Vinh", ["Nghệ An"], false, 104.75, 18.6796, 105.6813, [103.87, 18.55, 105.82, 19.99]],
    ["VN-QNI", "Tỉnh Quảng Ninh", "Quảng Ninh", "Đồng bằng sông Hồng", "Hạ Long", ["Quảng Ninh"], false, 107.75, 20.9599, 107.0425, [106.43, 20.72, 108.12, 21.66]],
    ["VN-SL", "Tỉnh Sơn La", "Sơn La", "Trung du và miền núi phía Bắc", "Sơn La", ["Sơn La"], false, 104.0, 21.3256, 103.9188, [103.18, 20.66, 105.03, 22.03]],
    ["VN-TH", "Tỉnh Thanh Hóa", "Thanh Hóa", "Bắc Trung Bộ", "Thanh Hóa", ["Thanh Hóa"], false, 105.0, 19.8067, 105.7852, [104.38, 19.3, 106.08, 20.67]],
    ["VN-AG", "Tỉnh An Giang", "An Giang", "Đồng bằng sông Cửu Long", "Rạch Giá", ["An Giang", "Kiên Giang"], true, 104.75, 10.3864, 105.4352, [103.84, 9.39, 105.58, 10.96]],
    ["VN-BN", "Tỉnh Bắc Ninh", "Bắc Ninh", "Đồng bằng sông Hồng", "Bắc Giang", ["Bắc Ninh", "Bắc Giang"], true, 107.0, 21.2731, 106.1946, [105.9, 20.97, 107.03, 21.63]],
    ["VN-CM", "Tỉnh Cà Mau", "Cà Mau", "Đồng bằng sông Cửu Long", "Cà Mau", ["Cà Mau", "Bạc Liêu"], true, 104.5, 9.1768, 105.1524, [104.7, 8.56, 105.85, 9.63]],
    ["VN-DL", "Tỉnh Đắk Lắk", "Đắk Lắk", "Tây Nguyên - Nam Trung Bộ", "Buôn Ma Thuột", ["Đắk Lắk", "Phú Yên"], true, 108.5, 12.6667, 108.05, [107.49, 12.16, 109.46, 13.7]],
    ["VN-DNA", "Tỉnh Đồng Nai", "Đồng Nai", "Đông Nam Bộ", "Biên Hòa", ["Đồng Nai", "Bình Phước"], true, 107.75, 10.9465, 106.8427, [106.42, 10.58, 107.58, 12.29]],
    ["VN-DT", "Tỉnh Đồng Tháp", "Đồng Tháp", "Đồng bằng sông Cửu Long", "Mỹ Tho", ["Đồng Tháp", "Tiền Giang"], true, 105.0, 10.455, 105.6331, [105.19, 10.14, 106.79, 10.97]],
    ["VN-GL", "Tỉnh Gia Lai", "Gia Lai", "Tây Nguyên - Nam Trung Bộ", "Quy Nhơn", ["Gia Lai", "Bình Định"], true, 108.5, 13.9833, 108.0, [107.45, 13.03, 109.32, 14.7]],
    ["VN-HY", "Tỉnh Hưng Yên", "Hưng Yên", "Đồng bằng sông Hồng", "Hưng Yên", ["Hưng Yên", "Thái Bình"], true, 105.5, 20.6464, 106.0511, [105.89, 20.3, 106.64, 21.02]],
    ["VN-KH", "Tỉnh Khánh Hòa", "Khánh Hòa", "Duyên hải Nam Trung Bộ", "Nha Trang", ["Khánh Hòa", "Ninh Thuận"], true, 108.25, 12.2388, 109.1967, [108.66, 11.3, 109.46, 12.87]],
    ["VN-LD", "Tỉnh Lâm Đồng", "Lâm Đồng", "Tây Nguyên - Nam Trung Bộ", "Đà Lạt", ["Lâm Đồng", "Đắk Nông", "Bình Thuận"], true, 107.75, 11.9404, 108.4583, [107.2, 10.55, 108.95, 12.8]],
    ["VN-LCA", "Tỉnh Lào Cai", "Lào Cai", "Trung du và miền núi phía Bắc", "Yên Bái", ["Lào Cai", "Yên Bái"], true, 104.75, 22.4856, 103.9707, [103.53, 21.33, 105.1, 22.85]],
    ["VN-NB", "Tỉnh Ninh Bình", "Ninh Bình", "Đồng bằng sông Hồng", "Hoa Lư", ["Ninh Bình", "Hà Nam", "Nam Định"], true, 105.0, 20.2506, 105.9745, [105.54, 19.95, 106.59, 20.69]],
    ["VN-PT", "Tỉnh Phú Thọ", "Phú Thọ", "Trung du và miền núi phía Bắc", "Việt Trì", ["Phú Thọ", "Vĩnh Phúc", "Hòa Bình"], true, 104.75, 21.3227, 105.4019, [104.8, 20.3, 105.84, 21.72]],
    ["VN-QNG", "Tỉnh Quảng Ngãi", "Quảng Ngãi", "Duyên hải Nam Trung Bộ", "Quảng Ngãi", ["Quảng Ngãi", "Kon Tum"], true, 108.0, 15.1214, 108.8044, [107.33, 13.92, 109.15, 15.42]],
    ["VN-QT", "Tỉnh Quảng Trị", "Quảng Trị", "Bắc Trung Bộ", "Đồng Hới", ["Quảng Trị", "Quảng Bình"], true, 106.0, 16.8163, 107.1003, [105.61, 16.3, 107.4, 18.08]],
    ["VN-TN", "Tỉnh Tây Ninh", "Tây Ninh", "Đông Nam Bộ", "Tân An", ["Tây Ninh", "Long An"], true, 105.75, 11.3352, 106.1099, [105.51, 10.4, 106.72, 11.77]],
    ["VN-TNG", "Tỉnh Thái Nguyên", "Thái Nguyên", "Trung du và miền núi phía Bắc", "Thái Nguyên", ["Thái Nguyên", "Bắc Kạn"], true, 106.5, 21.5672, 105.8252, [105.42, 21.32, 106.25, 22.74]],
    ["VN-TQ", "Tỉnh Tuyên Quang", "Tuyên Quang", "Trung du và miền núi phía Bắc", "Tuyên Quang", ["Tuyên Quang", "Hà Giang"], true, 106.0, 21.8236, 105.2142, [104.33, 21.5, 105.62, 23.38]],
    ["VN-VL", "Tỉnh Vĩnh Long", "Vĩnh Long", "Đồng bằng sông Cửu Long", "Vĩnh Long", ["Vĩnh Long", "Bến Tre", "Trà Vinh"], true, 105.5, 10.2537, 105.9722, [105.69, 9.53, 106.8, 10.34]],
  ].map(
    (row): ProvinceRecord => {
      const [
        province_code,
        name_vi,
        short_name,
        region,
        capital_name,
        merged_from,
        is_merged,
        central_meridian_deg,
        centroid_lat,
        centroid_lng,
        bbox,
      ] = row as [string, string, string, string, string, string[], boolean, number, number, number, [number, number, number, number]];

      const deg = Math.floor(central_meridian_deg);
      const min = Math.round((central_meridian_deg - deg) * 60);
      const formattedMeridian = `${deg}°${String(min).padStart(2, "0")}'`;
      const extraLegacy =
        province_code === "VN-LD"
          ? [{ label: "Đắk Nông / Bình Thuận cũ (108°30')", meridian_deg: 108.5 }]
          : province_code === "VN-DNA"
            ? [{ label: "Bình Phước cũ (106°15')", meridian_deg: 106.25 }]
            : province_code === "VN-BN"
              ? [{ label: "Bắc Ninh cũ (105°30')", meridian_deg: 105.5 }]
              : province_code === "VN-PT"
                ? [
                    { label: "Vĩnh Phúc cũ (105°00')", meridian_deg: 105.0 },
                    { label: "Hòa Bình cũ (106°00')", meridian_deg: 106.0 },
                  ]
                : [];

      return {
        province_code,
        name_vi,
        short_name,
        admin_type: "Tỉnh",
        region,
        capital_name,
        merged_from,
        is_merged,
        central_meridian_deg,
        zone_width_deg: 3,
        scale_factor: 0.9999,
        legacy_meridians: [{ label: `${short_name} chuẩn (${formattedMeridian})`, meridian_deg: central_meridian_deg }, ...extraLegacy],
        centroid_lat,
        centroid_lng,
        bbox,
        official_portal_url:
          province_code === "VN-LD"
            ? "https://quyhoach.lamdong.gov.vn"
            : province_code === "VN-DNA"
              ? "https://gis.dongnai.gov.vn"
              : province_code === "VN-KH"
                ? "https://gis.khanhhoa.gov.vn"
                : "https://quyhoach.xaydung.gov.vn",
        national_portal_url: "https://quyhoach.xaydung.gov.vn",
        planning_sync_status:
          province_code === "VN-DNA" || province_code === "VN-KH" ? "OFFICIAL_SYNCED" : "UNSYNCED",
        price_sync_status:
          province_code === "VN-LD" || province_code === "VN-DNA" || province_code === "VN-KH"
            ? "OFFICIAL_SYNCED"
            : "UNSYNCED",
        heat_sync_status: "UNSYNCED",
      };
    }
  ),
];

export function getProvinceByCode(code: string): ProvinceRecord {
  return PROVINCES_34.find((p) => p.province_code === code) ?? PROVINCES_34[0];
}

export function formatMeridianDMS(deg: number): string {
  const d = Math.floor(deg);
  const m = Math.round((deg - d) * 60);
  return `${d}°${String(m).padStart(2, "0")}'E`;
}
