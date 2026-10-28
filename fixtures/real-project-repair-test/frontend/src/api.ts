export interface HealthResponse {
  status: string;
  environment: string;
}

export interface UserProfile {
  id: number;
  name: string;
}

export interface OrderItem {
  product_sku: string;
  quantity: number;
}

// Defect: OrderCreate omits required backend field 'total_cents: number'
export interface OrderCreate {
  customer_id: number;
  items: OrderItem[];
}

export interface OrderResponse {
  order_id: number;
  status: string;
  total_cents: number;
}

// 1. Valid matching contract: GET /api/health
export async function checkHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  return res.json() as Promise<HealthResponse>;
}

// 2. Intentional parameter mismatch:
// - Parameter name mismatch: frontend uses ${userId}, backend route declares {user_id}
// - Parameter type mismatch: frontend passes string, backend expects int
export async function getUserProfile(userId: string): Promise<UserProfile> {
  const res = await fetch(`/api/users/${userId}`);
  return res.json() as Promise<UserProfile>;
}

// 3. Intentional schema defect:
// - Frontend OrderCreate payload is missing required field 'total_cents' (number)
export async function placeOrder(payload: OrderCreate): Promise<OrderResponse> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<OrderResponse>;
}

// 4. Intentional missing backend route:
// - Frontend calls POST /api/invoices, but no such route is registered on the backend
export async function createInvoice(): Promise<unknown> {
  const res = await fetch('/api/invoices', {
    method: 'POST',
  });
  return res.json();
}
