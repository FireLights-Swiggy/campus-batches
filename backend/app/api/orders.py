import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Order, Student, Restaurant, DeliverySlot, MenuItem
from ..schemas import OrderCreateIn, OrderOut, OrderItemOut
from ..services.pricing_engine import calculate_order_pricing
from ..services.route_optimizer import haversine_km
from ..services.batching_engine import recalculate_after_cancellation

router = APIRouter(prefix="/api", tags=["orders"])


def serialize_order(order: Order) -> OrderOut:
    raw_items = json.loads(order.items_json)
    items = [OrderItemOut(**item) for item in raw_items]
    return OrderOut(
        id=order.id,
        student_id=order.student_id,
        student_name=order.student.name if order.student else order.student_id,
        student_label=order.student.display_label if order.student else order.student_id,
        restaurant_id=order.restaurant_id,
        restaurant_name=order.restaurant.name if order.restaurant else order.restaurant_id,
        slot_id=order.slot_id,
        slot_label=order.slot.label if order.slot else order.slot_id,
        cutoff_label=order.slot.cutoff_label if order.slot else "",
        arrival_range=order.slot.arrival_range if order.slot else "",
        batch_id=order.batch_id,
        delivery_hostel=order.delivery_hostel,
        delivery_hostel_name=order.delivery_hostel_name,
        delivery_latitude=order.delivery_latitude,
        delivery_longitude=order.delivery_longitude,
        items=items,
        food_subtotal=order.food_subtotal,
        packaging_fee=order.packaging_fee,
        taxes=order.taxes,
        regular_delivery_fee=order.regular_delivery_fee,
        batch_delivery_fee=order.batch_delivery_fee,
        discount_amount=order.discount_amount,
        total_amount=order.total_amount,
        prep_time_mins=order.prep_time_mins,
        consent_accepted=order.consent_accepted,
        batch_status=order.batch_status,
        tracking_stage=order.tracking_stage,
        created_at=order.created_at,
    )


def _next_order_id(db: Session) -> str:
    existing = db.query(Order.id).all()
    max_num = 1000
    for (oid,) in existing:
        if oid.startswith("ORD-") and oid[4:].isdigit():
            max_num = max(max_num, int(oid[4:]))
    return f"ORD-{max_num + 1}"


@router.post("/orders", response_model=OrderOut, status_code=201)
def create_order(payload: OrderCreateIn, db: Session = Depends(get_db)):
    if not payload.consent_accepted:
        raise HTTPException(
            status_code=400,
            detail="You must agree to receive your order within the selected scheduled delivery window.",
        )
    if not payload.items:
        raise HTTPException(status_code=400, detail="Order must contain at least one item.")

    student = db.query(Student).filter(Student.id == payload.student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student profile not found.")

    restaurant = db.query(Restaurant).filter(Restaurant.id == payload.restaurant_id).first()
    if not restaurant:
        raise HTTPException(status_code=404, detail="Restaurant not found.")

    slot = db.query(DeliverySlot).filter(DeliverySlot.id == payload.slot_id, DeliverySlot.is_active.is_(True)).first()
    if not slot:
        raise HTTPException(status_code=404, detail="Delivery window not found or inactive.")

    current_slot_orders = db.query(Order).filter(Order.slot_id == slot.id, Order.batch_status != "cancelled").count()
    if current_slot_orders >= slot.max_capacity:
        raise HTTPException(status_code=400, detail="Selected delivery window is at full capacity.")

    items_list = []
    food_subtotal = 0.0
    max_prep = restaurant.prep_time_mins
    for item_in in payload.items:
        menu_item = (
            db.query(MenuItem)
            .filter(MenuItem.id == item_in.item_id, MenuItem.restaurant_id == restaurant.id)
            .first()
        )
        if not menu_item:
            raise HTTPException(status_code=400, detail=f"Menu item {item_in.item_id} not found for this restaurant.")
        line_total = menu_item.price * item_in.quantity
        food_subtotal += line_total
        max_prep = max(max_prep, menu_item.prep_time_mins)
        items_list.append(
            {
                "item_id": menu_item.id,
                "name": menu_item.name,
                "quantity": item_in.quantity,
                "price": menu_item.price,
                "is_veg": menu_item.is_veg,
            }
        )

    dist_km = haversine_km(restaurant.latitude, restaurant.longitude, student.latitude, student.longitude)
    util_ratio = current_slot_orders / max(1, slot.max_capacity)
    pricing = calculate_order_pricing(
        food_subtotal=food_subtotal,
        base_slot_batch_fee=slot.base_batch_fee,
        regular_fee=slot.regular_fee,
        expected_batch_size=2,
        distance_km=dist_km,
        slot_utilization_ratio=util_ratio,
    )

    order = Order(
        id=_next_order_id(db),
        student_id=student.id,
        restaurant_id=restaurant.id,
        slot_id=slot.id,
        delivery_hostel=student.hostel,
        delivery_hostel_name=student.hostel_name,
        delivery_latitude=student.latitude,
        delivery_longitude=student.longitude,
        items_json=json.dumps(items_list),
        food_subtotal=pricing["food_subtotal"],
        packaging_fee=pricing["packaging_fee"],
        taxes=pricing["taxes"],
        regular_delivery_fee=pricing["regular_delivery_fee"],
        batch_delivery_fee=pricing["batch_delivery_fee"],
        discount_amount=pricing["delivery_savings"],
        total_amount=pricing["total_with_batch"],
        prep_time_mins=max_prep,
        consent_accepted=True,
        batch_status="awaiting_batch",
        tracking_stage="order_confirmed",
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return serialize_order(order)


@router.get("/orders", response_model=List[OrderOut])
def get_orders(
    student_id: Optional[str] = None,
    restaurant_id: Optional[str] = None,
    slot_id: Optional[str] = None,
    hostel: Optional[str] = None,
    batch_status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    query = db.query(Order)
    if student_id:
        query = query.filter(Order.student_id == student_id)
    if restaurant_id:
        query = query.filter(Order.restaurant_id == restaurant_id)
    if slot_id:
        query = query.filter(Order.slot_id == slot_id)
    if hostel:
        query = query.filter(Order.delivery_hostel == hostel)
    if batch_status:
        query = query.filter(Order.batch_status == batch_status)

    orders = query.order_by(Order.created_at.desc(), Order.id.desc()).all()
    return [serialize_order(o) for o in orders]


@router.get("/orders/{order_id}", response_model=OrderOut)
def get_order(order_id: str, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return serialize_order(order)


@router.post("/orders/{order_id}/cancel", response_model=OrderOut)
def cancel_order(order_id: str, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.tracking_stage in ("picked_up", "out_for_delivery", "delivered"):
        raise HTTPException(status_code=400, detail="Cannot cancel order after dispatch.")
    if order.batch_id:
        recalculate_after_cancellation(db, order)
    else:
        order.batch_status = "cancelled"
        db.commit()
    db.refresh(order)
    return serialize_order(order)
