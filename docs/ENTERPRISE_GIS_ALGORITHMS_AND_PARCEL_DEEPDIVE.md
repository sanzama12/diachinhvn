# Kiến trúc Thuật toán GIS Doanh nghiệp & Bài toán Tra cứu Tọa độ Chi tiết Đến Từng Đường, Hẻm, Thửa Đất trong 1 Tỉnh

> **Tài liệu kỹ thuật chuyên sâu cho nền tảng DiaChinhVN Pro**  
> Mục tiêu: Trình bày bộ thuật toán GIS/PropTech chuẩn doanh nghiệp lớn (Google Maps, Uber, Mapbox, Esri, các hệ thống VILIS/VBDLIS hiện đại) và giải trọn vẹn bài toán thực chiến: **chọn 1 tỉnh bất kỳ → đi sâu vào từng khu vực nhỏ lẻ → gõ tên 1 tuyến đường / con hẻm cụ thể → xem chính xác từng thửa đất đơn lẻ (số tờ, số thửa, 4+ đỉnh tọa độ VN-2000, chiều dài mặt tiền, độ rộng ngõ, VT1–VT4 và diện tích chồng lấn quy hoạch)** ở tốc độ 60 FPS và độ trễ API < 30ms.

---

## Mục lục

1. [Bức tranh toàn cảnh: Cây phân rã 6 cấp của 1 Tỉnh](#1-bức-tranh-toàn-cảnh-cây-phân-rã-6-cấp-của-1-tỉnh)
2. [Bộ 9 Thuật toán Xử lý Đỉnh cao của Doanh nghiệp GIS/PropTech](#2-bộ-9-thuật-toán-xử-lý-đỉnh-cao-của-doanh-nghiệp-gisproptech)
   - [2.1. Chỉ mục Không gian Đa tầng: Hilbert Clustering + GiST + H3 + Quadkey](#21-chỉ-mục-không-gian-đa-tầng-hilbert-clustering--gist--h3--quadkey)
   - [2.2. Vector Tile (MVT `.pbf`) + Dynamic Topology-Preserving Simplification](#22-vector-tile-mvt-pbf--dynamic-topology-preserving-simplification)
   - [2.3. Thuật toán Polylabel (Đặt nhãn Số tờ/Số thửa không bị tràn hay chồng chữ)](#23-thuật-toán-polylabel-đặt-nhãn-số-tờsố-thửa-không-bị-tràn-hay-chồng-chữ)
   - [2.4. Chuẩn hóa & Khớp tên đường/hẻm Việt Nam (Fuzzy Geocoding + Dual-Address 63→34 Tỉnh)](#24-chuẩn-hóa--khớp-tên-đườnghẻm-việt-nam-fuzzy-geocoding--dual-address-6334-tỉnh)
   - [2.5. Thuật toán Gắn Thửa đất ↔ Tuyến đường & Tự động Tính Mặt tiền + Độ rộng Hẻm (VT1–VT4)](#25-thuật-toán-gắn-thửa-đất--tuyến-đường--tự-động-tính-mặt-tiền--độ-rộng-hẻm-vt1vt4)
   - [2.6. Làm sạch Topology Địa chính & Hiệu chỉnh Local Rubber-Sheeting (Triệt tiêu lệch 1–5m)](#26-làm-sạch-topology-địa-chính--hiệu-chỉnh-local-rubber-sheeting-triệt-tiêu-lệch-15m)
   - [2.7. Tiền tính toán Chồng lấn Quy hoạch (Pre-computed Spatial Overlay & Incremental Refresh)](#27-tiền-tính-toán-chồng-lấn-quy-hoạch-pre-computed-spatial-overlay--incremental-refresh)
   - [2.8. Viewport Tile-Grid Quantization & Edge Caching (Hit-rate > 98%)](#28-viewport-tile-grid-quantization--edge-caching-hit-rate--98)
   - [2.9. Định giá Tự động Doanh nghiệp (Spatial AVM: Kriging + GWR + LightGBM) & AI OCR Khép kín](#29-định-giá-tự-động-doanh-nghiệp-spatial-avm-kriging--gwr--lightgbm--ai-ocr-khép-kín)
3. [Bài toán Thực chiến: Xem Tọa độ Khu vực của 1 Tỉnh đến Từng Đường & Từng Thửa Nhỏ lẻ](#3-bài-toán-thực-chiến-xem-tọa-độ-khu-vực-của-1-tỉnh-đến-từng-đường--từng-thửa-nhỏ-lẻ)
   - [3.1. Ví dụ cụ thể: Đường Bạch Đằng (Đoạn Lê Duẩn – Nguyễn Văn Linh), Phường Hải Châu, TP. Đà Nẵng](#31-ví-dụ-cụ-thể-đường-bạch-đằng-đoạn-lê-duẩn--nguyễn-văn-linh-phường-hải-châu-tp-đà-nẵng)
   - [3.2. Luồng xử lý End-to-End từ lúc gõ tên đường đến khi bấm xem 1 thửa nhỏ lẻ](#32-luồng-xử-lý-end-to-end-từ-lúc-gõ-tên-đường-đến-khi-bấm-xem-1-thửa-nhỏ-lẻ)
   - [3.3. Nguồn dữ liệu thực tế cho từng lớp (Tuân thủ Zero-Hallucination)](#33-nguồn-dữ-liệu-thực-tế-cho-từng-lớp-tuân-thủ-zero-hallucination)
   - [3.4. Thiết kế SQL PostGIS Mở rộng cho Bảng `street_segments` & `parcel_street_links`](#34-thiết-kế-sql-postgis-mở-rộng-cho-bảng-street_segments--parcel_street_links)
4. [Chiến lược 4 Tầng LOD (Level of Detail) cho 1 Tỉnh có 2.000.000+ Thửa Đất](#4-chiến-lược-4-tầng-lod-level-of-detail-cho-1-tỉnh-có-2000000-thửa-đất)
5. [Lộ trình Tích hợp trực tiếp vào DiaChinhVN Pro](#5-lộ-trình-tích-hợp-trực-tiếp-vào-diachinhvn-pro)

---

## 1. Bức tranh toàn cảnh: Cây phân rã 6 cấp của 1 Tỉnh

Sai lầm phổ biến nhất khi làm web bản đồ bất động sản là **chỉ lưu điểm tâm (lat, lng) của tỉnh/xã** rồi cố gọi API trả về cả file GeoJSON hàng chục MB xuống trình duyệt. Khi một tỉnh lớn (như TP. Hồ Chí Minh sau sáp nhập gồm TP.HCM + Bình Dương + Bà Rịa - Vũng Tàu, hay Hà Nội, Đồng Nai, Lâm Đồng) có từ **800.000 đến 3.000.000 thửa đất** và hàng chục nghìn con đường/ngõ hẻm nhỏ lẻ, trình duyệt sẽ treo ngay lập tức.

Các doanh nghiệp GIS/PropTech lớn luôn phân rã dữ liệu của **1 Tỉnh** thành **6 cấp hình học liên kết chặt chẽ với nhau**:

```mermaid
flowchart TD
    L1["Cấp 1: Ranh giới Tỉnh/TP (MultiPolygon · 34 Tỉnh NQ 202/2025)"]
    L2["Cấp 2: Phường / Xã / Đặc khu (MultiPolygon · 100-300 đơn vị/tỉnh)"]
    L3["Cấp 3: Khu vực / Phân khu Quy hoạch 1/2000 & Ô H3 (Polygon · 500-5.000 vùng)"]
    L4["Cấp 4: Tuyến đường, Đoạn đường & Mạng lưới Hẻm/Ngõ (LineString + Polygon lòng đường)"]
    L5["Cấp 5: Tờ bản đồ Địa chính (Grid/Index · 20-200 tờ mỗi phường/xã)"]
    L6["Cấp 6: Thửa đất đơn lẻ (Polygon · Đỉnh VN-2000 X,Y · Cạnh m · Mặt tiền · Chồng lấn QH)"]

    L1 --> L2 --> L3 --> L4 --> L5 --> L6
```

**Điểm mấu chốt để "coi từng cái nhỏ lẻ" (đường nhánh, hẻm cụt, từng thửa 40m²):**
Mỗi đối tượng ở **Cấp 6 (Thửa đất)** KHÔNG chỉ là một đa giác độc lập, mà phải được **liên kết không gian sẵn (Pre-linked)** với:
1. `admin_unit_id` (Phường/Xã mới & tên Quận/Huyện cũ để người dùng tìm kiểu nào cũng ra).
2. `primary_street_segment_id` (Đoạn đường mặt tiền hoặc tuyến đường chính dẫn vào hẻm).
3. `alley_width_m` & `distance_to_main_street_m` (Độ rộng ngõ/hẻm và khoảng cách ra đường lớn → tự động xác định `VT1 / VT2 / VT3 / VT4`).
4. `zoning_overlay_json` (Danh sách diện tích `m²` & `%` chồng lấn từng mã đất `ODT`, `DGT`, `CLN`... theo Thông tư 08/2024).

---

## 2. Bộ 9 Thuật toán Xử lý Đỉnh cao của Doanh nghiệp GIS/PropTech

### 2.1. Chỉ mục Không gian Đa tầng: Hilbert Clustering + GiST + H3 + Quadkey

Khi bảng `parcels` của toàn quốc đạt **40–60 triệu thửa đất**, chỉ tạo `CREATE INDEX USING GIST (geom)` là **chưa đủ** để đạt độ trễ < 20ms trên ổ SSD, vì các thửa đất nằm cạnh nhau ngoài thực tế có thể bị ghi rải rác ở hàng trăm trang đĩa (disk pages) khác nhau nếu dữ liệu nhập theo thời gian.

**Thuật toán doanh nghiệp áp dụng:**
1. **Partitioning theo `province_code` (34 phân vùng vật lý):** Truy vấn 1 tỉnh chỉ chạm đúng 1 partition (~1–2 triệu dòng), giảm kích thước cây R-Tree đi 30 lần.
2. **Sắp xếp vật lý đĩa theo Đường cong Hilbert / Geohash (`CLUSTER`):**
   - Các thửa đất gần nhau trên bản đồ được ép nằm **kề nhau liên tiếp trên cùng 1 block đĩa 8KB**.
   - Khi người dùng kéo bản đồ xem 300 thửa trên 1 con đường, PostgreSQL chỉ cần đọc **3–5 page đĩa** thay vì 300 random I/O → tốc độ nhanh gấp **15–40 lần**!
3. **Kết hợp H3 (Resolution 5→10) cho tổng hợp thống kê & Quadkey (Z5→Z22) cho khóa Cache Tile:**
   - **H3** (lục giác đều, 6 láng giềng cách đều tâm) loại bỏ sai số góc chéo khi tính **Bản đồ nhiệt Độ Hot**, **Kriging giá đất**, và **tìm thửa tương đồng (Comparable Parcels)**.
   - **Quadkey** (tính chất tiền tố chuỗi — *prefix locality*: mọi thửa nằm trong tile cha `13223011` đều có Quadkey bắt đầu bằng `13223011%`) giúp truy vấn B-Tree cực nhanh mà không cần toán học hình học phức tạp.

```sql
-- Tối ưu vật lý cấp doanh nghiệp cho bảng thửa đất của 1 tỉnh
ALTER TABLE parcels ADD COLUMN IF NOT EXISTS geohash_10 VARCHAR(12)
    GENERATED ALWAYS AS (ST_GeoHash(ST_Centroid(geom), 10)) STORED;

CREATE INDEX idx_parcels_geohash_cluster ON parcels (province_code, geohash_10);

-- Chạy định kỳ sau mỗi đợt nạp dữ liệu địa chính tỉnh mới để gom các thửa gần nhau về cùng block đĩa
CLUSTER parcels USING idx_parcels_geohash_cluster;
ANALYZE parcels;
```

---

### 2.2. Vector Tile (MVT `.pbf`) + Dynamic Topology-Preserving Simplification

Doanh nghiệp lớn **KHÔNG BAO GIỜ** trả GeoJSON thô cho lớp ranh thửa hay lớp quy hoạch toàn tỉnh. Họ dùng **Mapbox Vector Tiles (`.pbf` — Protocol Buffers)** phát trực tiếp từ **Martin Tile Server** hoặc **PMTiles trên CDN (Cloudflare R2 / S3)**:

* **Kích thước nén siêu nhỏ:** 1 tile Z17 chứa 600 thửa đất dạng GeoJSON nặng ~950 KB, nhưng ở dạng MVT `.pbf` (tọa độ số nguyên delta-encoded + ZigZag + Brotli) chỉ nặng **18–35 KB** (nhỏ hơn **30 lần**!).
* **Thuật toán Đơn giản hóa Bảo toàn Topology (Visvalingam-Whyatt / `ST_SimplifyPreserveTopology`):**
  * Douglas-Peucker đơn thuần chạy độc lập từng đa giác sẽ làm **hở khe trắng hoặc chồng mép** giữa 2 thửa đất liền kề khi zoom nhỏ.
  * Giải pháp chuẩn doanh nghiệp: dùng **TopoJSON / PostGIS Topology** hoặc **Tippecanoe `--detect-shared-borders`** để đơn giản hóa **cạnh chung (shared arcs)** giữa hai đa giác quy hoạch/thửa đất trước rồi mới tái tạo đa giác → ranh giới luôn khít tuyệt đối ở mọi mức zoom `Z10 → Z22`!

---

### 2.3. Thuật toán Polylabel (Đặt nhãn Số tờ/Số thửa không bị tràn hay chồng chữ)

Khi hiển thị từng thửa đất nhỏ lẻ (ví dụ nhà hình chữ L, thửa đất nở hậu, thửa đất dài hình chữ T dọc hẻm), hàm `ST_Centroid(geom)` thường đặt nhãn **"Tờ 12 · Thửa 45 · 82.5m²"** **rơi ra ngoài thửa đất** hoặc đè lên đường biên!

**Thuật toán doanh nghiệp (Mapbox Polylabel / PostGIS `ST_MaximumInscribedCircle`):**
* Tìm **Tâm hình tròn nội tiếp lớn nhất (Pole of Inaccessibility)** nằm hoàn toàn bên trong đa giác thửa đất bằng thuật toán **Quadtree Priority Queue (Branch & Bound)** độ phức tạp $O(n \log n)$.
* PostGIS 3.1+ tích hợp sẵn `ST_MaximumInscribedCircle(geom)`:
  * `center`: Điểm đặt nhãn đẹp nhất nằm trọn trong phần rộng nhất của thửa đất.
  * `radius`: Bán kính hình tròn lớn nhất (m) → dùng trực tiếp để **quyết định mức Zoom tối thiểu được hiện nhãn** (`min_label_zoom`)! Thửa lớn 500m² hiện chữ từ Zoom 16; thửa nhỏ 35m² chỉ hiện chữ từ Zoom 19 để bản đồ không bao giờ bị rối chữ!

```sql
-- Tính điểm đặt nhãn tối ưu (Polylabel) & độ rộng thực dụng của thửa đất
SELECT
    parcel_id,
    map_sheet_no,
    parcel_no,
    (ST_MaximumInscribedCircle(ST_Transform(geom, 3405))).center AS label_point_vn2000,
    (ST_MaximumInscribedCircle(ST_Transform(geom, 3405))).radius AS inscribed_radius_m
FROM parcels
WHERE province_code = 'VN-DN';
```

---

### 2.4. Chuẩn hóa & Khớp tên đường/hẻm Việt Nam (Fuzzy Geocoding + Dual-Address 63→34 Tỉnh)

Người dùng Việt Nam tìm địa chỉ cực kỳ đa dạng và hay gõ tắt, thiếu dấu hoặc dùng tên địa giới **trước sáp nhập 01/07/2025**:
* VD: `"duong bach dang q hai chau da nang"`, `"hem 124 nguyen van linh"`, `"phuong tan phong bien hoa dong nai"`, `"duong tran phu da lat lam dong"`, `"ba ria vung tau"` (nay thuộc `TP. Hồ Chí Minh`).

**Kiến trúc Tìm kiếm Lai 3 tầng (Hybrid Spatial-Text Search Engine):**

```mermaid
flowchart LR
    Q["Truy vấn người dùng: VD 'bach dang hai chau' hoặc '21.0285, 105.8542' hoặc 'Tờ 12 Thửa 45'"]
    P["Query Intent Classifier (Regex + NLP)"]
    C1["Nhánh 1: Tọa độ WGS-84 / VN-2000 → Chuyển đổi trực tiếp & Zoom Z18"]
    C2["Nhánh 2: Số tờ / Số thửa + Phường → B-Tree Exact Index < 2ms"]
    C3["Nhánh 3: Tên đường / Hẻm / Khu vực → Chuẩn hóa tiếng Việt + Synonyms + Dual-Map 63→34 Tỉnh"]
    R["Hybrid Ranking Score = 0.55*Trigram/BM25 + 0.25*AdminMatch + 0.20*ViewportProximity"]

    Q --> P
    P --> C1
    P --> C2
    P --> C3
    C1 --> R
    C2 --> R
    C3 --> R
```

1. **Bộ chuẩn hóa tiếng Việt chuyên biệt (`viet_normalize`):**
   - Bỏ dấu (`unaccent`), chuẩn hóa chữ thường, mở rộng từ viết tắt (`d.` → `duong`, `p.` → `phuong`, `x.` → `xa`, `q.` → `quan`, `h.` → `huyen`, `kp` → `khu pho`, `tdp` → `to dan pho`, `kdc` → `khu dan cu`, `kcn` → `khu cong nghiep`, `ql` → `quoc lo`, `dt` → `duong tinh`).
2. **Bảng ánh xạ địa giới song song (Dual-Era Admin Mapping):**
   - Lưu đồng thời `new_ward_name` + `new_province_code` (34 tỉnh) **VÀ** `legacy_aliases` (tên xã/phường/quận/huyện/tỉnh cũ trước 01/07/2025). Khi người dùng gõ `"Phường 1, TP Đà Lạt"` hoặc `"Phường Bến Nghé, Quận 1"`, hệ thống ánh xạ chính xác sang đơn vị hành chính mới và trả đúng `bbox` khu vực!
3. **Linear Referencing (`ST_LineInterpolatePoint`) để định vị số nhà/đoạn đường:**
   - Khi biết tuyến đường `LineString` có dải số nhà `(1 → 250)` và người dùng gõ `"128 Bạch Đằng"`, thuật toán nội suy vị trí theo tỷ lệ dọc trục đường để đưa camera tới sát cụm thửa quanh số 128 rồi highlight các thửa liền kề.

---

### 2.5. Thuật toán Gắn Thửa đất ↔ Tuyến đường & Tự động Tính Mặt tiền + Độ rộng Hẻm (VT1–VT4)

Đây là **thuật toán "ăn tiền" nhất của doanh nghiệp PropTech** giúp giải bài toán: *"Bấm vào 1 tuyến đường trong tỉnh → xem toàn bộ từng thửa đất mặt tiền & từng thửa nằm trong ngõ/hẻm nhỏ lẻ của đường đó, tự động phân loại VT1, VT2, VT3, VT4 và gán đúng đơn giá Nhà nước!"*

**Gồm 3 bước toán học chính xác:**

1. **Bước A — Tính Chiều dài Mặt tiền (`frontage_m`) & Phân biệt Mặt tiền (VT1) vs Trong hẻm:**
   - Giao ranh giới thửa đất (`ST_Boundary(parcel.geom)`) với vùng đệm mép đường chính (`ST_Buffer(road_polygon, 1.5m)` trong hệ chiếu mét cục bộ VN-2000).
   - Nếu chiều dài đoạn biên giao `frontage_m >= 1.0m` → thửa tiếp giáp trực tiếp mặt đường (**VT1**), đồng thời tính được chính xác **số mặt tiền** (`1 mặt tiền`, `2 mặt tiền lô góc`, `3 mặt tiền`)!

2. **Bước B — Đo Độ rộng Ngõ/Hẻm Tự động bằng Medial Axis / Voronoi Skeleton:**
   - Trong bản đồ địa chính (DGN/VILIS), không gian trống nằm giữa hai dãy thửa đất chính là **đa giác lòng ngõ/hẻm** (`DGT` — đất giao thông).
   - Chạy thuật toán **Approximate Medial Axis (`ST_ApproximateMedialAxis` / Voronoi Skeleton)** trên đa giác lòng ngõ để sinh ra **tim ngõ (centerline)**, sau đó lấy $2 \times \text{khoảng cách ngắn nhất từ tim ngõ đến 2 mép thửa đất}$ (`2 * ST_Distance(centerline_pt, boundary)`).
   - Kết quả: Tự động đo được chính xác **độ rộng mặt cắt ngõ nhỏ lẻ ở từng đoạn** (VD: đoạn đầu ngõ rộng `4.2m`, đoạn thắt cổ chai rộng `2.1m` → chiều rộng hiệu dụng tối thiểu `min_alley_width_m = 2.1m`!).

3. **Bước C — Đồ thị Ngõ hẻm (Alley Graph Shortest Path — Dijkstra / `pgRouting`):**
   - Tìm đường đi ngắn nhất dọc theo mạng lưới tim hẻm từ **cổng thửa đất** ra **mép đường chính có tên trong Bảng giá đất**.
   - Thu được 3 tham số vàng cho từng thửa đất nhỏ lẻ:
     * `nearest_named_street`: Tên đường chính dẫn vào (VD: `Phố Hàng Ngang` hoặc `Đường Bạch Đằng`).
     * `effective_alley_width_m`: Bề rộng nhỏ nhất của ngõ dẫn vào thửa (`m`).
     * `distance_to_main_road_m`: Khoảng cách đi bộ thực tế ra mặt đường (`m`).
   - Áp trực tiếp **Rule Engine theo Quyết định từng tỉnh** (VD: QĐ 71/2024/QĐ-UBND Hà Nội):
     * `frontage_m >= 1.0m` → **VT1**
     * Không giáp mặt đường & `effective_alley_width_m >= 3.5m` → **VT2**
     * `2.0m <= effective_alley_width_m < 3.5m` → **VT3**
     * `effective_alley_width_m < 2.0m` → **VT4**

```sql
-- Truy vấn PostGIS mẫu: Tự động tìm tất cả thửa đất mặt tiền dọc 1 đoạn đường cụ thể & đo bề rộng mặt tiền (m)
WITH target_road AS (
    SELECT
        segment_id,
        street_name,
        ST_Transform(geom, 3405) AS road_geom_m
    FROM street_segments
    WHERE province_code = 'VN-DN'
      AND normalized_name LIKE '%bach dang%'
    LIMIT 1
)
SELECT
    p.parcel_id,
    p.map_sheet_no,
    p.parcel_no,
    p.area_sqm,
    ROUND(
        ST_Length(
            ST_Intersection(
                ST_Boundary(ST_Transform(p.geom, 3405)),
                ST_Buffer(r.road_geom_m, 12.0) -- hành lang tiếp giáp lòng đường + vỉa hè
            )
        )::numeric, 2
    ) AS estimated_frontage_m,
    ROUND(ST_Distance(ST_Transform(p.geom, 3405), r.road_geom_m)::numeric, 2) AS distance_to_axis_m,
    CASE
        WHEN ST_DWithin(ST_Transform(p.geom, 3405), r.road_geom_m, 12.0) THEN 'VT1'
        ELSE 'ALLEY_CHECK_GRAPH'
    END AS preliminary_position
FROM parcels p
CROSS JOIN target_road r
WHERE p.province_code = 'VN-DN'
  AND ST_DWithin(ST_Transform(p.geom, 3405), r.road_geom_m, 120.0)
ORDER BY distance_to_axis_m ASC
LIMIT 200;
```

---

### 2.6. Làm sạch Topology Địa chính & Hiệu chỉnh Local Rubber-Sheeting (Triệt tiêu lệch 1–5m)

Khi doanh nghiệp nạp dữ liệu bản đồ địa chính thực tế (`.dgn` MicroStation / `.dwg` / `.shp` từ hàng trăm xã khác nhau trong 1 tỉnh), luôn xuất hiện 2 lỗi chí mạng:
1. **Lỗi khe hở & chồng đè vi mô (Sliver Polygons / Overlaps):** Hai thửa đất sát nhau bị hở `2cm` hoặc chồng lên nhau `5cm`, làm phép tính `ST_Intersection` sai hoặc phát sinh lỗi `TopologyException`.
   - **Thuật toán xử lý:** Chuẩn hóa bằng `ST_MakeValid` + `ST_SnapToGrid(geom, 0.001)` (khớp lưới 1mm trên hệ chiếu VN-2000) + `PostGIS Topology` (`CreateTopology` với tolerance `0.01m`) để tự động hàn kín cạnh chung trước khi xuất Vector Tiles.
2. **Lỗi lệch nền vệ tinh Google Maps cục bộ (1–5 mét):** Ngay cả khi Helmert 7 tham số QĐ 05/2007 chính xác `< 0.001m` về mặt toán học, ảnh vệ tinh Google/Maxar ở vùng đồi núi (như Đà Lạt - Lâm Đồng, Tây Bắc) có sai số nắn ảnh địa hình (orthorectification) cục bộ `0.5m – 3m`.
   - **Thuật toán doanh nghiệp (Piecewise Affine / Thin-Plate Spline Calibration):**
     * Admin chấm 4–12 điểm khống chế mặt đất (GCP — ngã tư đường rõ nét, góc công trình cố định) trong 1 phân khu.
     * Tính ma trận biến đổi **Affine 6 tham số** hoặc **Thin-Plate Spline (TPS)** cục bộ cho lớp hiển thị vệ tinh (chỉ dùng cho overlay hiển thị trực quan, **KHÔNG làm thay đổi tọa độ pháp lý gốc VN-2000** trong DB!).

---

### 2.7. Tiền tính toán Chồng lấn Quy hoạch (Pre-computed Spatial Overlay & Incremental Refresh)

Nếu để người dùng bấm vào thửa đất mới chạy `ST_Intersection` trực tiếp với lớp quy hoạch toàn tỉnh (gồm hàng chục nghìn đa giác phức tạp nhiều lỗ thủng), API có thể chậm 300–800ms khi đông người truy cập.

**Thuật toán Doanh nghiệp — Event-Driven Materialized Overlay:**
1. **Subdivide Đa giác Quy hoạch lớn (`ST_Subdivide(geom, 256)`):**
   - Một đa giác quy hoạch rừng hoặc khu dân cư toàn xã có thể có **15.000 đỉnh**, khiến `ST_Intersects` chậm khủng khiếp.
   - Chặt nhỏ đa giác lớn thành các mảnh con tối đa **256 đỉnh** bằng `ST_Subdivide` (giữ nguyên `zoning_id`) → truy vấn `ST_Intersection` tăng tốc từ **450ms xuống 4ms** (nhanh hơn **100 lần**!).
2. **Materialized Cache Table (`parcel_zoning_precomputed`):**
   - Chạy worker bất đồng bộ (Celery / Temporal) tính trước chồng lấn cho toàn bộ thửa đất trong vùng vừa nạp lớp quy hoạch mới.
   - Lúc người dùng bấm vào 1 thửa đất trên bản đồ → chỉ `SELECT * FROM parcel_zoning_precomputed WHERE parcel_id = $1` (**< 2ms**!).
   - Chỉ chạy `ST_Intersection` trực tiếp (real-time) khi người dùng **tự vẽ hoặc tự dán tọa độ VN-2000 mới** chưa có trong DB.

---

### 2.8. Viewport Tile-Grid Quantization & Edge Caching (Hit-rate > 98%)

Khi 5.000 người dùng cùng kéo bản đồ quanh 1 khu vực (VD: trung tâm Đà Nẵng hoặc Hoàn Kiếm), mỗi người gửi một `bbox` lệch nhau vài pixel (`108.22113,16.05981,...` vs `108.22149,16.05992,...`). Nếu cache theo `bbox` thô, **Cache Hit Rate ≈ 0%**!

**Thuật toán Doanh nghiệp (Tile-Grid Snapping + Singleflight):**
* Thay vì gọi `/api/v1/gis/viewport-parcels?min_lng=...` với tọa độ tự do, frontend **chỉ yêu cầu theo lưới Tile cố định Z16/Z17** (hoặc Martin `.pbf` URL `/parcels/{z}/{x}/{y}.pbf`).
* Mọi người dùng cùng xem đường Bạch Đằng sẽ yêu cầu **CHÍNH XÁC cùng một khóa tile `17/104941/59536.pbf`**.
* Kết hợp **Cloudflare Edge Cache (`s-maxage=3600, stale-while-revalidate=86400`) + Redis + Singleflight**:
  * Cache Hit Rate tăng vọt từ **0% lên > 98%**.
  * Giảm tải CPU PostGIS tới **95%**, chi phí hạ tầng giảm 10 lần mà bản đồ mượt 60 FPS kể cả khi 50.000 người truy cập đồng thời.

---

### 2.9. Định giá Tự động Doanh nghiệp (Spatial AVM: Kriging + GWR + LightGBM) & AI OCR Khép kín

1. **AI OCR Sổ đỏ có Kiểm chứng Hình học Tự động (Geometric Closure Validator):**
   - OCR truyền thống hay đọc nhầm số `3 ↔ 8`, `5 ↔ 6` trên ảnh chụp Sổ đỏ mờ, khiến đa giác bị méo hoặc bay sang tỉnh khác!
   - **Thuật toán chống sai sót của doanh nghiệp:**
     * Sau khi PaddleOCR / VLM bóc bảng tọa độ `(X_i, Y_i)` và các con số cạnh + diện tích in trên Sổ đỏ (`S_printed`):
     * Tính diện tích Shoelace `S_calc` và độ dài từng cạnh `L_calc[i]` từ tọa độ OCR.
     * Nếu `|S_calc - S_printed| / S_printed > 0.5%`, hệ thống **tự động phát hiện chính xác đỉnh tọa độ nào bị OCR đọc sai chữ số** (bằng phép so sánh vector cạnh bị lệch với cột `Chiều dài (m)` in trên Sổ đỏ!) và tô đỏ đúng ô đó để người dùng xác nhận — giảm lỗi định vị sai tới **99%**!
2. **Spatial AVM (Định giá tham khảo từ dữ liệu công khai/đấu giá thực tế):**
   - Kết hợp **Bảng giá đất Nhà nước (`VT1–VT4`)** làm mốc nền + **Kriging / GWR (Geographically Weighted Regression)** nội suy theo khoảng cách không gian H3 + đặc trưng thửa (`frontage_m`, `area_sqm`, `aspect_ratio`, `alley_width_m`, `zoning_code`, khoảng cách trường học/trục chính).
   - **Bắt buộc tuân thủ Zero-Hallucination:** Chỉ hiển thị biên độ thị trường khi khu vực có đủ `>= N` bản ghi đấu giá/giao dịch công khai đã xác minh; nếu thiếu, chỉ hiện **Bảng giá đất Nhà nước theo Quyết định gốc**!

---

## 3. Bài toán Thực chiến: Xem Tọa độ Khu vực của 1 Tỉnh đến Từng Đường & Từng Thửa Nhỏ lẻ

### 3.1. Ví dụ cụ thể: Đường Bạch Đằng (Đoạn Lê Duẩn – Nguyễn Văn Linh), Phường Hải Châu, TP. Đà Nẵng

Hãy hình dung người dùng muốn thực hiện đúng luồng:
> *"Chọn **TP. Đà Nẵng** → gõ **Đường Bạch Đằng** (hoặc 1 con hẻm nhỏ như **Kiệt 120 Nguyễn Văn Linh**) → hệ thống zoom tới đúng đoạn đường đó → nhìn rõ từng lô đất 2 bên đường & trong kiệt → bấm vào **1 thửa đất cụ thể** để xem tọa độ từng góc ranh VN-2000, số đo từng cạnh, mặt tiền bao nhiêu mét, thuộc VT1 hay VT3, dính lộ giới mở đường bao nhiêu m² và giá Nhà nước theo Quyết định 59/2024/QĐ-UBND là bao nhiêu."*

Đây là cấu trúc dữ liệu của **1 thửa đất đơn lẻ** khi hệ thống trả về cho người dùng:

| Nhóm thông tin | Dữ liệu hiển thị cho 1 thửa nhỏ lẻ | Nguồn / Thuật toán sinh ra |
| :--- | :--- | :--- |
| **Định danh hành chính** | TP. Đà Nẵng (`VN-DN`) → Phường Hải Châu → Tờ BĐ `18`, Thửa `64` | Cây hành chính 34 tỉnh (NQ 202/2025) + VILIS/Cổng GIS tỉnh |
| **Tuyến đường & Vị trí** | Giáp **Đường Bạch Đằng** (đoạn Lê Duẩn – Nguyễn Văn Linh) · Mặt tiền `6.20 m` · Phân loại **VT1** | Thuật toán Parcel-to-Street Matching + Medial Axis |
| **Hệ tọa độ VN-2000** | Kinh tuyến trục `107°45'E` (Múi 3°, `k₀ = 0.9999`) · Đỉnh 1: `X = 1,776,395.00`, `Y = 550,910.00` ... (4 đỉnh) | Helmert 7 tham số QĐ 05/2007/QĐ-BTNMT (sai số `< 0.001 m`) |
| **Hình học chi tiết** | Diện tích `124.00 m²` · Chu vi `52.40 m` · 4 cạnh: `6.20m × 20.00m × 6.20m × 20.00m` | Shoelace VN-2000 phẳng + Azimuth góc phương vị |
| **Chồng lấn Quy hoạch** | `ODT` (`#FFA0FF`): `111.60 m² (90%)` · `DGT` mở rộng vỉa hè (`#FFAA32`): `12.40 m² (10%)` | `ST_Subdivide` + `ST_Intersection` (Thông tư 08/2024/TT-BTNMT) |
| **Bảng giá đất Nhà nước** | `286.500.000 VNĐ/m²` (VT1) · Căn cứ: **QĐ 59/2024/QĐ-UBND** (UBND TP. Đà Nẵng, hiệu lực 01/01/2025) | Bảng `state_land_prices` gắn `official_url` (`gis.danang.gov.vn`) |
| **Chỉ mục Không gian** | `H3 Res 10: 8a8298c4a127fff` · `Quadkey L18: 132231203120112301` | Hierarchical Spatial Partitioning |

---

### 3.2. Luồng xử lý End-to-End từ lúc gõ tên đường đến khi bấm xem 1 thửa nhỏ lẻ

```mermaid
sequenceDiagram
    participant U as Người dùng (Mobile / Desktop)
    participant FE as Next.js + MapLibre GL + Deck.gl
    participant API as FastAPI + Redis Cache
    participant MVT as Martin Tile Server (.pbf)
    participant DB as PostgreSQL 16 + PostGIS

    U->>FE: Chọn Tỉnh (TP. Đà Nẵng) & gõ "Đường Bạch Đằng"
    FE->>API: GET /api/v1/streets/search?province=VN-DN&q=bach+dang
    API->>DB: pg_trgm + unaccent trên bảng street_segments (Index Scan < 5ms)
    DB-->>API: Trả về danh sách đoạn đường + LineString + BBox + Giá QĐ 59/2024
    API-->>FE: JSON nhẹ (< 4KB) kèm BBox đoạn đường
    FE->>FE: flyTo(BBox đoạn đường, Zoom 17) + Highlight tim đường trên Deck.gl
    FE->>MVT: Tự động yêu cầu các tile Z17: /parcels/17/{x}/{y}.pbf & /zoning/17/{x}/{y}.pbf
    MVT->>DB: ST_AsMVT (GiST + Hilbert Cluster < 15ms, cached tại CDN/Redis)
    MVT-->>FE: Binary Vector Tiles (.pbf ~25KB/tile) -> Vẽ mượt 60 FPS toàn bộ từng thửa nhỏ
    U->>FE: Nhấp trực tiếp vào 1 thửa đất nhỏ trên vệ tinh (hoặc chọn trong danh sách thửa theo đường)
    FE->>API: GET /api/v1/parcels/{parcel_id}/detail
    API->>DB: Đọc chi tiết đỉnh VN-2000, kích thước cạnh, mặt tiền, chồng lấn pre-computed & nguồn pháp lý
    DB-->>API: Dữ liệu đầy đủ có provenance gốc (< 8ms)
    API-->>FE: Mở Inspector (Desktop 400px) / Bottom Sheet (Mobile 3 nấc) + vẽ nhãn cạnh (m)
```

---

### 3.3. Nguồn dữ liệu thực tế cho từng lớp (Tuân thủ Zero-Hallucination)

Để triển khai được bài toán xem **từng tuyến đường nhỏ lẻ & từng thửa đất** cho cả 34 tỉnh/thành mà **tuyệt đối không bịa dữ liệu**, doanh nghiệp cần tổ chức đường ống nạp dữ liệu (Ingestion Pipeline) theo 4 lớp tách biệt:

1. **Lớp 1 — Mạng lưới Đường phố, Ngõ, Hẻm, Kiệt toàn quốc (`street_segments`):**
   - **Nguồn mở chính xác nhất:** **OpenStreetMap (Geofabrik Vietnam `.osm.pbf`)** kết hợp **Overture Maps Transportation Theme**. Chứa sẵn hầu hết đường tỉnh, đường phố, ngõ, hẻm, kiệt nhỏ lẻ ở 34 tỉnh/TP cùng hình học `LineString`, `name`, `highway`, `width`.
   - **Chuẩn hóa với Bảng giá đất:** Nối tên đường OSM/Overture với danh mục tuyến đường trong **Quyết định Bảng giá đất UBND tỉnh** (dùng thuật toán Fuzzy Match + kiểm duyệt 1 lần trong Admin Portal) → mỗi đoạn đường mang theo đúng mức giá `VT1–VT4` chính thống!
2. **Lớp 2 — Ranh giới Thửa đất & Số tờ/Số thửa (`parcels`):**
   - **Nguồn chính thống:**
     * Tệp địa chính số từ **Sở Nông nghiệp & Môi trường / Văn phòng Đăng ký đất đai** (`.dgn` MicroStation, `.shp`, `.gpkg`, VILIS / VBDLIS).
     * Các dịch vụ **WFS / GeoJSON / Vector Tiles công khai** từ cổng GIS tỉnh (như TP.HCM, Đà Nẵng, Đồng Nai, Bình Dương cũ, Bà Rịa - Vũng Tàu cũ...).
     * Dữ liệu **trích đo thực tế VN-2000** do người dùng / doanh nghiệp nạp qua công cụ Digitizer (`.dxf`, `.geojson`, OCR Sổ đỏ).
   - **Khi 1 khu vực chưa có lớp ranh thửa công khai:** Vẫn hiển thị chính xác **vệ tinh Google Maps + mạng lưới tên đường/ngõ nhỏ lẻ + ranh phân khu/xã**, đồng thời hiện trạng thái minh bạch `"Chưa đồng bộ lớp ranh thửa địa chính chính thức tại xã/phường này"` + cho phép người dùng tự chấm hoặc nạp tọa độ VN-2000 góc ranh ngay trên đoạn đường đó!
3. **Lớp 3 — Quy hoạch sử dụng đất 2021–2030 & Quy hoạch phân khu 1/2000 (`zoning_polygons`):**
   - Nạp từ Cổng `quyhoach.xaydung.gov.vn` và cổng GIS 34 tỉnh dạng **WMS / XYZ / GeoTIFF đã nắn tọa độ** (lớp raster có thanh trượt độ mờ 0–100%) hoặc **Vector Shapefile/GeoJSON** (để chạy `ST_Intersection` tính chính xác `m²` chồng lấn).
4. **Lớp 4 — Bảng giá đất Nhà nước (`state_land_prices`):**
   - Bóc tách tự động bảng PDF từ Quyết định UBND 34 tỉnh bằng **PyMuPDF / PaddleOCR Table Parser** → đẩy vào hàng đợi duyệt (**Human-in-the-loop Verification**) trong Admin Portal trước khi công bố chính thức.

---

### 3.4. Thiết kế SQL PostGIS Mở rộng cho Bảng `street_segments` & `parcel_street_links`

Để mở rộng trực tiếp [database/schema.sql](../database/schema.sql) hiện tại của **DiaChinhVN Pro** cho bài toán **"gõ tên 1 con đường trong 1 tỉnh → xem tất cả ngõ nhỏ & từng thửa đất dọc tuyến"**, chỉ cần bổ sung 2 bảng chuẩn sau:

```sql
-- 1. Bảng Tuyến đường, Đoạn đường & Ngõ/Hẻm chi tiết cho từng tỉnh (từ OSM/Overture + QĐ Bảng giá)
CREATE TABLE IF NOT EXISTS street_segments (
    segment_id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    province_code        VARCHAR(12) NOT NULL REFERENCES provinces_34(province_code) ON DELETE CASCADE,
    admin_unit_id        UUID REFERENCES admin_units(unit_id) ON DELETE SET NULL,
    street_name          VARCHAR(220) NOT NULL,               -- VD: Đường Bạch Đằng, Kiệt 120 Nguyễn Văn Linh
    segment_label        VARCHAR(220),                        -- VD: Đoạn Lê Duẩn - Nguyễn Văn Linh
    normalized_name      TEXT GENERATED ALWAYS AS (LOWER(unaccent(street_name || ' ' || COALESCE(segment_label, '')))) STORED,
    road_class           VARCHAR(32) NOT NULL,                -- PRIMARY, SECONDARY, RESIDENTIAL, ALLEY, SERVICE
    estimated_width_m    NUMERIC(5, 2),                       -- Bề rộng mặt cắt đường/hẻm (m)
    is_named_in_price_table BOOLEAN NOT NULL DEFAULT FALSE,
    linked_price_id      UUID REFERENCES state_land_prices(price_id) ON DELETE SET NULL,
    geom                 GEOMETRY(LineString, 4326) NOT NULL,
    bbox_min_lng         DOUBLE PRECISION GENERATED ALWAYS AS (ST_XMin(geom)) STORED,
    bbox_min_lat         DOUBLE PRECISION GENERATED ALWAYS AS (ST_YMin(geom)) STORED,
    bbox_max_lng         DOUBLE PRECISION GENERATED ALWAYS AS (ST_XMax(geom)) STORED,
    bbox_max_lat         DOUBLE PRECISION GENERATED ALWAYS AS (ST_YMax(geom)) STORED,
    source_name          VARCHAR(120) NOT NULL DEFAULT 'OpenStreetMap / Overture Maps',
    updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_street_segments_geom ON street_segments USING GIST (geom);
CREATE INDEX idx_street_segments_province ON street_segments (province_code, road_class);
CREATE INDEX idx_street_segments_name_trgm ON street_segments USING GIN (normalized_name gin_trgm_ops);

-- 2. Bảng Liên kết Thửa đất <-> Tuyến đường / Hẻm (Pre-computed Frontage & VT1-VT4)
CREATE TABLE IF NOT EXISTS parcel_street_links (
    parcel_id               UUID NOT NULL REFERENCES parcels(parcel_id) ON DELETE CASCADE,
    segment_id              UUID NOT NULL REFERENCES street_segments(segment_id) ON DELETE CASCADE,
    frontage_length_m       NUMERIC(7, 2) NOT NULL DEFAULT 0, -- Chiều dài mặt tiền tiếp giáp (m)
    effective_alley_width_m NUMERIC(5, 2),                    -- Bề rộng hẻm hẹp nhất dẫn vào thửa (m)
    distance_to_main_road_m NUMERIC(8, 2) NOT NULL DEFAULT 0, -- Khoảng cách đi bộ ra đường có tên trong bảng giá (m)
    frontage_count          SMALLINT NOT NULL DEFAULT 1,      -- 1 mặt tiền, 2 mặt tiền (lô góc)...
    auto_position_tier      VARCHAR(8) CHECK (auto_position_tier IN ('VT1', 'VT2', 'VT3', 'VT4')),
    PRIMARY KEY (parcel_id, segment_id)
);

CREATE INDEX idx_parcel_street_by_segment ON parcel_street_links (segment_id, auto_position_tier, distance_to_main_road_m);
```

---

## 4. Chiến lược 4 Tầng LOD (Level of Detail) cho 1 Tỉnh có 2.000.000+ Thửa Đất

Để người dùng có thể phóng từ **toàn cảnh 1 Tỉnh** xuống tận **từng con hẻm và từng thửa đất 40m²** mượt 60 FPS trên cả điện thoại 4G:

| Tầng Zoom | Quy mô hiển thị | Lớp dữ liệu nạp | Kỹ thuật tối ưu doanh nghiệp |
| :--- | :--- | :--- | :--- |
| **Tầng 1: `Z5 – Z10`** | Toàn quốc / Toàn 1 Tỉnh | Ranh giới 34 tỉnh + Ô lục giác **H3 Res 5–6** (Độ Hot & mật độ dữ liệu) | Đơn giản hóa `ST_SimplifyPreserveTopology(0.005°)` · Payload `< 40KB` |
| **Tầng 2: `Z11 – Z14`** | Xã/Phường & Khu vực | Ranh giới Phường/Xã + **Quy hoạch 1/2000** + Trục đường chính (`PRIMARY/SECONDARY`) | **Martin MVT `.pbf`** dùng cột `geom_simplified_z12` + `ST_Subdivide(256)` |
| **Tầng 3: `Z15 – Z17`** | Tuyến đường & Ngõ/Hẻm | Hiện tên **đường nhánh, ngõ, hẻm/kiệt** + **Ranh thửa đất dạng viền mảnh** (chưa vẽ nhãn cạnh) | Streaming theo lưới Tile **Z16/Z17 `.pbf`** + Hilbert Cluster trên PostGIS |
| **Tầng 4: `Z18 – Z22`** | Từng thửa đất nhỏ lẻ | **Nhãn `Tờ/Thửa + m²`** đặt bằng **Polylabel**, **kích thước từng cạnh (`5.00m`)**, **4+ góc ranh VN-2000**, đường chỉ giới đỏ (`DGT`) | Deck.gl `TextLayer` + `ScatterplotLayer` GPU-accelerated; chỉ render nhãn cạnh cho thửa đang chọn hoặc trong viewport `< 80` thửa |

---

## 5. Lộ trình Tích hợp trực tiếp vào DiaChinhVN Pro

Vì lõi hiện tại của **DiaChinhVN Pro** đã có sẵn:
- Hệ tọa độ VN-2000 Helmert 7 tham số (`< 0.001 m`) cho 34 tỉnh (`gis-engine/diachinh_gis/vn2000.py`)
- Martin Tile Server (`gis-engine/martin/config.yaml`) & PostGIS Schema (`database/schema.sql`)
- MapLibre GL + Deck.gl + 3-Snap Draggable Bottom Sheet (`frontend/src/components/map/DiaChinhMap.tsx`)

Doanh nghiệp chỉ cần triển khai tiếp **4 bước nâng cấp gọn nhẹ** để đạt tầm sản phẩm thương mại quy mô toàn quốc:

1. **Phase 1 — Nạp Mạng lưới Đường & Hẻm 34 Tỉnh (`osm2pgsql` / Overture Maps → `street_segments`):**
   - Dùng `osmium` + `pyosmium` lọc toàn bộ `highway` có tên ở Việt Nam (~450.000 đoạn đường/ngõ) đưa vào `street_segments` trong PostGIS (~15 phút xử lý 1 lần).
   - Bật endpoint `/api/v1/streets/search?province_code=...&q=...` tích hợp ngay vào thanh tìm kiếm nổi của `FloatingMapControls.tsx` → người dùng gõ bất kỳ tên đường/hẻm nào của tỉnh đều bay thẳng tới đúng tuyến đường đó ở Zoom 17!
2. **Phase 2 — Pipeline Nạp Ranh Thửa Địa Chính (`.dgn` / `.shp` / `.gpkg` → PostGIS `parcels` + Martin MVT):**
   - Viết ETL Python (`GDAL ogr2ogr` + `vn2000.py` + `ST_MakeValid` + `ST_MaximumInscribedCircle`) nhập từng tỉnh/phường vào bảng `parcels`, chạy `CLUSTER` theo Geohash/Hilbert và phát trực tiếp qua Martin `.pbf` từ Zoom 15–22.
3. **Phase 3 — Chạy Batch Thuật toán Gắn Thửa ↔ Đường (`parcel_street_links`) & `ST_Subdivide` Overlay:**
   - Tự động tính `frontage_length_m`, `effective_alley_width_m`, `VT1–VT4` và tiền tính toán `parcel_zoning_precomputed` cho toàn bộ thửa đất trong tỉnh đã nạp.
4. **Phase 4 — Đưa lên CDN Edge + AI OCR Geometric Validator:**
   - Đặt Cloudflare CDN phía trước Martin Tile Server (`.pbf` cache 24h, purge theo `province_code` khi Admin cập nhật quy hoạch) và kích hoạt **Geometric Closure Validator** trong `gis-engine/diachinh_gis/ocr_parser.py` để tự kiểm lỗi đọc nhầm số trên ảnh chụp Sổ đỏ.
