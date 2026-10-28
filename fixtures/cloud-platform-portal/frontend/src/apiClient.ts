export interface ClientConfig {
  baseUrl?: string;
}

export class ApiClient {
  private baseUrl: string;

  constructor(config: ClientConfig = {}) {
    this.baseUrl = config.baseUrl || '';
  }

  async get<T>(url: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, { method: 'GET' });
    return res.json() as Promise<T>;
  }

  async post<T>(url: string, body?: any): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.json() as Promise<T>;
  }

  async put<T>(url: string, body?: any): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.json() as Promise<T>;
  }

  async delete<T>(url: string): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, { method: 'DELETE' });
    return res.json() as Promise<T>;
  }
}

export const apiClient = new ApiClient();
