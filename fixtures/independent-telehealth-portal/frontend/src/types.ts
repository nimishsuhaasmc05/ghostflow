export type PatientStatus = 'active' | 'inactive' | 'archived';

// Missing 'dob' required field in frontend payload (Intentional Defect API005)
export interface PatientCreatePayload {
  first_name: string;
  last_name: string;
  allergies?: string[];
  insurance_id?: string;
}

export interface PatientDetail {
  id: string;
  first_name: string;
  last_name: string;
  status: PatientStatus; // TypeScript string literal union
}

// Type mismatch: frontend types urgency as boolean, backend expects 'low' | 'medium' | 'high' (Intentional Defect API006)
export interface ConsultationPayload {
  patient_id: string;
  urgency: boolean;
  notes?: string;
}

export interface ConsultationDetail {
  id: string;
  patient_id: string;
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
}
