export interface LoginRequest {
  username: string;
  password: string;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
}

export interface SessionInfo {
  user_id: string;
  email: string;
  role: string;
}

export interface DeploymentSummary {
  id: string;
  service_name: string;
  status: string;
  image_tag: string;
  replicas: number;
}

// Missing image_tag in frontend payload (Intentional Defect API005)
export interface DeploymentCreatePayload {
  service_name: string;
  replicas?: number;
  memory_mb?: number;
}

export interface DeploymentDetail {
  id: string;
  service_name: string;
  status: string;
  created_at: string;
}

export interface DeploymentListResponse {
  items: DeploymentSummary[];
  total: number;
}

export interface SubscriptionDetail {
  id: number;
  plan: string;
  is_active: boolean;
  renewal_date: string;
}

// Type mismatch: frontend types amount_cents as string, backend expects int (Intentional Defect API006)
export interface PaymentPayload {
  invoice_id: string;
  amount_cents: string;
  payment_method_id: string;
}

export interface PaymentResult {
  receipt_id: string;
  paid: boolean;
}
