"""Authentication Request DTOs."""

from __future__ import annotations

from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=140)
    email: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=24)
    organization: str | None = Field(default=None, max_length=180)
    password: str = Field(..., min_length=6, max_length=128)


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=3, max_length=160, description="Email hoặc Số điện thoại")
    password: str = Field(..., min_length=1, max_length=128)
