from typing import List
from fastapi import APIRouter, Query
from backend.models import PatientCreate, PatientDetail, ProviderSummary

router = APIRouter(prefix="/patients")


@router.get("")
def list_patients(limit: int = Query(default=20)) -> List[PatientDetail]:
    return []


@router.get("/{patient_id}")
def get_patient(patient_id: str) -> PatientDetail:
    return PatientDetail(id=patient_id, first_name="Jane", last_name="Doe", status="active")


@router.post("")
def create_patient(payload: PatientCreate) -> PatientDetail:
    return PatientDetail(id="pat_123", first_name=payload.first_name, last_name=payload.last_name, status="active")


@router.post("/{patient_id}/archive")
def archive_patient(patient_id: str) -> PatientDetail:
    return PatientDetail(id=patient_id, first_name="Jane", last_name="Doe", status="archived")


@router.get("/directory/providers")
def get_providers() -> List[ProviderSummary]:
    return [ProviderSummary(npi="1234567890", full_name="Dr. Smith", specialty="Cardiology")]
