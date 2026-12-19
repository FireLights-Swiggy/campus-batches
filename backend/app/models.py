from datetime import datetime
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship
from .database import Base


class Student(Base):
    __tablename__ = "students"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    display_label = Column(String, nullable=False)
    hostel = Column(String, nullable=False)
    hostel_name = Column(String, nullable=False)
    phone = Column(String, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)

    orders = relationship("Order", back_populates="student")


class Restaurant(Base):
    __tablename__ = "restaurants"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    cuisine = Column(String, nullable=False)
    rating = Column(Float, nullable=False)
    prep_time_mins = Column(Integer, nullable=False)
    price_for_one = Column(Integer, nullable=False)
    is_pure_veg = Column(Boolean, default=False)
    is_budget_friendly = Column(Boolean, default=False)
    image_url = Column(String, nullable=False)
    address = Column(String, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    data_source = Column(String, default="simulated")

    menu_items = relationship("MenuItem", back_populates="restaurant", cascade="all, delete-orphan")
    orders = relationship("Order", back_populates="restaurant")


class MenuItem(Base):
    __tablename__ = "menu_items"

    id = Column(String, primary_key=True, index=True)
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False)
    name = Column(String, nullable=False)
    category = Column(String, nullable=False)
    description = Column(String, nullable=False)
    price = Column(Float, nullable=False)
    is_veg = Column(Boolean, default=True)
    prep_time_mins = Column(Integer, default=15)
    image_url = Column(String, nullable=False)
    is_bestseller = Column(Boolean, default=False)

    restaurant = relationship("Restaurant", back_populates="menu_items")


class DeliverySlot(Base):
    __tablename__ = "delivery_slots"

    id = Column(String, primary_key=True, index=True)
    label = Column(String, nullable=False)          # e.g., "7:30 PM–8:00 PM"
    cutoff_label = Column(String, nullable=False)   # e.g., "7:00 PM"
    arrival_range = Column(String, nullable=False)  # e.g., "7:35 PM–7:58 PM"
    start_hour = Column(Integer, nullable=False)
    start_minute = Column(Integer, nullable=False)
    duration_mins = Column(Integer, default=30)
    max_capacity = Column(Integer, default=16)
    base_batch_fee = Column(Float, default=10.0)
    regular_fee = Column(Float, default=35.0)
    is_active = Column(Boolean, default=True)


class Rider(Base):
    __tablename__ = "riders"

    id = Column(String, primary_key=True, index=True)
    name = Column(String, nullable=False)
    phone = Column(String, nullable=False)
    current_location = Column(String, nullable=False)
    latitude = Column(Float, nullable=False)
    longitude = Column(Float, nullable=False)
    is_available = Column(Boolean, default=True)
    max_capacity = Column(Integer, default=4)
    vehicle_type = Column(String, default="Electric Scooter")
    rating = Column(Float, default=4.8)

    batches = relationship("Batch", back_populates="rider")


class Batch(Base):
    __tablename__ = "batches"

    id = Column(String, primary_key=True, index=True)  # e.g. B001
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False)
    slot_id = Column(String, ForeignKey("delivery_slots.id"), nullable=False)
    rider_id = Column(String, ForeignKey("riders.id"), nullable=True)
    status = Column(String, default="ready_for_rider")
    # ready_for_rider | rider_assigned | preparing | picked_up | dispatched | delivered
    total_orders = Column(Integer, default=0)
    estimated_route_km = Column(Float, default=0.0)
    estimated_duration_mins = Column(Integer, default=0)
    route_stops_json = Column(Text, default="[]")
    created_at = Column(DateTime, default=datetime.utcnow)

    restaurant = relationship("Restaurant")
    slot = relationship("DeliverySlot")
    rider = relationship("Rider", back_populates="batches")
    orders = relationship("Order", back_populates="batch")


class Order(Base):
    __tablename__ = "orders"

    id = Column(String, primary_key=True, index=True)  # e.g. ORD-1001
    student_id = Column(String, ForeignKey("students.id"), nullable=False)
    restaurant_id = Column(String, ForeignKey("restaurants.id"), nullable=False)
    slot_id = Column(String, ForeignKey("delivery_slots.id"), nullable=False)
    batch_id = Column(String, ForeignKey("batches.id"), nullable=True)

    delivery_hostel = Column(String, nullable=False)
    delivery_hostel_name = Column(String, nullable=False)
    delivery_latitude = Column(Float, nullable=False)
    delivery_longitude = Column(Float, nullable=False)

    items_json = Column(Text, nullable=False)  # JSON list of {item_id, name, qty, price, is_veg}
    food_subtotal = Column(Float, nullable=False)
    packaging_fee = Column(Float, default=15.0)
    taxes = Column(Float, default=0.0)
    regular_delivery_fee = Column(Float, default=35.0)
    batch_delivery_fee = Column(Float, default=10.0)
    discount_amount = Column(Float, default=25.0)
    total_amount = Column(Float, nullable=False)

    prep_time_mins = Column(Integer, default=20)
    consent_accepted = Column(Boolean, default=True)
    batch_status = Column(String, default="awaiting_batch")
    # awaiting_batch | batched | individual_fallback | cancelled
    tracking_stage = Column(String, default="order_confirmed")
    # order_confirmed | batch_formation | restaurant_preparing | rider_assigned | picked_up | out_for_delivery | delivered
    created_at = Column(DateTime, default=datetime.utcnow)

    student = relationship("Student", back_populates="orders")
    restaurant = relationship("Restaurant", back_populates="orders")
    slot = relationship("DeliverySlot")
    batch = relationship("Batch", back_populates="orders")


class OAuthPendingState(Base):
    __tablename__ = "oauth_pending_states"

    state = Column(String, primary_key=True, index=True)
    code_verifier = Column(String, nullable=False)
    redirect_uri = Column(String, nullable=False)
    client_id = Column(String, nullable=False)
    session_id = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)


class OAuthTokenRecord(Base):
    __tablename__ = "oauth_token_records"

    session_id = Column(String, primary_key=True, index=True)
    encrypted_payload = Column(Text, nullable=False)
    updated_at = Column(DateTime, default=datetime.utcnow)


class OAuthClientRecord(Base):
    __tablename__ = "oauth_client_records"

    redirect_uri = Column(String, primary_key=True, index=True)
    client_id = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
