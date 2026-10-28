// DevOps Incident & Alert Management Portal API Client

// --- Schema Definitions ---

export interface SystemStatus {
  status: string;
  region: string;
}

export interface AckRequest {
  note: string;
}

export interface AckResponse {
  acknowledged: boolean;
}

export interface SilenceResponse {
  status: string;
}

export interface MetricData {
  service_name: string;
  cpu_percent: number;
}

// Intentional Defect: threshold is typed as string, but backend expects float
export interface AlertRuleCreate {
  name: string;
  threshold: string;
}

export interface AlertRuleResponse {
  id: string;
  name: string;
}

// --- API Calls ---

// 1. Valid Contract 1: GET /api/system/status
export async function getSystemStatus(): Promise<SystemStatus> {
  const res = await fetch('/api/system/status');
  return res.json() as Promise<SystemStatus>;
}

// 2. Valid Contract 2: POST /api/incidents/{incident_id}/ack
export async function acknowledgeIncident(
  incident_id: string,
  payload: AckRequest
): Promise<AckResponse> {
  const res = await fetch(`/api/incidents/${incident_id}/ack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<AckResponse>;
}

// 3. Intentional Defect: Missing backend endpoint (API001)
// Backend has no route declared for /api/reports/export
export async function exportIncidentReport(): Promise<unknown> {
  const res = await fetch('/api/reports/export', {
    method: 'POST',
  });
  return res.json();
}

// 4. Intentional Defect: HTTP method mismatch (API002)
// Frontend sends PUT, but backend declares POST
export async function silenceService(): Promise<SilenceResponse> {
  const res = await fetch('/api/services/silence', {
    method: 'PUT',
  });
  return res.json() as Promise<SilenceResponse>;
}

// 5. Intentional Defect: Path parameter name mismatch (API003)
// Frontend uses ${serviceName}, backend declares {service_name}
export async function getServiceMetrics(serviceName: string): Promise<MetricData> {
  const res = await fetch(`/api/metrics/${serviceName}`);
  return res.json() as Promise<MetricData>;
}

// 6. Intentional Defect: Request schema field type mismatch (API006)
// AlertRuleCreate sends threshold as string, backend expects float
export async function createAlertRule(payload: AlertRuleCreate): Promise<AlertRuleResponse> {
  const res = await fetch('/api/alerts/rules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<AlertRuleResponse>;
}
