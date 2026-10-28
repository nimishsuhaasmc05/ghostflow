import { apiClient } from './apiClient';
import { SubscriptionDetail, PaymentPayload, PaymentResult } from './types';

export const billingApi = {
  // Defect API004: Path parameter type mismatch (frontend passes string, backend expects int)
  getSubscription: async (subscription_id: string): Promise<SubscriptionDetail> => {
    return apiClient.get<SubscriptionDetail>(`/api/v1/billing/subscriptions/${subscription_id}`);
  },

  // Defect API006: Payload field type mismatch (amount_cents: string vs int)
  payInvoice: async (payload: PaymentPayload): Promise<PaymentResult> => {
    return apiClient.post<PaymentResult>('/api/v1/billing/invoices/pay', payload);
  },

  // Defect API001: Missing backend route
  getSubscriptionUsage: async (subscription_id: string): Promise<any> => {
    return apiClient.get(`/api/v1/billing/subscriptions/${subscription_id}/usage`);
  },
};
