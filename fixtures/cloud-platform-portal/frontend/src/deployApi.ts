import { apiClient } from './apiClient';
import {
  DeploymentListResponse,
  DeploymentSummary,
  DeploymentCreatePayload,
  DeploymentDetail,
} from './types';

export const deployApi = {
  // Matching clean GET contract with query parameters
  listDeployments: async (env: string): Promise<DeploymentListResponse> => {
    return apiClient.get<DeploymentListResponse>(`/api/v1/deployments?env=${env}&limit=10`);
  },

  // Defect API005: Payload lacks required field 'image_tag'
  createDeployment: async (data: DeploymentCreatePayload): Promise<DeploymentSummary> => {
    return apiClient.post<DeploymentSummary>('/api/v1/deployments', data);
  },

  // Defect API003: Path parameter name mismatch (deploymentId vs deployment_id)
  getDeployment: async (deploymentId: string): Promise<DeploymentDetail> => {
    return apiClient.get<DeploymentDetail>(`/api/v1/deployments/${deploymentId}`);
  },

  // Defect API002: Method mismatch (frontend uses PUT, backend expects POST)
  rollbackDeployment: async (deployment_id: string, target_revision: number): Promise<DeploymentSummary> => {
    return apiClient.put<DeploymentSummary>(`/api/v1/deployments/${deployment_id}/rollback`, { target_revision });
  },

  // Matching clean DELETE contract
  deleteDeployment: async (deployment_id: string): Promise<{ success: boolean }> => {
    return apiClient.delete<{ success: boolean }>(`/api/v1/deployments/${deployment_id}`);
  },

  // Defect API001: Missing backend route
  validateCanary: async (config: { cluster: string }): Promise<any> => {
    return apiClient.post('/api/v1/deployments/validate-canary', config);
  },

  // Clean unresolved dynamic call (should be ignored, not false positive)
  fetchClusterTelemetry: async (dynamicUrl: string): Promise<any> => {
    const res = await fetch(dynamicUrl);
    return res.json();
  },
};
