from typing import Optional, List
from pydantic import BaseModel


class LoginRequest(BaseModel):
    username: str
    password: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class SessionInfo(BaseModel):
    user_id: str
    email: str
    role: str


class DeploymentSummary(BaseModel):
    id: str
    service_name: str
    status: str
    image_tag: str
    replicas: int


class DeploymentCreate(BaseModel):
    service_name: str
    image_tag: str
    replicas: int = 1
    memory_mb: Optional[int] = None


class DeploymentDetail(BaseModel):
    id: str
    service_name: str
    status: str
    created_at: str


class RollbackRequest(BaseModel):
    target_revision: int


class DeleteResponse(BaseModel):
    success: bool


class DeploymentListResponse(BaseModel):
    items: List[DeploymentSummary]
    total: int


class SubscriptionDetail(BaseModel):
    id: int
    plan: str
    is_active: bool
    renewal_date: str


class PaymentRequest(BaseModel):
    invoice_id: str
    amount_cents: int
    payment_method_id: str


class PaymentResult(BaseModel):
    receipt_id: str
    paid: bool


class Plan(BaseModel):
    id: str
    name: str
    price_cents: int
