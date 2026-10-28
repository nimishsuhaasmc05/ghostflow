import { apiClient } from './apiClient';

export interface OrgResponse {
  id: string;
  name: string;
}

export interface ProjectCreate {
  name: string;
  description?: string;
}

export interface UserCreate {
  userName: string;
  email: string;
}

export interface SettingUpdate {
  key: string;
  value: string;
}

export interface AnalyticsOverview {
  total_views: number;
  active_users: number;
}

export interface WebhookCreate {
  url: string;
}

export interface AlertCreate {
  name: string;
  level: boolean;
}

export interface ProfileResponse {
  username: string;
  email: string;
  avatar_url: string;
}

export interface BillingStatus {
  customer_id: string;
  is_delinquent: boolean;
}

export interface InviteCreate {
  email: string;
  role?: string;
}

export interface SessionResponse {
  session_id: string;
  ip_address: string;
}

// 1. Clean Contract 1: GET /api/v1/orgs/{org_id} -> NO findings
export async function fetchOrg(org_id: string): Promise<OrgResponse> {
  const res = await fetch(`/api/v1/orgs/${org_id}`);
  return res.json() as Promise<OrgResponse>;
}

// 2. Clean Contract 2: POST /api/v1/projects -> NO findings
export async function createProject(payload: ProjectCreate): Promise<ProjectCreate> {
  return apiClient.post<ProjectCreate>('/api/v1/projects', payload);
}

// 3. Clean Contract 3: Query String in GET -> NO findings (verifies query param stripping)
export async function fetchMetrics(): Promise<any> {
  return apiClient.get('/api/v1/metrics?interval=daily');
}

// 4. Clean Contract 4: Pydantic Field Alias -> NO findings (userName matches alias)
export async function createUser(payload: UserCreate): Promise<any> {
  return apiClient.post('/api/v1/users', payload);
}

// 5. Clean Contract 5: @app.api_route -> NO findings
export async function checkHealth(): Promise<any> {
  const res = await fetch('/api/v1/health');
  return res.json();
}

// 6. Clean Contract 6: Union type matching variant -> NO findings (string matches Union[str, int])
export async function updateSetting(payload: SettingUpdate): Promise<any> {
  return apiClient.post('/api/v1/settings', payload);
}

// 7. Clean Contract 7: Cross-file router with subpath -> NO findings
export async function fetchAnalyticsOverview(): Promise<AnalyticsOverview> {
  return apiClient.get<AnalyticsOverview>('/api/v1/analytics/overview');
}

// 8. Broken Defect 1 (API001): Missing backend route
export async function exportCustomReport(): Promise<any> {
  return apiClient.post('/api/v1/reports/custom', { format: 'csv' });
}

// 9. Broken Defect 2 (API002): HTTP method mismatch (PUT vs POST)
export async function archiveProject(projectId: string): Promise<any> {
  return apiClient.put(`/api/v1/projects/${projectId}/archive`);
}

// 10. Broken Defect 3 (API003): Path parameter name mismatch (userSlug vs user_id)
export async function fetchUserBySlug(userSlug: string): Promise<any> {
  const res = await fetch(`/api/v1/users/${userSlug}`);
  return res.json();
}

// 11. Broken Defect 4 (API004): Path parameter type mismatch (string vs int)
export async function fetchTeam(team_id: string): Promise<any> {
  const res = await fetch(`/api/v1/teams/${team_id}`);
  return res.json();
}

// 12. Broken Defect 5 (API005): Missing required request field (secret_token)
export async function registerWebhook(payload: WebhookCreate): Promise<any> {
  return apiClient.post('/api/v1/webhooks', payload);
}

// 13. Broken Defect 6 (API006): Request union type mismatch (boolean vs Union[int, str])
export async function createAlert(payload: AlertCreate): Promise<any> {
  return apiClient.post('/api/v1/alerts', payload);
}

// 14. Broken Defect 7 (API007): Missing expected response field (avatar_url)
export async function fetchProfile(): Promise<ProfileResponse> {
  return apiClient.get<ProfileResponse>('/api/v1/profile');
}

// 15. Broken Defect 8 (API008): Response field type mismatch (boolean vs int)
export async function fetchBillingStatus(): Promise<BillingStatus> {
  return apiClient.get<BillingStatus>('/api/v1/billing');
}

// 16. Broken Defect 9 (API009): Optional vs required request field (role)
export async function sendInvite(payload: InviteCreate): Promise<any> {
  return apiClient.post('/api/v1/invites', payload);
}

// 17. Broken Defect 10 (API009): Nullable response mismatch (ip_address)
export async function fetchCurrentSession(): Promise<SessionResponse> {
  return apiClient.get<SessionResponse>('/api/v1/sessions/current');
}

// 18. Dynamic URL expression (safely ignored, must never be reported as API001)
export async function fetchDynamicReport(reportId: string): Promise<any> {
  return apiClient.get(window.location.origin + `/reports/${reportId}`);
}
