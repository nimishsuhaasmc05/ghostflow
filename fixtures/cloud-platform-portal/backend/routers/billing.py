from typing import List
from fastapi import APIRouter
from backend.models import SubscriptionDetail, PaymentRequest, PaymentResult, Plan

router = APIRouter(prefix="/billing")


@router.get("/subscriptions/{subscription_id}")
def get_subscription(subscription_id: int) -> SubscriptionDetail:
    return SubscriptionDetail(id=subscription_id, plan="enterprise", is_active=True, renewal_date="2027-01-01")


@router.post("/invoices/pay")
def pay_invoice(payload: PaymentRequest) -> PaymentResult:
    return PaymentResult(receipt_id="rec_999", paid=True)


@router.get("/plans")
def list_plans() -> List[Plan]:
    return [Plan(id="pro", name="Pro Plan", price_cents=4900)]
