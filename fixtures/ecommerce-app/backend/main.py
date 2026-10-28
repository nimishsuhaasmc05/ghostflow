from __future__ import annotations
from fastapi import FastAPI
from pydantic import BaseModel, Field

app = FastAPI(title="E-Commerce Store API", version="1.0.0")


class Category(BaseModel):
    id: int
    title: str
    slug: str


class Product(BaseModel):
    id: int
    title: str
    price_cents: int
    in_stock: bool
    category_id: int


class AddToCartRequest(BaseModel):
    product_id: int
    quantity: int
    customer_notes: str = ""


class CartItem(BaseModel):
    id: int
    product_id: int
    quantity: int
    subtotal_cents: int


class CartResponse(BaseModel):
    cart_id: str
    items: list[CartItem]
    total_cents: int


class LoginRequest(BaseModel):
    email: str
    password: str


class AuthToken(BaseModel):
    access_token: str
    token_type: str


# 1. Matching valid contract: /api/categories
@app.get("/api/categories", response_model=list[Category])
def get_categories():
    return [Category(id=1, title="Electronics", slug="electronics")]


# 2. Matching valid contract: /api/auth/login
@app.post("/api/auth/login", response_model=AuthToken)
def login(payload: LoginRequest):
    return AuthToken(access_token="jwt_secret_token", token_type="bearer")


# 3. Path parameter name mismatch: expects product_id, frontend calls with productId
@app.get("/api/products/{product_id}", response_model=Product)
def get_product(product_id: int):
    return Product(id=product_id, title="Laptop", price_cents=99900, in_stock=True, category_id=1)


# 4. Method mismatch: Backend declares PUT /api/cart/items, frontend calls with POST
@app.put("/api/cart/items", response_model=CartResponse)
def update_cart_item(payload: AddToCartRequest):
    return CartResponse(
        cart_id="c_123",
        items=[CartItem(id=1, product_id=payload.product_id, quantity=payload.quantity, subtotal_cents=1999)],
        total_cents=1999,
    )
