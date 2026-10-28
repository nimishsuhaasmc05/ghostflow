from fastapi import APIRouter
from backend.models import LoginRequest, TokenResponse, SessionInfo

router = APIRouter(prefix="/auth")


@router.post("/login")
def login(payload: LoginRequest) -> TokenResponse:
    return TokenResponse(access_token="tok_123")


@router.get("/session")
def get_session() -> SessionInfo:
    return SessionInfo(user_id="usr_01", email="dev@cloud.internal", role="admin")
