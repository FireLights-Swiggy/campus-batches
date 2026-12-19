export interface Student {
  id: string;
  name: string;
  display_label: string;
  hostel: string;
  hostel_name: string;
  phone: string;
  latitude: number;
  longitude: number;
}

export interface Restaurant {
  id: string;
  name: string;
  cuisine: string;
  rating?: number | null;
  prep_time_mins?: number | null;
  price_for_one?: number | null;
  cost_for_two?: string | null;
  availability_status?: string | null;
  is_pure_veg: boolean;
  is_budget_friendly: boolean;
  image_url?: string | null;
  address: string;
  latitude: number;
  longitude: number;
  data_source: string;
  available_slots: string[];
}

export interface MenuItem {
  id: string;
  restaurant_id: string;
  name: string;
  category: string;
  description?: string | null;
  price: number;
  is_veg: boolean;
  prep_time_mins?: number | null;
  image_url?: string | null;
  is_bestseller: boolean;
}

export interface DeliverySlot {
  id: string;
  label: string;
  cutoff_label: string;
  arrival_range: string;
  duration_mins: number;
  max_capacity: number;
  current_orders: number;
  remaining_capacity: number;
  base_batch_fee: number;
  regular_fee: number;
  potential_savings: number;
  is_available: boolean;
}

export interface OrderItem {
  item_id: string;
  name: string;
  quantity: number;
  price: number;
  is_veg: boolean;
}

export interface Order {
  id: string;
  student_id: string;
  student_name: string;
  student_label: string;
  restaurant_id: string;
  restaurant_name: string;
  slot_id: string;
  slot_label: string;
  cutoff_label: string;
  arrival_range: string;
  batch_id: string | null;
  delivery_hostel: string;
  delivery_hostel_name: string;
  delivery_latitude: number;
  delivery_longitude: number;
  items: OrderItem[];
  food_subtotal: number;
  packaging_fee: number;
  taxes: number;
  regular_delivery_fee: number;
  batch_delivery_fee: number;
  discount_amount: number;
  total_amount: number;
  prep_time_mins: number;
  consent_accepted: boolean;
  batch_status: string;
  tracking_stage: string;
  created_at: string;
}

export interface RouteStop {
  stop_number: number;
  stop_type: 'pickup' | 'delivery';
  label: string;
  sublabel: string;
  latitude: number;
  longitude: number;
  order_ids: string[];
  distance_from_prev_km: number;
}

export interface Batch {
  id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_latitude: number;
  restaurant_longitude: number;
  slot_id: string;
  slot_label: string;
  cutoff_label: string;
  rider_id: string | null;
  rider_name: string | null;
  status: string;
  total_orders: number;
  destinations: string[];
  estimated_route_km: number;
  estimated_duration_mins: number;
  route_stops: RouteStop[];
  orders: Order[];
  created_at: string;
}

export interface Rider {
  id: string;
  name: string;
  phone: string;
  current_location: string;
  latitude: number;
  longitude: number;
  is_available: boolean;
  max_capacity: number;
  current_assigned_orders: number;
  assigned_batch_ids: string[];
  estimated_route_km: number;
  vehicle_type: string;
  rating: number;
}

export interface PricingQuote {
  food_subtotal: number;
  packaging_fee: number;
  taxes: number;
  regular_delivery_fee: number;
  batch_delivery_fee: number;
  delivery_savings: number;
  total_with_batch: number;
  total_without_batch: number;
  pricing_rule_note: string;
}

export interface AnalyticsData {
  kpis: {
    total_pre_orders: number;
    orders_awaiting_batching: number;
    active_batches: number;
    available_delivery_partners: number;
    orders_successfully_batched: number;
    avg_orders_per_batch: number;
    estimated_delivery_cost_savings: number;
    student_delivery_savings: number;
    avg_batch_route_km: number;
    estimated_delivery_cost_per_order: number;
  };
  charts: {
    orders_by_slot: { window: string; orders: number; capacity: number }[];
    orders_by_restaurant: { restaurant: string; orders: number; batches: number }[];
    orders_per_batch: { batch: string; orders: number; distance_km: number }[];
    rider_utilization: { rider: string; assigned: number; capacity: number; utilization_pct: number }[];
    delivery_comparison: { mode: string; trips_required: number; avg_cost_per_order: number; student_fee: number }[];
  };
  is_simulated: boolean;
}

export interface McpStatus {
  endpoint: string;
  mcp_configured: boolean;
  connected?: boolean;
  authenticated?: boolean;
  authorization_required?: boolean;
  login_url?: string;
  auth_protocol?: string;
  sdk?: string;
  mode: string;
  discovered_tools?: string[];
  action_required?: string | null;
  note: string;
}
