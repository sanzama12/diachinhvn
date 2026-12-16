# DiaChinhVN Pro — Nền tảng PropTech & Địa chính Quốc gia Việt Nam

Nền tảng web PropTech – Địa chính phủ toàn quốc **34 Tỉnh/Thành phố Việt Nam sau sắp xếp hành chính (Nghị quyết 202/2025/QH15)**, tích hợp bản đồ vệ tinh Google Maps trên lõi WebGL (**MapLibre GL JS + Deck.gl**), chuyển đổi tọa độ **VN-2000 ↔ WGS-84 chuẩn Helmert 7 tham số (Quyết định 05/2007/QĐ-BTNMT)** với sai số kiểm chứng `< 0.001 m` (`< 0.01 m`), bảng mã màu quy hoạch theo **Thông tư 08/2024/TT-BTNMT**, sàng lọc pháp lý **Luật Đất đai 2024 & Nghị định 101/2024/NĐ-CP** và cơ chế phân quyền tập trung **Admin Portal + 5 Feature Flags thời gian thực**.

---

## Kiến trúc Thư mục (Chuẩn MVC + Service/Repository Layer)

Chi tiết sơ đồ luồng xử lý và quy ước tách tầng xem tại [MVC_ARCHITECTURE.md](./MVC_ARCHITECTURE.md).

```text
.
├── MVC_ARCHITECTURE.md          # Sơ đồ kiến trúc MVC Backend + Frontend & luồng dữ liệu
├── database/
│   ├── schema.sql               # PostgreSQL 16 + PostGIS 3.4 schema (GIST, H3, Quadkey, pg_trgm, ST_Intersection)
│   └── seed_34_provinces.sql    # 34 Tỉnh/TP (NQ 202/2025), TT 08/2024 RGB/HEX, Quyết định bảng giá đã kiểm chứng
├── gis-engine/
│   ├── diachinh_gis/
│   │   ├── vn2000.py            # Krüger 6th-order TM + Helmert 7 tham số QĐ 05/2007 (3° & 6°)
│   │   ├── provinces_34.py      # Kinh tuyến trục 34 tỉnh/TP + hồ sơ cũ trước 01/07/2025
│   │   ├── land_use_tt08.py     # Từ điển 29 mã loại đất & RGB/HEX Phụ lục II & V TT 08/2024/TT-BTNMT
│   │   ├── enterprise_gis.py    # Polylabel, VT1–VT4, Fuzzy Vietnamese Trigram, Viewport Quantization
│   │   ├── spatial_index.py     # Quadkey L5–L22, H3 Hex Index, Dynamic Douglas-Peucker
│   │   ├── overlay.py           # Spatial Overlay Engine (tính m² & % chồng lấn từng loại đất)
│   │   ├── ocr_parser.py        # Parser bảng tọa độ VN-2000, DXF, GeoJSON & PaddleOCR adapter
│   │   └── tile_pipeline.py     # Tippecanoe & PostGIS ST_AsMVT generator
│   ├── martin/config.yaml       # Martin Vector Tile Server (.pbf) cho zoning_polygons & parcels
│   └── tests/test_vn2000_accuracy.py
├── backend/                     # FastAPI theo chuẩn Modern Enterprise MVC + Service Layer
│   ├── app/
│   │   ├── main.py              # MVC Application Bootstrap (CORS, Middlewares, Routes v1)
│   │   ├── config/              # Settings & RAM Spatial TTL Cache
│   │   ├── models/              # Domain Models (User, Province, GIS, Market, History)
│   │   ├── repositories/        # Data Access Layer (SQLite WAL / PostGIS mirror)
│   │   ├── dtos/                # Pydantic v2 Request Validators theo từng phân hệ
│   │   ├── services/            # Pure Business Logic (Auth, Admin, Provinces, GIS, Multi-Source Planning, Legal RAG, History)
│   │   ├── controllers/         # Skinny Controllers (parse -> call service -> render JsonView)
│   │   ├── views/               # API Presentation Layer (JsonView envelope & headers)
│   │   ├── routes/v1/           # Single Source of Truth định tuyến /api/v1/*
│   │   ├── middlewares/         # JWT/RBAC Feature Flag Guards, Observability & Global Error Handler
│   │   └── utils/               # Domain AppErrors & PBKDF2-SHA256 Hashing
│   └── tests/test_api.py        # Bộ test tích hợp RBAC, Feature Flags, Zero-Hallucination, Fast Planning & History
├── frontend/src/                # Next.js 15 TypeScript theo chuẩn Frontend MVC
│   ├── app/                     # Next.js App Router (thin entry shells)
│   ├── models/                  # Domain types, 34 Provinces, TT08 Catalog, Zustand Auth & Map Stores
│   ├── controllers/             # REST API Controller, VN-2000 Math Controller, Workspace Controller
│   └── views/                   # Light Cabin UI Views (auth, shell, map, digitizer, market, legal, admin, shared)
└── docker-compose.yml           # PostGIS 16 + Redis 7 + Martin Tile Server + FastAPI + Next.js
```

---

## Nguyên tắc Dữ liệu Chính xác (Zero-Hallucination Policy)

1. Mọi bản ghi Bảng giá đất, Quy hoạch hoặc Chỉ số Độ Hot đều bắt buộc có metadata: `source_agency`, `legal_document`, `effective_date`, `official_url`.
2. Đối với các địa bàn chưa nạp nguồn công khai chính thức (WMS/XYZ/GeoJSON/Quyết định bảng giá), hệ thống **tuyệt đối không tạo dữ liệu giả** — thay vào đó hiển thị rõ trạng thái **"Chưa đồng bộ dữ liệu nguồn chính thức tại vị trí này"** kèm nút mở Cổng Quy hoạch tỉnh / `quyhoach.xaydung.gov.vn` và nút nạp lớp WMS/GeoJSON/DXF thực tế.
3. Toàn bộ màn hình tra cứu gắn tuyên bố miễn trừ trách nhiệm khuyến nghị đối chiếu hồ sơ gốc tại Văn phòng Đăng ký đất đai.

---

## Chạy nhanh (Quick Start)

### 1. Kiểm thử độ chính xác tọa độ VN-2000 (< 0.01m) & API Backend
```powershell
backend\.venv\Scripts\python.exe gis-engine\tests\test_vn2000_accuracy.py
backend\.venv\Scripts\python.exe backend\tests\test_api.py
```

### 2. Chạy Backend FastAPI (Port 8000)
```powershell
$env:PYTHONPATH="gis-engine;backend"
backend\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload
```

### 3. Chạy Frontend Next.js 15 (Port 3000)
```powershell
cd frontend
npm install
npm run dev
```

### 4. Triển khai đầy đủ PostGIS 16 + Redis + Martin Tile Server bằng Docker
```powershell
docker compose up --build
```

---

## Tài khoản Kiểm thử RBAC & Feature Flags Mặc định

| Vai trò | Tài khoản | Mật khẩu | Trạng thái & Quyền |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin@diachinhvn.vn` | `Admin@2026` | `APPROVED` · Toàn quyền 5/5 Feature Flags + Admin Portal |
| **Chuyên viên (Demo Locked)** | `chuyenvien@diachinhvn.vn` | `User@2026` | `APPROVED` · Mở `Giá đất`, `Quy hoạch`, `VN-2000`; Khóa `Độ Hot`, `Pháp lý` |
| **Người dùng mới (Demo Pending)** | `moi@diachinhvn.vn` | `Pending@2026` | `PENDING_APPROVAL` · Chờ Admin phê duyệt |
