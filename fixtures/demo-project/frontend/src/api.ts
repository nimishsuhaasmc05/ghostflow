export interface UserOut {
  id: number;
  name: string;
}

export interface CreateOrderRequest {
  customer_name: string;
  // Intentional demo defect (API005): missing required backend fields total_cents and items!
}

export interface OrderOut {
  id: number;
  customer_name: string;
  total_cents: number;
  status: string;
}

export interface HealthOut {
  status: string;
  version: string;
}

// Problem 1 (API003): Intentional parameter name mismatch (userId vs user_id)
export async function getUser(userId: number) {
  return fetch(`/api/users/${userId}`);
}

// Problem 2 (API001): Intentional missing backend route
export async function createInvoice() {
  return fetch('/api/invoices', { method: 'POST' });
}

// Problem 3 (API005): Intentional request schema defect - missing required fields total_cents and items
export async function createOrder(payload: CreateOrderRequest): Promise<OrderOut> {
  const res = await fetch('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<OrderOut>;
}

// Valid contract (Produces NO findings!)
export async function getHealth(): Promise<HealthOut> {
  const res = await fetch('/api/health');
  return res.json() as Promise<HealthOut>;
}
