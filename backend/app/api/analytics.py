from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Order, Batch, Rider, Restaurant, DeliverySlot

router = APIRouter(prefix="/api", tags=["analytics"])


@router.get("/analytics")
def get_analytics(db: Session = Depends(get_db)):
    orders = db.query(Order).filter(Order.batch_status != "cancelled").all()
    batches = db.query(Batch).all()
    riders = db.query(Rider).all()
    restaurants = db.query(Restaurant).all()
    slots = db.query(DeliverySlot).order_by(DeliverySlot.start_hour.asc(), DeliverySlot.start_minute.asc()).all()

    total_orders = len(orders)
    awaiting_batch = sum(1 for o in orders if o.batch_status == "awaiting_batch")
    batched_orders = sum(1 for o in orders if o.batch_status == "batched")
    active_batches = len(batches)
    available_riders = sum(1 for r in riders if r.is_available)

    avg_orders_per_batch = round(batched_orders / active_batches, 2) if active_batches > 0 else 0.0
    student_delivery_savings = round(sum(o.discount_amount for o in orders), 2)

    # Simulated fulfilment cost comparison:
    # Individual trip cost ~ ₹42/order vs Batched trip cost ~ ₹22/order (₹20 ops saving per batched order)
    regular_ops_cost = total_orders * 42.0
    batched_ops_cost = (total_orders - batched_orders) * 42.0 + batched_orders * 22.0
    estimated_ops_savings = round(regular_ops_cost - batched_ops_cost, 2)
    est_cost_per_order = round(batched_ops_cost / total_orders, 2) if total_orders > 0 else 42.0

    # Charts data
    orders_by_slot = []
    for s in slots:
        cnt = sum(1 for o in orders if o.slot_id == s.id)
        orders_by_slot.append({"window": s.label, "orders": cnt, "capacity": s.max_capacity})

    orders_by_restaurant = []
    for r in restaurants:
        cnt = sum(1 for o in orders if o.restaurant_id == r.id)
        b_cnt = sum(1 for b in batches if b.restaurant_id == r.id)
        orders_by_restaurant.append({"restaurant": r.name, "orders": cnt, "batches": b_cnt})

    orders_per_batch_chart = [
        {"batch": b.id, "orders": b.total_orders, "distance_km": b.estimated_route_km}
        for b in batches
    ]

    rider_utilization = []
    for r in riders:
        assigned = sum(b.total_orders for b in batches if b.rider_id == r.id and b.status != "delivered")
        rider_utilization.append({
            "rider": r.name.split()[0],
            "assigned": assigned,
            "capacity": r.max_capacity,
            "utilization_pct": round((assigned / r.max_capacity) * 100, 1) if r.max_capacity else 0,
        })

    avg_batch_route_km = (
        round(sum(b.estimated_route_km for b in batches) / active_batches, 2)
        if active_batches > 0
        else 0.0
    )

    delivery_comparison = [
        {
            "mode": "Separate Trips",
            "trips_required": total_orders,
            "avg_cost_per_order": 42.0,
            "student_fee": 35.0,
        },
        {
            "mode": "Campus Batches",
            "trips_required": (total_orders - batched_orders) + active_batches,
            "avg_cost_per_order": est_cost_per_order,
            "student_fee": 10.0,
        },
    ]

    return {
        "kpis": {
            "total_pre_orders": total_orders,
            "orders_awaiting_batching": awaiting_batch,
            "active_batches": active_batches,
            "available_delivery_partners": available_riders,
            "orders_successfully_batched": batched_orders,
            "avg_orders_per_batch": avg_orders_per_batch,
            "estimated_delivery_cost_savings": estimated_ops_savings,
            "student_delivery_savings": student_delivery_savings,
            "avg_batch_route_km": avg_batch_route_km,
            "estimated_delivery_cost_per_order": est_cost_per_order,
        },
        "charts": {
            "orders_by_slot": orders_by_slot,
            "orders_by_restaurant": orders_by_restaurant,
            "orders_per_batch": orders_per_batch_chart,
            "rider_utilization": rider_utilization,
            "delivery_comparison": delivery_comparison,
        },
        "is_simulated": True,
    }
