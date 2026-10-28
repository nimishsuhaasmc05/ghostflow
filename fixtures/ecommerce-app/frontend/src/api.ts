export interface Category {
  id: number;
  title: string;
  slug: string;
}

export interface Product {
  id: number;
  title: string;
  price_cents: number;
  in_stock: boolean;
  category_id: number;
}

export interface AddToCartRequest {
  product_id: string; // Defect: frontend types product_id as string, backend expects int (API006)
  quantity: number;
}

export interface CartItem {
  id: number;
  product_id: number;
  quantity: number;
  subtotal_cents: number;
}

export interface CartResponse {
  cart_id: string;
  items: CartItem[];
  total_cents: number;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthToken {
  access_token: string;
  token_type: string;
}

// 1. Valid matching contract: GET /api/categories -> NO findings
export async function fetchCategories(): Promise<Category[]> {
  const res = await fetch('/api/categories');
  return res.json() as Promise<Category[]>;
}

// 2. Valid matching contract: POST /api/auth/login -> NO findings
export async function loginUser(payload: LoginRequest): Promise<AuthToken> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<AuthToken>;
}

// 3. Issue: Path parameter name mismatch (productId vs product_id) -> API003
export async function fetchProductById(productId: string): Promise<Product> {
  const res = await fetch(`/api/products/${productId}`);
  return res.json() as Promise<Product>;
}

// 4. Issue: HTTP Method mismatch (frontend POST vs backend PUT) -> API002
export async function addProductToCart(payload: AddToCartRequest): Promise<CartResponse> {
  const res = await fetch('/api/cart/items', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<CartResponse>;
}
