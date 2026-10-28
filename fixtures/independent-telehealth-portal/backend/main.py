from fastapi import FastAPI, APIRouter
from backend.routers.patients import router as patients_router
from backend.routers.consultations import router as consultations_router

app = FastAPI(title="Telehealth Clinical API", version="2.0.0")

api_v1 = APIRouter(prefix="/api/v1")
api_v1.include_router(patients_router)
api_v1.include_router(consultations_router)

app.include_router(api_v1)
