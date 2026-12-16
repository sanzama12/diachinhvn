"""API v1 Router Aggregator (Single Source of Truth for all /api/v1 endpoints)."""

from fastapi import APIRouter

from .admin_routes import router as admin_router
from .auth_routes import router as auth_router
from .gis_routes import router as gis_router
from .history_routes import router as history_router
from .market_legal_routes import router as market_legal_router
from .province_routes import router as province_router

api_v1_router = APIRouter()
api_v1_router.include_router(auth_router)
api_v1_router.include_router(province_router)
api_v1_router.include_router(gis_router)
api_v1_router.include_router(market_legal_router)
api_v1_router.include_router(history_router)
api_v1_router.include_router(admin_router)

__all__ = ["api_v1_router"]
