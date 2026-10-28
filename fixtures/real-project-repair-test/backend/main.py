from __future__ import annotations
from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Real Project Test Target API", version="1.0.0")


class HealthResponse(BaseModel):
    status: str
    environment: str


class UserProfile(BaseModel):
    id: int
    name: str


class OrderItem(BaseModel):
    product_sku: str
    quantity: int


class OrderCreate(BaseModel):
    customer_id: int
    total_cents: int
    items: list[OrderItem]


class OrderResponse(BaseModel):
    order_id: int
    status: str
    total_cents: int


# 1. Valid contract: GET /api/health
@app.get("/api/health", response_model=HealthResponse)
def get_health():
    return HealthResponse(status="healthy", environment="test")


# 2. Path parameter mismatch target: GET /api/users/{user_id}
# Backend declares integer path parameter 'user_id'
@app.get("/api/users/{user_id}", response_model=UserProfile)
def get_user_profile(user_id: int):
    return UserProfile(id=user_id, name="Test User")


# 3. Payload defect target: POST /api/orders
# Backend requires total_cents: int and items: list[OrderItem]
@app.post("/api/orders", response_model=OrderResponse)
def place_order(payload: OrderCreate):
    return OrderResponse(
        order_id=5001,
        status="created",
        total_cents=payload.total_cents,
    )

# Note: There is intentionally no route handler for /api/invoices

# UNRELATED USER EDIT: developer added custom logging
