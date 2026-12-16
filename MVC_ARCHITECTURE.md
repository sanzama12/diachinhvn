# Kiến trúc MVC (Model – View – Controller + Service Layer) — DiaChinhVN Pro

Dự án **DiaChinhVN Pro** được tổ chức đồng bộ theo chuẩn **Modern Enterprise MVC + Service/Repository Layer** ở cả hai phía **Backend (FastAPI + Python)** và **Frontend (Next.js 15 + TypeScript)**, đảm bảo tách biệt trách nhiệm rõ ràng (**Separation of Concerns**), dễ bảo trì, dễ mở rộng và dễ kiểm thử.

---

## 1. Luồng xử lý Request theo chuẩn MVC

```mermaid
flowchart TD
    Client["Client Browser / Frontend View (views/*)"] --> FE_Ctrl["Frontend Controller (controllers/api & workspace)"]
    FE_Ctrl --> FE_Model["Frontend Model Store (models/auth & map stores)"]
    FE_Ctrl -->|HTTP JSON + JWT| MW["Backend Middlewares (CORS, X-Request-ID, Server-Timing, JWT/RBAC)"]
    MW --> Router["Declarative Routes (routes/v1/*)"]
    Router --> Ctrl["Skinny Controllers (controllers/*)"]
    Ctrl --> DTO["DTO Validators (dtos/* — Pydantic v2)"]
    Ctrl --> Svc["Pure Business Services (services/*)"]
    Svc --> GIS["GIS Spatial Engine (gis-engine/diachinh_gis)"]
    Svc --> Repo["Repository Layer (repositories/diachinh_repository.py)"]
    Repo --> Model["Domain Models (models/*)"]
    Repo --> DB[("PostgreSQL 16 + PostGIS / SQLite WAL")]
    Ctrl --> View["API View Presenter (views/json_view.py)"]
    Svc -.->|AppError Domain Exception| ErrMW["Global Error Middleware (middlewares/error_middleware.py)"]
    ErrMW --> View
    View -->|Standardized JSON Envelope| FE_Ctrl
```

---

## 2. Cấu trúc MVC Backend (`backend/app/`)

| Tầng MVC | Thư mục | Trách nhiệm chính | Quy tắc bắt buộc |
| :--- | :--- | :--- | :--- |
| **Config** | `backend/app/config/` | Biến môi trường (`settings.py`), bộ nhớ đệm RAM TTL (`cache.py`). | Không chứa nghiệp vụ hay SQL. |
| **Model** | `backend/app/models/` | Thực thể miền, hằng số nghiệp vụ (`user_model.py`, `province_model.py`, `gis_model.py`, `market_model.py`, `history_model.py`). | Không phụ thuộc FastAPI/HTTP hay UI. |
| **Repository** | `backend/app/repositories/` | Truy cập dữ liệu SQLite/PostGIS (`diachinh_repository.py`). | Chỉ thực hiện truy vấn & lưu trữ dữ liệu. |
| **DTO / Validator** | `backend/app/dtos/` | Kiểm tra dữ liệu đầu vào bằng Pydantic v2 (`auth_dto.py`, `gis_dto.py`, `admin_dto.py`, `market_legal_dto.py`, `history_dto.py`). | Không chứa logic nghiệp vụ hay truy vấn DB. |
| **Service** | `backend/app/services/` | Toàn bộ nghiệp vụ thuần: Auth, Admin, 34 Tỉnh, GIS/VN-2000, Quy hoạch RAM O(1), Quy hoạch Đa nguồn 5 nguồn, Micro-Explore đường & lô, Giá đất/Độ Hot, Pháp lý RAG, Lịch sử vị trí. | Ném lỗi miền (`AppError`, `NotFoundError`, `ForbiddenError`…), **không** dùng `HTTPException`. |
| **Controller** | `backend/app/controllers/` | **Skinny Controllers** (`auth`, `province`, `gis`, `planning`, `market_legal`, `history`, `admin`): nhận tham số → gọi Service → trả qua `JsonView`. | Tối đa 5–20 dòng/action, không chứa SQL hay toán học GIS. |
| **View (Presenter)** | `backend/app/views/` | Định dạng chuẩn hóa JSON (`{success, data, meta}`, `{success, error}`) & gắn header `Server-Timing`, `X-Planning-Alert`, `Cache-Control` (`json_view.py`). | Không chứa logic tính toán nghiệp vụ. |
| **Routes** | `backend/app/routes/v1/` | Khai báo tập trung toàn bộ endpoint `/api/v1/*` và gắn middleware phân quyền RBAC/Feature Flag. | Một nguồn chân lý duy nhất (Single Source of Truth) cho định tuyến. |
| **Middlewares** | `backend/app/middlewares/` | Xác thực JWT & Feature Flag (`auth_middleware.py`), đo hiệu năng (`observability_middleware.py`), bắt lỗi tập trung (`error_middleware.py`). | Xử lý xuyên suốt (Cross-Cutting Concerns). |
| **Utils** | `backend/app/utils/` | Lỗi miền chuẩn hóa (`errors.py`) & mã hóa mật khẩu PBKDF2-SHA256 (`hashing.py`). | Tiện ích thuần, không trạng thái. |

