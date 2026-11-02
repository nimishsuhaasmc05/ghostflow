from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="Auth Service")

class LoginRequest(BaseModel):
    username: str
    password: str

@app.post("/api/v1/auth/login")
def login(req: LoginRequest):
    return {"token": "sample-token-123"}
