import { apiClient } from './apiClient';
import { LoginRequest, TokenResponse, SessionInfo } from './types';

export const authApi = {
  // Matching clean POST contract
  login: async (credentials: LoginRequest): Promise<TokenResponse> => {
    return apiClient.post<TokenResponse>('/api/v1/auth/login', credentials);
  },

  // Matching clean GET contract
  getSession: async (): Promise<SessionInfo> => {
    return apiClient.get<SessionInfo>('/api/v1/auth/session');
  },
};
