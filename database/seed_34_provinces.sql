-- ============================================================================
-- DiaChinhVN Pro - Seed Data Chuẩn Quốc Gia (Zero-Hallucination Compliant)
-- 1. Toàn bộ 34 Tỉnh/Thành phố theo Nghị quyết 202/2025/QH15 (hiệu lực 01/07/2025)
-- 2. Danh mục loại đất & mã màu RGB chuẩn Thông tư 08/2024/TT-BTNMT (Phụ lục II & V)
-- 3. Nguồn dữ liệu công khai chính thống & bản ghi Bảng giá đất đã kiểm chứng pháp lý
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. THÔNG TƯ 08/2024/TT-BTNMT - BẢNG MÃ LOẠI ĐẤT & MÃ MÀU RGB CHÍNH XÁC
-- ----------------------------------------------------------------------------
INSERT INTO land_use_codes_tt08 (
    land_code, name_vi, land_group, color_number, rgb_r, rgb_g, rgb_b, hex_color,
    is_buildable, is_convertible, is_public_acquisition, legal_explanation
) VALUES
('ODT', 'Đất ở tại đô thị', 'Đất phi nông nghiệp', 46, 255, 160, 255, '#FFA0FF', TRUE, FALSE, FALSE,
 'Được phép xây dựng nhà ở, công trình phục vụ đời sống đô thị theo giấy phép xây dựng và chỉ giới đường đỏ, mật độ xây dựng quy hoạch phân khu.'),
('ONT', 'Đất ở tại nông thôn', 'Đất phi nông nghiệp', 45, 255, 208, 255, '#FFD0FF', TRUE, FALSE, FALSE,
 'Được phép xây dựng nhà ở, công trình phục vụ đời sống khu vực nông thôn phù hợp quy hoạch chung xã/điểm dân cư nông thôn.'),
('LUC', 'Đất chuyên trồng lúa', 'Đất nông nghiệp', 5, 255, 252, 140, '#FFFC8C', FALSE, TRUE, FALSE,
 'Đất nông nghiệp được bảo vệ nghiêm ngặt. Không được xây dựng nhà ở trái phép; chuyển mục đích sang đất ở cần phù hợp quy hoạch sử dụng đất cấp xã/huyện và được UBND có thẩm quyền cho phép theo Luật Đất đai 2024.'),
('HNK', 'Đất trồng cây hằng năm khác', 'Đất nông nghiệp', 11, 255, 240, 180, '#FFF0B4', FALSE, TRUE, FALSE,
 'Đất trồng cây hằng năm khác (mã chuẩn hóa theo TT 08/2024 thay BHK/NHK). Chỉ được xem xét chuyển mục đích sang đất ở nếu phù hợp quy hoạch sử dụng đất đã phê duyệt.'),
('CLN', 'Đất trồng cây lâu năm', 'Đất nông nghiệp', 14, 255, 210, 160, '#FFD2A0', FALSE, TRUE, FALSE,
 'Đất nông nghiệp trồng cây công nghiệp, cây ăn quả lâu năm. Không được tự ý xây nhà ở; có thể xin chuyển mục đích sang ODT/ONT nếu vị trí thuộc quy hoạch đất ở và kế hoạch sử dụng đất hằng năm.'),
('RSX', 'Đất rừng sản xuất', 'Đất nông nghiệp', 21, 180, 255, 180, '#B4FFB4', FALSE, FALSE, FALSE,
 'Đất phục vụ sản xuất lâm nghiệp. Hạn chế nghiêm ngặt việc chuyển đổi mục đích sử dụng sang phi nông nghiệp, cần chủ trương chuyển mục đích sử dụng rừng theo Luật Lâm nghiệp.'),
('RPH', 'Đất rừng phòng hộ', 'Đất nông nghiệp', 24, 190, 255, 30, '#BEFF1E', FALSE, FALSE, TRUE,
 'Đất rừng bảo vệ nguồn nước, chống xói mòn, phòng hộ đầu nguồn/ven biển. Nghiêm cấm xây dựng công trình dân dụng và không được chuyển sang đất ở.'),
('RDD', 'Đất rừng đặc dụng', 'Đất nông nghiệp', 29, 110, 255, 100, '#6EFF64', FALSE, FALSE, TRUE,
 'Đất vườn quốc gia, khu bảo tồn thiên nhiên. Tuyệt đối bảo vệ nghiêm ngặt theo pháp luật lâm nghiệp và đất đai.'),
