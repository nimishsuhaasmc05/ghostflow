export interface RequestOptions {
  headers?: Record<string, string>;
  params?: Record<string, any>;
}

export class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string = "") {
    this.baseUrl = baseUrl;
  }

  async get<T>(url: string, options?: RequestOptions): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`);
    return res.json() as Promise<T>;
  }

  async post<T>(url: string, data?: any, options?: RequestOptions): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return res.json() as Promise<T>;
  }

  async put<T>(url: string, data?: any, options?: RequestOptions): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return res.json() as Promise<T>;
  }

  async delete<T>(url: string, options?: RequestOptions): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, { method: "DELETE" });
    return res.json() as Promise<T>;
  }
}

export const apiClient = new ApiClient();
