import { client } from './client';
import { PatientDetail, PatientCreatePayload } from './types';

export const patientsApi = {
  // Matching clean GET contract with query template
  listPatients: async (limit: number): Promise<PatientDetail[]> => {
    return client.get<PatientDetail[]>(`/api/v1/patients?limit=${limit}`);
  },

  // Defect API003: Parameter name mismatch (patientId vs patient_id)
  getPatient: async (patientId: string): Promise<PatientDetail> => {
    return client.get<PatientDetail>(`/api/v1/patients/${patientId}`);
  },

  // Defect API005: Payload lacks required field 'dob'
  createPatient: async (payload: PatientCreatePayload): Promise<PatientDetail> => {
    return client.post<PatientDetail>('/api/v1/patients', payload);
  },

  // Defect API002: Method mismatch (frontend uses DELETE, backend only declares POST archive)
  archivePatient: async (patient_id: string): Promise<PatientDetail> => {
    return client.delete<PatientDetail>(`/api/v1/patients/${patient_id}`);
  },

  // Defect API001: Missing backend route
  getPatientHistory: async (patient_id: string): Promise<any> => {
    return client.get(`/api/v1/patients/${patient_id}/history`);
  },
};
