import json
from typing import List, Dict, Tuple
from sqlalchemy.orm import Session
from ..models import Order, Batch, Restaurant, DeliverySlot, Rider
from ..schemas import BatchConfigIn
from .route_optimizer import compute_batch_route, haversine_km


def _next_batch_id(db: Session) -> str:
    existing = db.query(Batch.id).all()
    max_num = 0
    for (bid,) in existing:
        if bid.startswith("B") and bid[1:].isdigit():
            max_num = max(max_num, int(bid[1:]))
    return f"B{max_num + 1:03d}"


def generate_batches(db: Session, config: BatchConfigIn) -> Dict[str, object]:
    """
    Deterministic, testable batch formation engine.
    Grouping criteria:
    1. Same restaurant (never mixes different restaurants)
    2. Same compatible delivery window (duration <= max_window_duration_mins)
    3. Nearby campus destinations within max_route_distance_km
    4. Compatible preparation times (max spread <= 15 mins)
    5. Batch size bounds [min_batch_size, max_batch_size]
    6. Prevents duplicate order assignment
    """
    # Only consider confirmed orders that are awaiting_batch and not already in a batch
    unbatched_orders: List[Order] = (
        db.query(Order)
        .filter(Order.batch_status == "awaiting_batch", Order.batch_id.is_(None))
        .order_by(Order.created_at.asc(), Order.id.asc())
        .all()
    )

    if not unbatched_orders:
        return {
            "created_batches": [],
            "unmatched_orders": [],
            "message": "No unbatched orders awaiting batch formation.",
        }

    # Group strictly by (restaurant_id, slot_id)
    groups: Dict[Tuple[str, str], List[Order]] = {}
    for order in unbatched_orders:
        groups.setdefault((order.restaurant_id, order.slot_id), []).append(order)

    created_batches: List[Batch] = []
    unmatched_order_ids: List[str] = []

    # Sort keys deterministically so REST-A comes before REST-B
    for (restaurant_id, slot_id) in sorted(groups.keys()):
        group_orders = groups[(restaurant_id, slot_id)]
        restaurant = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
        slot = db.query(DeliverySlot).filter(DeliverySlot.id == slot_id).first()
        if not restaurant or not slot:
            continue

        if slot.duration_mins > config.max_window_duration_mins:
            unmatched_order_ids.extend(o.id for o in group_orders)
            continue

        # Sort orders by hostel proximity to restaurant so nearby orders cluster together
        group_orders.sort(
            key=lambda o: (
                haversine_km(restaurant.latitude, restaurant.longitude, o.delivery_latitude, o.delivery_longitude),
                o.delivery_hostel,
                o.id,
            )
        )

        # Respect available rider capacity alongside configurable max_batch_size
        available_riders = db.query(Rider).filter(Rider.is_available.is_(True)).all()
        max_rider_cap = max((r.max_capacity for r in available_riders), default=config.max_batch_size)
        effective_max_size = min(config.max_batch_size, max_rider_cap)

        # Partition into chunks of up to effective_max_size respecting route distance & prep time
        remaining = list(group_orders)
        while len(remaining) >= config.min_batch_size:
            candidate_chunk: List[Order] = []
            for order in list(remaining):
                if len(candidate_chunk) >= effective_max_size:
                    break
                test_chunk = candidate_chunk + [order]
                # Check prep-time compatibility (spread <= 15 mins)
                prep_times = [o.prep_time_mins for o in test_chunk]
                if max(prep_times) - min(prep_times) > 15:
                    continue
                # Check route distance constraint
                _, route_km, _ = compute_batch_route(restaurant, test_chunk)
                if route_km <= config.max_route_distance_km:
                    candidate_chunk.append(order)

            if len(candidate_chunk) < config.min_batch_size:
                break

            for o in candidate_chunk:
                remaining.remove(o)

            stops, total_km, est_mins = compute_batch_route(restaurant, candidate_chunk)
            batch_id = _next_batch_id(db)
            batch = Batch(
                id=batch_id,
                restaurant_id=restaurant_id,
                slot_id=slot_id,
                status="ready_for_rider",
                total_orders=len(candidate_chunk),
                estimated_route_km=total_km,
                estimated_duration_mins=est_mins,
                route_stops_json=json.dumps(stops),
            )
            db.add(batch)
            db.flush()

            for o in candidate_chunk:
                o.batch_id = batch.id
                o.batch_status = "batched"
                o.tracking_stage = "batch_formation"

            created_batches.append(batch)

        # Any remaining orders < min_batch_size
        for o in remaining:
            if config.enable_individual_fallback:
                o.batch_status = "individual_fallback"
                o.tracking_stage = "restaurant_preparing"
            unmatched_order_ids.append(o.id)

    db.commit()
    return {
        "created_batches": [b.id for b in created_batches],
        "unmatched_orders": unmatched_order_ids,
        "message": f"Created {len(created_batches)} batch(es); {len(unmatched_order_ids)} order(s) unmatched.",
    }


def recalculate_after_cancellation(db: Session, cancelled_order: Order) -> None:
    """
    If a confirmed order is cancelled before dispatch, remove it from its batch
    and recalculate route or dissolve the batch if it drops below min_batch_size (2).
    """
    if not cancelled_order.batch_id:
        return

    batch = db.query(Batch).filter(Batch.id == cancelled_order.batch_id).first()
    cancelled_order.batch_id = None
    cancelled_order.batch_status = "cancelled"

    if not batch:
        db.commit()
        return

    remaining_orders = (
        db.query(Order)
        .filter(Order.batch_id == batch.id, Order.id != cancelled_order.id)
        .all()
    )

    if len(remaining_orders) < 2:
        # Dissolve batch; return remaining order to awaiting_batch
        for o in remaining_orders:
            o.batch_id = None
            o.batch_status = "awaiting_batch"
            o.tracking_stage = "order_confirmed"
        db.delete(batch)
    else:
        restaurant = db.query(Restaurant).filter(Restaurant.id == batch.restaurant_id).first()
        stops, total_km, est_mins = compute_batch_route(restaurant, remaining_orders)
        batch.total_orders = len(remaining_orders)
        batch.estimated_route_km = total_km
        batch.estimated_duration_mins = est_mins
        batch.route_stops_json = json.dumps(stops)

    db.commit()
