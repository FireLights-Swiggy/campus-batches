from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Student, DeliverySlot, Order
from ..schemas import StudentOut, DeliverySlotOut, PricingQuoteIn, PricingQuoteOut
from ..services.pricing_engine import calculate_order_pricing

router = APIRouter(prefix="/api", tags=["students-slots"])


@router.get("/students", response_model=List[StudentOut])
def get_students(db: Session = Depends(get_db)):
    return db.query(Student).order_by(Student.id.asc()).all()


@router.get("/slots", response_model=List[DeliverySlotOut])
def get_slots(db: Session = Depends(get_db)):
    slots = (
        db.query(DeliverySlot)
        .filter(DeliverySlot.is_active.is_(True))
        .order_by(DeliverySlot.start_hour.asc(), DeliverySlot.start_minute.asc())
        .all()
    )
    result: List[DeliverySlotOut] = []
    for s in slots:
        current_orders = (
            db.query(Order)
            .filter(Order.slot_id == s.id, Order.batch_status != "cancelled")
            .count()
        )
        remaining = max(0, s.max_capacity - current_orders)
        # Only show slots that can realistically be fulfilled (remaining > 0)
        if remaining <= 0:
            continue
        result.append(
            DeliverySlotOut(
                id=s.id,
                label=s.label,
                cutoff_label=s.cutoff_label,
                arrival_range=s.arrival_range,
                duration_mins=s.duration_mins,
                max_capacity=s.max_capacity,
                current_orders=current_orders,
                remaining_capacity=remaining,
                base_batch_fee=s.base_batch_fee,
                regular_fee=s.regular_fee,
                potential_savings=round(s.regular_fee - s.base_batch_fee, 2),
                is_available=remaining > 0,
            )
        )
    return result


@router.post("/pricing/quote", response_model=PricingQuoteOut)
def quote_pricing(payload: PricingQuoteIn, db: Session = Depends(get_db)):
    slot = db.query(DeliverySlot).filter(DeliverySlot.id == payload.slot_id).first()
    if not slot:
        raise HTTPException(status_code=404, detail="Delivery slot not found")
    current_orders = db.query(Order).filter(Order.slot_id == slot.id, Order.batch_status != "cancelled").count()
    util_ratio = current_orders / max(1, slot.max_capacity)
    return calculate_order_pricing(
        food_subtotal=payload.food_subtotal,
        base_slot_batch_fee=slot.base_batch_fee,
        regular_fee=slot.regular_fee,
        expected_batch_size=payload.expected_batch_size,
        distance_km=payload.distance_km,
        slot_utilization_ratio=util_ratio,
    )
