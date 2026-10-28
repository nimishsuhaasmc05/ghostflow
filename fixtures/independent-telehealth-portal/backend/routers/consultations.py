from fastapi import APIRouter
from backend.models import ConsultationCreate, ConsultationDetail

router = APIRouter(prefix="/consultations")


@router.post("")
def schedule_consultation(payload: ConsultationCreate) -> ConsultationDetail:
    return ConsultationDetail(id="con_101", patient_id=payload.patient_id, status="scheduled")