```text
backend/app/
├── main.py                              # Bootstrap FastAPI MVC (create_app)
├── config/
│   ├── settings.py
│   └── cache.py
├── models/
│   ├── user_model.py
│   ├── province_model.py
│   ├── gis_model.py
│   ├── market_model.py
│   └── history_model.py
├── repositories/
│   └── diachinh_repository.py
├── dtos/
│   ├── auth_dto.py
│   ├── gis_dto.py
│   ├── market_legal_dto.py
│   ├── history_dto.py
│   └── admin_dto.py
├── services/
│   ├── auth_service.py
│   ├── admin_service.py
│   ├── province_service.py
│   ├── admin_divisions_service.py
│   ├── gis_service.py
│   ├── fast_planning_service.py
│   ├── multi_source_planning_service.py
│   ├── micro_explore_service.py
│   ├── market_legal_service.py
│   ├── legal_rag_service.py
│   └── history_service.py
├── controllers/
│   ├── auth_controller.py
│   ├── province_controller.py
│   ├── gis_controller.py
│   ├── planning_controller.py
│   ├── market_legal_controller.py
│   ├── history_controller.py
│   └── admin_controller.py
├── views/
│   └── json_view.py
├── routes/v1/
│   ├── auth_routes.py
│   ├── province_routes.py
│   ├── gis_routes.py
│   ├── market_legal_routes.py
│   ├── history_routes.py
│   └── admin_routes.py
├── middlewares/
│   ├── auth_middleware.py
│   ├── observability_middleware.py
│   └── error_middleware.py
└── utils/
    ├── errors.py
    └── hashing.py
```

---

## 3. Cấu trúc MVC Frontend (`frontend/src/`)

```text
frontend/src/
├── app/                                 # Next.js App Router (khung route mỏng gọi Views)
│   ├── layout.tsx
│   ├── page.tsx                         # -> AuthGateView
│   └── workspace/page.tsx               # -> AppShellView / PendingApprovalView
├── models/                              # [M] Model Layer: Hợp đồng dữ liệu, Danh mục 34 tỉnh & TT08, Store trạng thái
│   ├── domain.model.ts
│   ├── province.model.ts
│   ├── land-use.model.ts
│   ├── auth.store.ts
│   └── map.store.ts
├── controllers/                         # [C] Controller Layer: Điều phối REST API, Toán học VN-2000 & Action Workspace
│   ├── api.controller.ts
│   ├── gis-math.controller.ts
│   └── workspace.controller.ts
└── views/                               # [V] View Layer: Giao diện hiển thị Light Cabin (Map, Inspector, Digitizer, Admin)
    ├── Providers.tsx
    ├── shared/PrimitivesView.tsx
    ├── auth/
    │   ├── AuthGateView.tsx
    │   └── PendingApprovalView.tsx
    ├── shell/
    │   ├── AppShellView.tsx
    │   ├── TopCommandBarView.tsx
    │   └── DraggableBottomSheetView.tsx
    ├── map/
    │   ├── DiaChinhMapView.tsx
    │   ├── FloatingMapControlsView.tsx
    │   ├── ParcelInspectorView.tsx
    │   ├── PlanningAlertHUDView.tsx
    │   └── AdminDivisionsNavigatorView.tsx
    ├── digitizer/ParcelDigitizerView.tsx
    ├── market/LandPriceHeatView.tsx
    ├── legal/LegalPrescreenView.tsx
    └── admin/AdminPortalView.tsx
```

---

## 4. Các Nguyên tắc Vàng MVC đang áp dụng
1. **Skinny Controllers**: Mỗi action trong `backend/app/controllers/` chỉ làm đúng 3 việc: nhận đầu vào đã validate (DTO) → gọi Service → xuất qua `JsonView`.
2. **Pure Services & Standardized Domain Errors**: Toàn bộ quy tắc nghiệp vụ, Zero-Hallucination Policy, chuyển đổi VN-2000 và truy vấn 5 nguồn quy hoạch nằm gọn trong `services/`; lỗi nghiệp vụ ném `AppError` để `error_middleware.py` ánh xạ nhất quán sang HTTP status code.
3. **Single Source of Truth Routing**: Mọi URL API `/api/v1/*` được gom tập trung duy nhất tại `routes/v1/`.
4. **Decoupled Views**: Cả `backend/app/views/json_view.py` lẫn `frontend/src/views/` đều chỉ lo trình bày dữ liệu đã chuẩn bị sẵn, không trộn truy vấn CSDL hay tính toán phức tạp.
