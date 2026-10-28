from typing import Optional, List, Literal
from pydantic import BaseModel, Field


class PatientCreate(BaseModel):
    first_name: str
    last_name: str
    dob: str
    allergies: List[str] = Field(default_factory=list)
    insurance_id: Optional[str] = None


class PatientDetail(BaseModel):
    id: str
    first_name: str
    last_name: str
    status: Literal["active", "inactive", "archived"]


class ConsultationCreate(BaseModel):
    patient_id: str
    urgency: Literal["low", "medium", "high"]
    notes: Optional[str] = None


class ConsultationDetail(BaseModel):
    id: str
    patient_id: str
    status: Literal["scheduled", "in_progress", "completed", "cancelled"]


class ProviderSummary(BaseModel):
    npi: str
    full_name: str
    specialty: str
