from typing import Optional
from sqlalchemy.orm import Session
from ..models import Batch, Rider, Restaurant, Order
from .route_optimizer import haversine_km


def get_rider_assigned_order_count(db: Session, rider_id: str) -> int:
    active_batches = (
        db.query(Batch)
        .filter(Batch.rider_id == rider_id, Batch.status != "delivered")
        .all()
    )
    return sum(b.total_orders for b in active_batches)


def assign_rider_to_batch(db: Session, batch_id: str, rider_id: Optional[str] = None) -> Batch:
    """
    Assign a delivery partner to a batch, enforcing:
    - Rider must be available
    - Rider capacity must not be exceeded
    - Auto-selection prioritizes available riders closest to the restaurant pickup
    """
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise ValueError(f"Batch {batch_id} not found.")

    restaurant = db.query(Restaurant).filter(Restaurant.id == batch.restaurant_id).first()
    if not restaurant:
        raise ValueError("Batch restaurant not found.")

    if rider_id:
        rider = db.query(Rider).filter(Rider.id == rider_id).first()
        if not rider:
            raise ValueError(f"Rider {rider_id} not found.")
        if not rider.is_available:
            raise ValueError(f"Rider {rider.name} is currently unavailable.")
        current_load = get_rider_assigned_order_count(db, rider.id)
        if batch.rider_id != rider.id and (current_load + batch.total_orders) > rider.max_capacity:
            raise ValueError(
                f"Rider {rider.name} capacity exceeded ({current_load}/{rider.max_capacity} used, "
                f"batch needs {batch.total_orders})."
            )
        selected_rider = rider
    else:
        # Auto-select nearest available rider with sufficient remaining capacity
        available_riders = db.query(Rider).filter(Rider.is_available.is_(True)).all()
        feasible = []
        for r in available_riders:
            current_load = get_rider_assigned_order_count(db, r.id)
            if (current_load + batch.total_orders) <= r.max_capacity:
                dist_to_rest = haversine_km(r.latitude, r.longitude, restaurant.latitude, restaurant.longitude)
                feasible.append((dist_to_rest, current_load, r))
        if not feasible:
            raise ValueError("No available delivery partner has enough remaining capacity for this batch.")
        feasible.sort(key=lambda item: (item[0], item[1], item[2].id))
        selected_rider = feasible[0][2]

    batch.rider_id = selected_rider.id
    if batch.status == "ready_for_rider":
        batch.status = "rider_assigned"

    # Update order tracking stages
    orders = db.query(Order).filter(Order.batch_id == batch.id).all()
    for o in orders:
        if o.tracking_stage in ("order_confirmed", "batch_formation", "restaurant_preparing"):
            o.tracking_stage = "rider_assigned"

    db.commit()
    db.refresh(batch)
    return batch