('NTS', 'Đất nuôi trồng thủy sản', 'Đất nông nghiệp', 34, 170, 255, 255, '#AAFFFF', FALSE, TRUE, FALSE,
 'Đất sử dụng chuyên vào mục đích nuôi trồng thủy sản. Chuyển đổi mục đích sử dụng đất phải căn cứ quy hoạch và kế hoạch sử dụng đất hằng năm.'),
('TMD', 'Đất thương mại, dịch vụ', 'Đất phi nông nghiệp', 54, 255, 170, 160, '#FFAAA0', TRUE, TRUE, FALSE,
 'Được phép xây dựng cơ sở kinh doanh thương mại, dịch vụ, khách sạn, văn phòng, siêu thị; có thời hạn sử dụng đất theo dự án (không hình thành đơn vị ở trừ khi được điều chỉnh quy hoạch).'),
('SKC', 'Đất cơ sở sản xuất phi nông nghiệp', 'Đất phi nông nghiệp', 56, 250, 170, 160, '#FAAAA0', TRUE, TRUE, FALSE,
 'Đất xây dựng nhà xưởng, kho tàng, cơ sở sản xuất phi nông nghiệp ngoài KCN. Không được sử dụng làm nhà ở.'),
('SKK', 'Đất khu công nghiệp', 'Đất phi nông nghiệp', 55, 250, 170, 160, '#FAAAA0', TRUE, FALSE, FALSE,
 'Đất quy hoạch phát triển khu công nghiệp tập trung theo quyết định Thủ tướng/UBND tỉnh. Dành cho doanh nghiệp thuê đất sản xuất.'),
('DGT', 'Đất công trình giao thông', 'Đất phi nông nghiệp (Công cộng)', 60, 255, 170, 50, '#FFAA32', FALSE, FALSE, TRUE,
 'Đất thuộc quy hoạch mở đường, nút giao, hành lang an toàn giao thông. Phần diện tích chồng lấn thuộc diện thu hồi hoặc hạn chế cấp phép xây dựng mới (chỉ cấp phép có thời hạn nếu đủ điều kiện).'),
('DTL', 'Đất công trình thủy lợi', 'Đất phi nông nghiệp (Công cộng)', 63, 170, 255, 255, '#AAFFFF', FALSE, FALSE, TRUE,
 'Đất kênh mương, hồ chứa, đê điều và hành lang bảo vệ công trình thủy lợi. Không được xây dựng nhà ở, thuộc diện đất công/thu hồi khi thực hiện dự án.'),
('CQP', 'Đất quốc phòng', 'Đất phi nông nghiệp', 52, 255, 100, 80, '#FF6450', FALSE, FALSE, TRUE,
 'Đất phục vụ nhiệm vụ quốc phòng do Bộ Quốc phòng quản lý. Tuyệt đối không được cấp sổ đỏ dân sự hoặc chuyển nhượng.'),
('CAN', 'Đất an ninh', 'Đất phi nông nghiệp', 53, 255, 80, 70, '#FF5046', FALSE, FALSE, TRUE,
 'Đất phục vụ nhiệm vụ an ninh do Bộ Công an quản lý. Không được xây dựng dân dụng hoặc cấp GCN cho cá nhân.'),
('DGD', 'Đất xây dựng cơ sở giáo dục và đào tạo', 'Đất phi nông nghiệp (Công cộng)', 66, 255, 159, 137, '#FF9F89', FALSE, FALSE, TRUE,
 'Đất quy hoạch trường học, cơ sở giáo dục công cộng. Thửa đất ở chồng lấn có nguy cơ thuộc diện thu hồi khi triển khai dự án công ích.'),
('DYT', 'Đất xây dựng cơ sở y tế', 'Đất phi nông nghiệp (Công cộng)', 67, 255, 150, 128, '#FF9680', FALSE, FALSE, TRUE,
 'Đất quy hoạch bệnh viện, trạm y tế, cơ sở chăm sóc sức khỏe công cộng.'),
('DKV', 'Đất khu vui chơi, giải trí công cộng', 'Đất phi nông nghiệp (Công cộng)', 69, 208, 255, 160, '#D0FFA0', FALSE, FALSE, TRUE,
 'Đất công viên, cây xanh, sinh hoạt cộng đồng. Không được chuyển sang đất ở.'),
('MNC', 'Đất có mặt nước chuyên dùng', 'Đất phi nông nghiệp', 78, 160, 255, 255, '#A0FFFF', FALSE, FALSE, TRUE,
 'Đất sông, ngòi, kênh, rạch, hồ chuyên dùng không phục vụ nuôi trồng thủy sản.'),
