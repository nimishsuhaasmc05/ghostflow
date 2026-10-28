from __future__ import annotations
from typing import Optional, Union
from fastapi import FastAPI, APIRouter
from pydantic import BaseModel, Field

from routers.analytics import analytics_router

app = FastAPI(title="SaaS Analytics Platform API", version="1.0.0")
v1_router = APIRouter()


# Schemas
class OrgResponse(BaseModel):
    id: str
    name: str


class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = None


class UserCreate(BaseModel):
    user_name: str = Field(..., alias="userName")
    email: str


class SettingUpdate(BaseModel):
    key: str
    value: Union[str, int]


class WebhookCreate(BaseModel):
    url: str
    secret_token: str


class AlertCreate(BaseModel):
    name: str
    level: Union[int, str]


class ProfileResponse(BaseModel):
    username: str
    email: str


class BillingStatus(BaseModel):
    customer_id: str
    is_delinquent: int


class InviteCreate(BaseModel):
    email: str
    role: str


class SessionResponse(BaseModel):
    session_id: str
    ip_address: Optional[str] = None


# 1. Clean Contract 1: GET /api/v1/orgs/{org_id}
@v1_router.get("/orgs/{org_id}", response_model=OrgResponse)
def get_org(org_id: str):
    return OrgResponse(id=org_id, name="Acme Corp")


# 2. Clean Contract 2: POST /api/v1/projects
@v1_router.post("/projects", response_model=ProjectCreate)
def create_project(payload: ProjectCreate):
    return payload


# 3. Clean Contract 3: GET /api/v1/metrics
@v1_router.get("/metrics")
def get_metrics():
    return {"status": "ok"}


# 4. Clean Contract 4: POST /api/v1/users (Field alias "userName")
@v1_router.post("/users")
def create_user(payload: UserCreate):
    return {"user_name": payload.user_name}


# 5. Clean Contract 5: @app.api_route GET /api/v1/health
@app.api_route("/api/v1/health", methods=["GET"])
def health_check():
    return {"status": "healthy"}


# 6. Clean Contract 6: POST /api/v1/settings (Union[str, int])
@v1_router.post("/settings")
def update_setting(payload: SettingUpdate):
    return {"key": payload.key}


# 7. Clean Contract 7: Subrouter inclusion from routers.analytics
v1_router.include_router(analytics_router)


# 8. Clean Contract 8: Unrelated backend route
@v1_router.get("/internal/worker-heartbeat")
def worker_heartbeat():
    return {"alive": True}


# 9. Defect 2 (API002): Backend handles POST, frontend calls PUT
@v1_router.post("/projects/{project_id}/archive")
def archive_project(project_id: str):
    return {"archived": True}


# 10. Defect 3 (API003): Backend expects user_id, frontend calls userSlug
@v1_router.get("/users/{user_id}")
def get_user_by_id(user_id: str):
    return {"user_id": user_id}


# 11. Defect 4 (API004): Backend expects int, frontend passes string
@v1_router.get("/teams/{team_id}")
def get_team_by_id(team_id: int):
    return {"team_id": team_id}


# 12. Defect 5 (API005): Backend requires secret_token, frontend omits it
@v1_router.post("/webhooks")
def register_webhook(payload: WebhookCreate):
    return {"url": payload.url}


# 13. Defect 6 (API006): Backend expects Union[int, str], frontend sends boolean
@v1_router.post("/alerts")
def create_alert(payload: AlertCreate):
    return {"name": payload.name}


# 14. Defect 7 (API007): Frontend expects avatar_url, backend response model lacks it
@v1_router.get("/profile", response_model=ProfileResponse)
def get_profile():
    return ProfileResponse(username="john_doe", email="john@example.com")


# 15. Defect 8 (API008): Frontend expects boolean is_delinquent, backend returns int
@v1_router.get("/billing", response_model=BillingStatus)
def get_billing_status():
    return BillingStatus(customer_id="cust_1", is_delinquent=0)


# 16. Defect 9 (API009): Frontend marks role optional, backend requires role: str
@v1_router.post("/invites")
def send_invite(payload: InviteCreate):
    return {"email": payload.email}


# 17. Defect 10 (API009): Frontend expects non-null ip_address, backend returns Optional[str] = None
@v1_router.get("/sessions/current", response_model=SessionResponse)
def get_current_session():
    return SessionResponse(session_id="sess_123", ip_address=None)


# 18. Defect 11 (API010): Duplicate route handlers
@v1_router.get("/audit-logs")
def get_audit_logs_primary():
    return []


@v1_router.get("/audit-logs")
def get_audit_logs_duplicate():
    return []


app.include_router(v1_router, prefix="/api/v1")
