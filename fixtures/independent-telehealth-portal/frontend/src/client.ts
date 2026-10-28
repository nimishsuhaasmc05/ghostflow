export const client = {
  get: async <T>(url: string): Promise<T> => {
    const res = await fetch(url, { method: 'GET' });
    return res.json() as Promise<T>;
  },
  post: async <T>(url: string, body?: any): Promise<T> => {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return res.json() as Promise<T>;
  },
  delete: async <T>(url: string): Promise<T> => {
    const res = await fetch(url, { method: 'DELETE' });
    return res.json() as Promise<T>;
  },
};
