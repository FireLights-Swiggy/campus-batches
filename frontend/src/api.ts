import type {
  Student,
  Restaurant,
  MenuItem,
  DeliverySlot,
  Order,
  Batch,
  Rider,
  PricingQuote,
  AnalyticsData,
  McpStatus,
} from './types';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(apiUrl(url), {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (err?.detail) msg = err.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return res.json();
}

export const api = {
  getStudents: () => request<Student[]>('/api/students'),
  getSlots: () => request<DeliverySlot[]>('/api/slots'),
  getRestaurants: (params?: Record<string, string | boolean | number | undefined>) => {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== '' && v !== false) qs.set(k, String(v));
      });
    }
    const query = qs.toString();
    return request<Restaurant[]>(`/api/restaurants${query ? `?${query}` : ''}`);
  },
  getRestaurantMenu: (id: string) =>
    request<{ restaurant: Restaurant; items: MenuItem[]; data_source: string }>(
      `/api/restaurants/${id}/menu`
    ),
  getPricingQuote: (payload: {
    food_subtotal: number;
    slot_id: string;
    expected_batch_size?: number;
    distance_km?: number;
  }) =>
    request<PricingQuote>('/api/pricing/quote', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createOrder: (payload: {
    student_id: string;
    restaurant_id: string;
    slot_id: string;
    items: { item_id: string; quantity: number }[];
    consent_accepted: boolean;
  }) =>
    request<Order>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getOrders: (params?: Record<string, string | undefined>) => {
    const qs = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v) qs.set(k, v);
      });
    }
    const query = qs.toString();
    return request<Order[]>(`/api/orders${query ? `?${query}` : ''}`);
  },
  cancelOrder: (orderId: string) =>
    request<Order>(`/api/orders/${orderId}/cancel`, { method: 'POST' }),
  generateBatches: (config?: {
    min_batch_size?: number;
    max_batch_size?: number;
    max_route_distance_km?: number;
    max_window_duration_mins?: number;
    enable_individual_fallback?: boolean;
  }) =>
    request<{ created_batches: string[]; unmatched_orders: string[]; message: string; batches: Batch[] }>(
      '/api/batches/generate',
      {
        method: 'POST',
        body: JSON.stringify(config || {}),
      }
    ),
  getBatches: () => request<Batch[]>('/api/batches'),
  assignRider: (batchId: string, riderId?: string) =>
    request<Batch>(`/api/batches/${batchId}/assign-rider`, {
      method: 'POST',
      body: JSON.stringify({ rider_id: riderId || null }),
    }),
  updateBatchStatus: (batchId: string, status: string) =>
    request<Batch>(`/api/batches/${batchId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getRiders: () => request<Rider[]>('/api/riders'),
  getAnalytics: () => request<AnalyticsData>('/api/analytics'),
  getMcpStatus: () => request<McpStatus>('/api/mcp/status'),
  logoutMcp: () => request<{ status: string; mcp_configured: boolean }>('/api/mcp/auth/logout', { method: 'POST' }),
  resetDemo: () => request<{ status: string; message: string }>('/api/demo/reset', { method: 'POST' }),
};
