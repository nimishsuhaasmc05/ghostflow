from __future__ import annotations
from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="GhostFlow Demo API", version="0.2.0")


class UserOut(BaseModel):
    id: int
    name: str


class OrderItem(BaseModel):
    sku: str
    quantity: int


class OrderCreate(BaseModel):
    customer_name: str
    total_cents: int
    items: list[OrderItem]


class OrderOut(BaseModel):
    id: int
    customer_name: str
    total_cents: int
    status: str


class HealthOut(BaseModel):
    status: str
    version: str


@app.get("/api/users/{user_id}", response_model=UserOut)
def get_user(user_id: int):
    return UserOut(id=user_id, name="Demo User")


@app.post("/api/orders", response_model=OrderOut)
def create_order(payload: OrderCreate):
    return OrderOut(
        id=101,
        customer_name=payload.customer_name,
        total_cents=payload.total_cents,
        status="confirmed",
    )


# Valid matching contract: produces NO findings when called by matching frontend
@app.get("/api/health", response_model=HealthOut)
def get_health():
    return HealthOut(status="ok", version="0.2.0")