('CSD', 'Đất chưa sử dụng', 'Đất chưa sử dụng', 85, 230, 230, 230, '#E6E6E6', FALSE, FALSE, FALSE,
 'Đất chưa xác định mục đích sử dụng (đất bằng/đồi núi chưa sử dụng) do Nhà nước quản lý.')
ON CONFLICT (land_code) DO UPDATE SET
    name_vi = EXCLUDED.name_vi,
    rgb_r = EXCLUDED.rgb_r,
    rgb_g = EXCLUDED.rgb_g,
    rgb_b = EXCLUDED.rgb_b,
    hex_color = EXCLUDED.hex_color,
    legal_explanation = EXCLUDED.legal_explanation;

-- ----------------------------------------------------------------------------
-- 2. TOÀN BỘ 34 TỈNH/THÀNH PHỐ VIỆT NAM SAU SẮP XẾP (NGHỊ QUYẾT 202/2025/QH15)
-- ----------------------------------------------------------------------------
INSERT INTO provinces_34 (
    province_code, name_vi, short_name, admin_type, region, capital_name,
    merged_from, is_merged, central_meridian_deg, zone_width_deg, scale_factor,
    legacy_meridians, centroid_lat, centroid_lng,
    bbox_min_lng, bbox_min_lat, bbox_max_lng, bbox_max_lat,
    official_portal_url, planning_sync_status, price_sync_status, heat_sync_status
) VALUES
-- 6 Thành phố trực thuộc Trung ương
('VN-HN',  'Thành phố Hà Nội', 'Hà Nội', 'Thành phố trực thuộc TW', 'Đồng bằng sông Hồng', 'Hà Nội',
 '["TP. Hà Nội"]', FALSE, 105.00, 3, 0.9999,
 '[{"label":"Hà Nội (105°00'')","meridian":105.00}]',
 21.0285, 105.8542, 105.28, 20.56, 106.03, 21.39,
 'https://qhkhsdd.hanoi.gov.vn', 'PARTIAL_SYNCED', 'OFFICIAL_SYNCED', 'PARTIAL_SYNCED'),

('VN-HCM', 'Thành phố Hồ Chí Minh', 'TP. Hồ Chí Minh', 'Thành phố trực thuộc TW', 'Đông Nam Bộ', 'TP. Hồ Chí Minh',
 '["TP. Hồ Chí Minh", "Bình Dương", "Bà Rịa - Vũng Tàu"]', TRUE, 105.75, 3, 0.9999,
 '[{"label":"TP.HCM / Bình Dương (105°45'')","meridian":105.75},{"label":"Bà Rịa - Vũng Tàu cũ (107°45'')","meridian":107.75}]',
 10.7769, 106.7009, 106.35, 10.32, 107.60, 11.48,
 'https://thongtinquyhoach.hochiminhcity.gov.vn', 'PARTIAL_SYNCED', 'OFFICIAL_SYNCED', 'PARTIAL_SYNCED'),

('VN-HP',  'Thành phố Hải Phòng', 'Hải Phòng', 'Thành phố trực thuộc TW', 'Đồng bằng sông Hồng', 'Hải Phòng',
 '["TP. Hải Phòng", "Hải Dương"]', TRUE, 105.75, 3, 0.9999,
 '[{"label":"Hải Phòng (105°45'')","meridian":105.75},{"label":"Hải Dương cũ (105°30'')","meridian":105.50}]',
 20.8449, 106.6881, 106.13, 20.58, 107.09, 21.23,
 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-DN',  'Thành phố Đà Nẵng', 'Đà Nẵng', 'Thành phố trực thuộc TW', 'Duyên hải Nam Trung Bộ', 'Đà Nẵng',
 '["TP. Đà Nẵng", "Quảng Nam"]', TRUE, 107.75, 3, 0.9999,
 '[{"label":"Đà Nẵng / Quảng Nam (107°45'')","meridian":107.75}]',
 16.0544, 108.2022, 107.22, 14.95, 108.74, 16.22,
 'https://gis.danang.gov.vn', 'PARTIAL_SYNCED', 'OFFICIAL_SYNCED', 'PARTIAL_SYNCED'),

