import React from 'react';
import { Card, missingWidget } from './components/Card';
import { formatCurrency } from './clean_utils';
import { format } from 'date-fns';

export function App() {
  const analyticsKey = import.meta.env.VITE_ANALYTICS_KEY;
  const socket = new WebSocket('/ws/notifications');

  // FE004: literal quotes containing {userId} instead of template literal
  const loadUser = () => fetch('/api/users/{userId}');

  // API002: method mismatch (frontend calls POST, backend defines GET)
  const loadOrders = () => fetch('/api/orders', { method: 'POST' });

  // INT001: base path prefix drift (frontend calls /api/v1/products, backend has /products)
  const loadProducts = () => fetch('/api/v1/products', { method: 'GET' });

  // API011: query param mismatch (backend requires filter_type, frontend calls without it)
  const searchItems = () => fetch('/api/items', { method: 'GET' });

  return null;
}
