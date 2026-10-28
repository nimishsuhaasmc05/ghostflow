from fastapi import FastAPI
from backend.routers.auth import router as auth_router
from backend.routers.deployments import router as deployments_router
from backend.routers.billing import router as billing_router

app = FastAPI(title="Cloud Platform Portal API", version="1.0.0")

app.include_router(auth_router, prefix="/api/v1")
app.include_router(deployments_router, prefix="/api/v1")
app.include_router(billing_router, prefix="/api/v1")