('VN-CT',  'Thành phố Cần Thơ', 'Cần Thơ', 'Thành phố trực thuộc TW', 'Đồng bằng sông Cửu Long', 'Cần Thơ',
 '["TP. Cần Thơ", "Sóc Trăng", "Hậu Giang"]', TRUE, 105.00, 3, 0.9999,
 '[{"label":"Cần Thơ / Hậu Giang (105°00'')","meridian":105.00},{"label":"Sóc Trăng cũ (105°30'')","meridian":105.50}]',
 10.0452, 105.7469, 105.22, 9.24, 106.30, 10.33,
 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-HUE', 'Thành phố Huế', 'Huế', 'Thành phố trực thuộc TW', 'Bắc Trung Bộ', 'Huế',
 '["Thành phố Huế"]', FALSE, 107.00, 3, 0.9999,
 '[{"label":"Huế (107°00'')","meridian":107.00}]',
 16.4637, 107.5909, 107.02, 15.99, 108.20, 16.74,
 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

-- 28 Tỉnh
('VN-CB',  'Tỉnh Cao Bằng', 'Cao Bằng', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Cao Bằng',
 '["Cao Bằng"]', FALSE, 105.75, 3, 0.9999, '[{"label":"Cao Bằng (105°45'')","meridian":105.75}]',
 22.6667, 106.2500, 105.27, 22.35, 106.84, 23.12, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-DB',  'Tỉnh Điện Biên', 'Điện Biên', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Điện Biên Phủ',
 '["Điện Biên"]', FALSE, 103.00, 3, 0.9999, '[{"label":"Điện Biên (103°00'')","meridian":103.00}]',
 21.3860, 103.0230, 102.14, 20.90, 103.60, 22.55, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-HT',  'Tỉnh Hà Tĩnh', 'Hà Tĩnh', 'Tỉnh', 'Bắc Trung Bộ', 'Hà Tĩnh',
 '["Hà Tĩnh"]', FALSE, 105.50, 3, 0.9999, '[{"label":"Hà Tĩnh (105°30'')","meridian":105.50}]',
 18.3428, 105.9057, 105.11, 17.90, 106.50, 18.76, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-LCH', 'Tỉnh Lai Châu', 'Lai Châu', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Lai Châu',
 '["Lai Châu"]', FALSE, 103.00, 3, 0.9999, '[{"label":"Lai Châu (103°00'')","meridian":103.00}]',
 22.3864, 103.4703, 102.32, 21.68, 103.98, 22.82, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-LS',  'Tỉnh Lạng Sơn', 'Lạng Sơn', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Lạng Sơn',
 '["Lạng Sơn"]', FALSE, 107.25, 3, 0.9999, '[{"label":"Lạng Sơn (107°15'')","meridian":107.25}]',
 21.8537, 106.7615, 106.10, 21.32, 107.37, 22.46, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-NA',  'Tỉnh Nghệ An', 'Nghệ An', 'Tỉnh', 'Bắc Trung Bộ', 'Vinh',
 '["Nghệ An"]', FALSE, 104.75, 3, 0.9999, '[{"label":"Nghệ An (104°45'')","meridian":104.75}]',
 18.6796, 105.6813, 103.87, 18.55, 105.82, 19.99, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-QNI', 'Tỉnh Quảng Ninh', 'Quảng Ninh', 'Tỉnh', 'Đồng bằng sông Hồng', 'Hạ Long',
 '["Quảng Ninh"]', FALSE, 107.75, 3, 0.9999, '[{"label":"Quảng Ninh (107°45'')","meridian":107.75}]',
 20.9599, 107.0425, 106.43, 20.72, 108.12, 21.66, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-SL',  'Tỉnh Sơn La', 'Sơn La', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Sơn La',
 '["Sơn La"]', FALSE, 104.00, 3, 0.9999, '[{"label":"Sơn La (104°00'')","meridian":104.00}]',
 21.3256, 103.9188, 103.18, 20.66, 105.03, 22.03, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-TH',  'Tỉnh Thanh Hóa', 'Thanh Hóa', 'Tỉnh', 'Bắc Trung Bộ', 'Thanh Hóa',
 '["Thanh Hóa"]', FALSE, 105.00, 3, 0.9999, '[{"label":"Thanh Hóa (105°00'')","meridian":105.00}]',
 19.8067, 105.7852, 104.38, 19.30, 106.08, 20.67, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-AG',  'Tỉnh An Giang', 'An Giang', 'Tỉnh', 'Đồng bằng sông Cửu Long', 'Rạch Giá',
 '["An Giang", "Kiên Giang"]', TRUE, 104.75, 3, 0.9999,
 '[{"label":"An Giang (104°45'')","meridian":104.75},{"label":"Kiên Giang cũ (104°30'')","meridian":104.50}]',
 10.3864, 105.4352, 103.84, 9.39, 105.58, 10.96, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-BN',  'Tỉnh Bắc Ninh', 'Bắc Ninh', 'Tỉnh', 'Đồng bằng sông Hồng', 'Bắc Giang',
 '["Bắc Ninh", "Bắc Giang"]', TRUE, 107.00, 3, 0.9999,
 '[{"label":"Bắc Giang / Bắc Ninh mới (107°00'')","meridian":107.00},{"label":"Bắc Ninh cũ (105°30'')","meridian":105.50}]',
 21.2731, 106.1946, 105.90, 20.97, 107.03, 21.63, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-CM',  'Tỉnh Cà Mau', 'Cà Mau', 'Tỉnh', 'Đồng bằng sông Cửu Long', 'Cà Mau',
 '["Cà Mau", "Bạc Liêu"]', TRUE, 104.50, 3, 0.9999,
 '[{"label":"Cà Mau (104°30'')","meridian":104.50},{"label":"Bạc Liêu cũ (105°00'')","meridian":105.00}]',
 9.1768, 105.1524, 104.70, 8.56, 105.85, 9.63, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-DL',  'Tỉnh Đắk Lắk', 'Đắk Lắk', 'Tỉnh', 'Tây Nguyên - Nam Trung Bộ', 'Buôn Ma Thuột',
 '["Đắk Lắk", "Phú Yên"]', TRUE, 108.50, 3, 0.9999,
 '[{"label":"Đắk Lắk / Phú Yên (108°30'')","meridian":108.50}]',
 12.6667, 108.0500, 107.49, 12.16, 109.46, 13.70, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-DNA', 'Tỉnh Đồng Nai', 'Đồng Nai', 'Tỉnh', 'Đông Nam Bộ', 'Biên Hòa',
 '["Đồng Nai", "Bình Phước"]', TRUE, 107.75, 3, 0.9999,
 '[{"label":"Đồng Nai (107°45'')","meridian":107.75},{"label":"Bình Phước cũ (106°15'')","meridian":106.25}]',
 10.9465, 106.8427, 106.42, 10.58, 107.58, 12.29, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-DT',  'Tỉnh Đồng Tháp', 'Đồng Tháp', 'Tỉnh', 'Đồng bằng sông Cửu Long', 'Mỹ Tho',
 '["Đồng Tháp", "Tiền Giang"]', TRUE, 105.00, 3, 0.9999,
 '[{"label":"Đồng Tháp (105°00'')","meridian":105.00},{"label":"Tiền Giang cũ (105°45'')","meridian":105.75}]',
 10.4550, 105.6331, 105.19, 10.14, 106.79, 10.97, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-GL',  'Tỉnh Gia Lai', 'Gia Lai', 'Tỉnh', 'Tây Nguyên - Nam Trung Bộ', 'Quy Nhơn',
 '["Gia Lai", "Bình Định"]', TRUE, 108.50, 3, 0.9999,
 '[{"label":"Gia Lai (108°30'')","meridian":108.50},{"label":"Bình Định cũ (108°15'')","meridian":108.25}]',
 13.9833, 108.0000, 107.45, 13.03, 109.32, 14.70, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-HY',  'Tỉnh Hưng Yên', 'Hưng Yên', 'Tỉnh', 'Đồng bằng sông Hồng', 'Hưng Yên',
 '["Hưng Yên", "Thái Bình"]', TRUE, 105.50, 3, 0.9999,
 '[{"label":"Hưng Yên / Thái Bình (105°30'')","meridian":105.50}]',
 20.6464, 106.0511, 105.89, 20.30, 106.64, 21.02, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-KH',  'Tỉnh Khánh Hòa', 'Khánh Hòa', 'Tỉnh', 'Duyên hải Nam Trung Bộ', 'Nha Trang',
 '["Khánh Hòa", "Ninh Thuận"]', TRUE, 108.25, 3, 0.9999,
 '[{"label":"Khánh Hòa / Ninh Thuận (108°15'')","meridian":108.25}]',
 12.2388, 109.1967, 108.66, 11.30, 109.46, 12.87, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-LD',  'Tỉnh Lâm Đồng', 'Lâm Đồng', 'Tỉnh', 'Tây Nguyên - Nam Trung Bộ', 'Đà Lạt',
 '["Lâm Đồng", "Đắk Nông", "Bình Thuận"]', TRUE, 107.75, 3, 0.9999,
 '[{"label":"Lâm Đồng (107°45'')","meridian":107.75},{"label":"Đắk Nông / Bình Thuận cũ (108°30'')","meridian":108.50}]',
 11.9404, 108.4583, 107.20, 10.55, 108.95, 12.80, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-LCA', 'Tỉnh Lào Cai', 'Lào Cai', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Yên Bái',
 '["Lào Cai", "Yên Bái"]', TRUE, 104.75, 3, 0.9999,
 '[{"label":"Lào Cai / Yên Bái (104°45'')","meridian":104.75}]',
 22.4856, 103.9707, 103.53, 21.33, 105.10, 22.85, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-NB',  'Tỉnh Ninh Bình', 'Ninh Bình', 'Tỉnh', 'Đồng bằng sông Hồng', 'Hoa Lư',
 '["Ninh Bình", "Hà Nam", "Nam Định"]', TRUE, 105.00, 3, 0.9999,
 '[{"label":"Ninh Bình / Hà Nam (105°00'')","meridian":105.00},{"label":"Nam Định cũ (105°30'')","meridian":105.50}]',
 20.2506, 105.9745, 105.54, 19.95, 106.59, 20.69, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-PT',  'Tỉnh Phú Thọ', 'Phú Thọ', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Việt Trì',
 '["Phú Thọ", "Vĩnh Phúc", "Hòa Bình"]', TRUE, 104.75, 3, 0.9999,
 '[{"label":"Phú Thọ (104°45'')","meridian":104.75},{"label":"Vĩnh Phúc cũ (105°00'')","meridian":105.00},{"label":"Hòa Bình cũ (106°00'')","meridian":106.00}]',
 21.3227, 105.4019, 104.80, 20.30, 105.84, 21.72, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-QNG', 'Tỉnh Quảng Ngãi', 'Quảng Ngãi', 'Tỉnh', 'Duyên hải Nam Trung Bộ', 'Quảng Ngãi',
 '["Quảng Ngãi", "Kon Tum"]', TRUE, 108.00, 3, 0.9999,
 '[{"label":"Quảng Ngãi (108°00'')","meridian":108.00},{"label":"Kon Tum cũ (107°30'')","meridian":107.50}]',
 15.1214, 108.8044, 107.33, 13.92, 109.15, 15.42, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-QT',  'Tỉnh Quảng Trị', 'Quảng Trị', 'Tỉnh', 'Bắc Trung Bộ', 'Đồng Hới',
 '["Quảng Trị", "Quảng Bình"]', TRUE, 106.00, 3, 0.9999,
 '[{"label":"Quảng Bình / Quảng Trị mới (106°00'')","meridian":106.00},{"label":"Quảng Trị cũ (106°15'')","meridian":106.25}]',
 16.8163, 107.1003, 105.61, 16.30, 107.40, 18.08, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-TN',  'Tỉnh Tây Ninh', 'Tây Ninh', 'Tỉnh', 'Đông Nam Bộ', 'Tân An',
 '["Tây Ninh", "Long An"]', TRUE, 105.75, 3, 0.9999,
 '[{"label":"Long An / Tây Ninh mới (105°45'')","meridian":105.75},{"label":"Tây Ninh cũ (105°30'')","meridian":105.50}]',
 11.3352, 106.1099, 105.51, 10.40, 106.72, 11.77, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-TNG', 'Tỉnh Thái Nguyên', 'Thái Nguyên', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Thái Nguyên',
 '["Thái Nguyên", "Bắc Kạn"]', TRUE, 106.50, 3, 0.9999,
 '[{"label":"Thái Nguyên / Bắc Kạn (106°30'')","meridian":106.50}]',
 21.5672, 105.8252, 105.42, 21.32, 106.25, 22.74, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-TQ',  'Tỉnh Tuyên Quang', 'Tuyên Quang', 'Tỉnh', 'Trung du và miền núi phía Bắc', 'Tuyên Quang',
 '["Tuyên Quang", "Hà Giang"]', TRUE, 106.00, 3, 0.9999,
 '[{"label":"Tuyên Quang (106°00'')","meridian":106.00},{"label":"Hà Giang cũ (105°30'')","meridian":105.50}]',
 21.8236, 105.2142, 104.33, 21.50, 105.62, 23.38, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED'),

('VN-VL',  'Tỉnh Vĩnh Long', 'Vĩnh Long', 'Tỉnh', 'Đồng bằng sông Cửu Long', 'Vĩnh Long',
 '["Vĩnh Long", "Bến Tre", "Trà Vinh"]', TRUE, 105.50, 3, 0.9999,
 '[{"label":"Vĩnh Long / Trà Vinh (105°30'')","meridian":105.50},{"label":"Bến Tre cũ (105°45'')","meridian":105.75}]',
 10.2537, 105.9722, 105.69, 9.53, 106.80, 10.34, 'https://quyhoach.xaydung.gov.vn', 'UNSYNCED', 'UNSYNCED', 'UNSYNCED')
ON CONFLICT (province_code) DO UPDATE SET
    name_vi = EXCLUDED.name_vi,
    central_meridian_deg = EXCLUDED.central_meridian_deg,
    merged_from = EXCLUDED.merged_from,
    official_portal_url = EXCLUDED.official_portal_url;

-- ----------------------------------------------------------------------------
-- 3. NGUỒN DỮ LIỆU CHÍNH THỐNG ĐÃ XÁC MINH PHÁP LÝ
-- ----------------------------------------------------------------------------
INSERT INTO data_sources (
    source_id, province_code, source_name, source_type, data_domain,
    source_agency, legal_document, effective_date, official_url, is_active, is_verified_official
) VALUES
('11111111-1111-4111-8111-000000000001', 'VN-HN',
 'Bảng giá đất điều chỉnh TP. Hà Nội (QĐ 71/2024/QĐ-UBND)', 'PDF_DECISION', 'STATE_LAND_PRICE',
 'UBND Thành phố Hà Nội', 'Quyết định 71/2024/QĐ-UBND (sửa đổi QĐ 30/2019/QĐ-UBND)', '2024-12-20',
 'https://qhkhsdd.hanoi.gov.vn', TRUE, TRUE),

('11111111-1111-4111-8111-000000000002', 'VN-HCM',
 'Bảng giá đất điều chỉnh TP. Hồ Chí Minh (QĐ 79/2024/QĐ-UBND)', 'PDF_DECISION', 'STATE_LAND_PRICE',
 'UBND Thành phố Hồ Chí Minh', 'Quyết định 79/2024/QĐ-UBND (sửa đổi QĐ 02/2020/QĐ-UBND)', '2024-10-31',
 'https://thongtinquyhoach.hochiminhcity.gov.vn', TRUE, TRUE),

('11111111-1111-4111-8111-000000000003', 'VN-DN',
 'Bảng giá đất điều chỉnh TP. Đà Nẵng (QĐ 59/2024/QĐ-UBND)', 'PDF_DECISION', 'STATE_LAND_PRICE',
 'UBND Thành phố Đà Nẵng', 'Quyết định 59/2024/QĐ-UBND', '2025-01-01',
 'https://gis.danang.gov.vn', TRUE, TRUE),

('11111111-1111-4111-8111-000000000004', NULL,
 'Cổng thông tin Quy hoạch xây dựng & Quy hoạch đô thị Quốc gia', 'PORTAL_WEB', 'PLANNING_MAP',
 'Bộ Xây dựng', 'Cổng công khai quy hoạch quốc gia theo Luật Quy hoạch đô thị & nông thôn', '2024-01-01',
 'https://quyhoach.xaydung.gov.vn', TRUE, TRUE)
ON CONFLICT (source_id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 4. BẢN GHI BẢNG GIÁ ĐẤT NHÀ NƯỚC ĐÃ KIỂM CHỨNG (ZERO HALLUCINATION)
-- ----------------------------------------------------------------------------
INSERT INTO state_land_prices (
    province_code, source_id, ward_or_area_name, street_name, segment_from, segment_to,
    land_code, vt1_vnd_sqm, vt2_vnd_sqm, vt3_vnd_sqm, vt4_vnd_sqm,
    source_agency, legal_document, effective_date, official_url
) VALUES
-- Hà Nội - Quyết định 71/2024/QĐ-UBND (20/12/2024)
('VN-HN', '11111111-1111-4111-8111-000000000001', 'Phường Hoàn Kiếm (khu vực phố cổ)', 'Phố Hàng Ngang', 'Đầu đường', 'Cuối đường',
 'ODT', 695304000, 312887000, 226913000, 194497000,
 'UBND Thành phố Hà Nội', 'Quyết định 71/2024/QĐ-UBND', '2024-12-20', 'https://qhkhsdd.hanoi.gov.vn'),

('VN-HN', '11111111-1111-4111-8111-000000000001', 'Phường Hoàn Kiếm (khu vực phố cổ)', 'Phố Hàng Đào', 'Đầu đường', 'Cuối đường',
 'ODT', 695304000, 312887000, 226913000, 194497000,
 'UBND Thành phố Hà Nội', 'Quyết định 71/2024/QĐ-UBND', '2024-12-20', 'https://qhkhsdd.hanoi.gov.vn'),

('VN-HN', '11111111-1111-4111-8111-000000000001', 'Phường Hoàn Kiếm (hồ Hoàn Kiếm)', 'Phố Lê Thái Tổ', 'Đầu đường', 'Cuối đường',
 'ODT', 695304000, 312887000, 226913000, 194497000,
 'UBND Thành phố Hà Nội', 'Quyết định 71/2024/QĐ-UBND', '2024-12-20', 'https://qhkhsdd.hanoi.gov.vn'),

('VN-HN', '11111111-1111-4111-8111-000000000001', 'Phường Hoàn Kiếm (khu vực phố cổ)', 'Phố Hàng Ngang', 'Đầu đường', 'Cuối đường',
 'TMD', 244296000, 109933000, 76953000, 65960000,
 'UBND Thành phố Hà Nội', 'Quyết định 71/2024/QĐ-UBND', '2024-12-20', 'https://qhkhsdd.hanoi.gov.vn'),

-- TP. Hồ Chí Minh - Quyết định 79/2024/QĐ-UBND (hiệu lực 31/10/2024)
('VN-HCM', '11111111-1111-4111-8111-000000000002', 'Phường Sài Gòn / Bến Nghé (trung tâm Q1 cũ)', 'Đường Đồng Khởi', 'Trọn tuyến', 'Trọn tuyến',
 'ODT', 687200000, NULL, NULL, NULL,
 'UBND Thành phố Hồ Chí Minh', 'Quyết định 79/2024/QĐ-UBND', '2024-10-31', 'https://thongtinquyhoach.hochiminhcity.gov.vn'),

('VN-HCM', '11111111-1111-4111-8111-000000000002', 'Phường Sài Gòn / Bến Nghé (trung tâm Q1 cũ)', 'Đường Nguyễn Huệ', 'Trọn tuyến', 'Trọn tuyến',
 'ODT', 687200000, NULL, NULL, NULL,
 'UBND Thành phố Hồ Chí Minh', 'Quyết định 79/2024/QĐ-UBND', '2024-10-31', 'https://thongtinquyhoach.hochiminhcity.gov.vn'),

('VN-HCM', '11111111-1111-4111-8111-000000000002', 'Phường Bến Thành (trung tâm Q1 cũ)', 'Đường Lê Lợi', 'Trọn tuyến', 'Trọn tuyến',
 'ODT', 687200000, NULL, NULL, NULL,
 'UBND Thành phố Hồ Chí Minh', 'Quyết định 79/2024/QĐ-UBND', '2024-10-31', 'https://thongtinquyhoach.hochiminhcity.gov.vn'),

-- TP. Đà Nẵng - Quyết định 59/2024/QĐ-UBND (hiệu lực 01/01/2025)
('VN-DN', '11111111-1111-4111-8111-000000000003', 'Phường Hải Châu', 'Đường Bạch Đằng', 'Lê Duẩn', 'Nguyễn Văn Linh',
 'ODT', 286500000, NULL, NULL, NULL,
 'UBND Thành phố Đà Nẵng', 'Quyết định 59/2024/QĐ-UBND', '2025-01-01', 'https://gis.danang.gov.vn'),

('VN-DN', '11111111-1111-4111-8111-000000000003', 'Phường Hải Châu', 'Đường Bạch Đằng', 'Nguyễn Du', 'Lê Duẩn',
 'ODT', 266700000, NULL, NULL, NULL,
 'UBND Thành phố Đà Nẵng', 'Quyết định 59/2024/QĐ-UBND', '2025-01-01', 'https://gis.danang.gov.vn'),

('VN-DN', '11111111-1111-4111-8111-000000000003', 'Phường Hải Châu', 'Đường Bạch Đằng', 'Đống Đa', 'Nguyễn Du',
 'ODT', 207400000, NULL, NULL, NULL,
 'UBND Thành phố Đà Nẵng', 'Quyết định 59/2024/QĐ-UBND', '2025-01-01', 'https://gis.danang.gov.vn'),

('VN-DN', '11111111-1111-4111-8111-000000000003', 'Phường Hải Châu', 'Đường Nguyễn Văn Linh', 'Phan Thanh', 'Bạch Đằng',
 'ODT', 177000000, NULL, NULL, NULL,
 'UBND Thành phố Đà Nẵng', 'Quyết định 59/2024/QĐ-UBND', '2025-01-01', 'https://gis.danang.gov.vn');
