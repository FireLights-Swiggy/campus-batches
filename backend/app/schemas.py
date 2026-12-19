from datetime import datetime
from typing import List, Optional, Any
from pydantic import BaseModel, Field


class MenuItemOut(BaseModel):
    id: str
    restaurant_id: str
    name: str
    category: str
    description: Optional[str] = ""
    price: float
    is_veg: Optional[bool] = True
    prep_time_mins: Optional[int] = 20
    image_url: Optional[str] = None
    is_bestseller: bool = False

    class Config:
        from_attributes = True


class RestaurantOut(BaseModel):
    id: str
    name: str
    cuisine: Optional[str] = ""
    rating: Optional[float] = None
    prep_time_mins: Optional[int] = None
    price_for_one: Optional[int] = None
    cost_for_two: Optional[str] = None
    availability_status: Optional[str] = None
    is_pure_veg: bool = False
    is_budget_friendly: bool = False
    image_url: Optional[str] = None
    address: Optional[str] = ""
    latitude: float
    longitude: float
    data_source: str = "simulated"
    available_slots: List[str] = []

    class Config:
        from_attributes = True


class StudentOut(BaseModel):
    id: str
    name: str
    display_label: str
    hostel: str
    hostel_name: str
    phone: str
    latitude: float
    longitude: float

    class Config:
        from_attributes = True


class DeliverySlotOut(BaseModel):
    id: str
    label: str
    cutoff_label: str
    arrival_range: str
    duration_mins: int
    max_capacity: int
    current_orders: int = 0
    remaining_capacity: int = 0
    base_batch_fee: float
    regular_fee: float
    potential_savings: float
    is_available: bool = True

    class Config:
        from_attributes = True


class OrderItemIn(BaseModel):
    item_id: str
    quantity: int = Field(..., ge=1, le=20)


class OrderCreateIn(BaseModel):
    student_id: str
    restaurant_id: str
    slot_id: str
    items: List[OrderItemIn]
    consent_accepted: bool = True


class OrderItemOut(BaseModel):
    item_id: str
    name: str
    quantity: int
    price: float
    is_veg: bool


class OrderOut(BaseModel):
    id: str
    student_id: str
    student_name: str
    student_label: str
    restaurant_id: str
    restaurant_name: str
    slot_id: str
    slot_label: str
    cutoff_label: str
    arrival_range: str
    batch_id: Optional[str] = None
    delivery_hostel: str
    delivery_hostel_name: str
    delivery_latitude: float
    delivery_longitude: float
    items: List[OrderItemOut]
    food_subtotal: float
    packaging_fee: float
    taxes: float
    regular_delivery_fee: float
    batch_delivery_fee: float
    discount_amount: float
    total_amount: float
    prep_time_mins: int
    consent_accepted: bool
    batch_status: str
    tracking_stage: str
    created_at: datetime


class BatchConfigIn(BaseModel):
    min_batch_size: int = Field(default=2, ge=2, le=6)
    max_batch_size: int = Field(default=4, ge=2, le=8)
    max_route_distance_km: float = Field(default=4.5, ge=0.5, le=20.0)
    max_window_duration_mins: int = Field(default=30, ge=15, le=60)
    enable_individual_fallback: bool = False


class RouteStopOut(BaseModel):
    stop_number: int
    stop_type: str  # "pickup" | "delivery"
    label: str
    sublabel: str
    latitude: float
    longitude: float
    order_ids: List[str] = []
    distance_from_prev_km: float = 0.0


class BatchOut(BaseModel):
    id: str
    restaurant_id: str
    restaurant_name: str
    restaurant_latitude: float
    restaurant_longitude: float
    slot_id: str
    slot_label: str
    cutoff_label: str
    rider_id: Optional[str] = None
    rider_name: Optional[str] = None
    status: str
    total_orders: int
    destinations: List[str]
    estimated_route_km: float
    estimated_duration_mins: int
    route_stops: List[RouteStopOut]
    orders: List[OrderOut]
    created_at: datetime


class AssignRiderIn(BaseModel):
    rider_id: Optional[str] = None  # If None, auto-select best available rider


class BatchStatusUpdateIn(BaseModel):
    status: str


class RiderOut(BaseModel):
    id: str
    name: str
    phone: str
    current_location: str
    latitude: float
    longitude: float
    is_available: bool
    max_capacity: int
    current_assigned_orders: int = 0
    assigned_batch_ids: List[str] = []
    estimated_route_km: float = 0.0
    vehicle_type: str
    rating: float

    class Config:
        from_attributes = True


class PricingQuoteIn(BaseModel):
    food_subtotal: float
    slot_id: str
    expected_batch_size: int = 2
    distance_km: float = 1.2


class PricingQuoteOut(BaseModel):
    food_subtotal: float
    packaging_fee: float
    taxes: float
    regular_delivery_fee: float
    batch_delivery_fee: float
    delivery_savings: float
    total_with_batch: float
    total_without_batch: float
    pricing_rule_note: str
