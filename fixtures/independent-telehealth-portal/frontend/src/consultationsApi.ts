import { client } from './client';
import { ConsultationDetail, ConsultationPayload } from './types';

export const consultationsApi = {
  // Defect API006: Payload field type mismatch (urgency boolean vs Literal['low', 'medium', 'high'])
  scheduleConsultation: async (payload: ConsultationPayload): Promise<ConsultationDetail> => {
    return client.post<ConsultationDetail>('/api/v1/consultations', payload);
  },

  // Defect API001: Missing backend route
  prescribeMedication: async (consultation_id: string, medication_name: string): Promise<any> => {
    return client.post(`/api/v1/consultations/${consultation_id}/prescriptions`, { medication_name });
  },

  // Unresolved dynamic WebRTC endpoint (Clean, ignored)
  connectSfuSession: async (dynamicUrl: string): Promise<any> => {
    const res = await fetch(dynamicUrl);
    return res.json();
  },
};
