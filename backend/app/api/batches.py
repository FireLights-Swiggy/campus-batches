import json
from typing import List
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Batch, Order
from ..schemas import BatchConfigIn, BatchOut, AssignRiderIn, BatchStatusUpdateIn, RouteStopOut
from ..services import batching_engine, rider_assignment
from .orders import serialize_order

router = APIRouter(prefix="/api", tags=["batches"])

VALID_BATCH_STATUSES = [
    "ready_for_rider",
    "rider_assigned",
    "preparing",
    "picked_up",
    "dispatched",
    "delivered",
]

BATCH_TO_ORDER_TRACKING = {
    "ready_for_rider": "batch_formation",
    "rider_assigned": "rider_assigned",
    "preparing": "restaurant_preparing",
    "picked_up": "picked_up",
    "dispatched": "out_for_delivery",
    "delivered": "delivered",
}


def serialize_batch(batch: Batch) -> BatchOut:
    stops = [RouteStopOut(**s) for s in json.loads(batch.route_stops_json or "[]")]
    orders = [serialize_order(o) for o in batch.orders]
    destinations = [o.delivery_hostel for o in batch.orders]
    return BatchOut(
        id=batch.id,
        restaurant_id=batch.restaurant_id,
        restaurant_name=batch.restaurant.name if batch.restaurant else batch.restaurant_id,
        restaurant_latitude=batch.restaurant.latitude if batch.restaurant else 0.0,
        restaurant_longitude=batch.restaurant.longitude if batch.restaurant else 0.0,
        slot_id=batch.slot_id,
        slot_label=batch.slot.label if batch.slot else batch.slot_id,
        cutoff_label=batch.slot.cutoff_label if batch.slot else "",
        rider_id=batch.rider_id,
        rider_name=batch.rider.name if batch.rider else None,
        status=batch.status,
        total_orders=batch.total_orders,
        destinations=destinations,
        estimated_route_km=batch.estimated_route_km,
        estimated_duration_mins=batch.estimated_duration_mins,
        route_stops=stops,
        orders=orders,
        created_at=batch.created_at,
    )


@router.post("/batches/generate")
def generate_batches(config: BatchConfigIn = BatchConfigIn(), db: Session = Depends(get_db)):
    result = batching_engine.generate_batches(db, config)
    batches = db.query(Batch).order_by(Batch.id.asc()).all()
    return {
        **result,
        "batches": [serialize_batch(b) for b in batches],
    }


@router.get("/batches", response_model=List[BatchOut])
def get_batches(db: Session = Depends(get_db)):
    batches = db.query(Batch).order_by(Batch.id.asc()).all()
    return [serialize_batch(b) for b in batches]


@router.get("/batches/{batch_id}", response_model=BatchOut)
def get_batch(batch_id: str, db: Session = Depends(get_db)):
    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    return serialize_batch(batch)


@router.post("/batches/{batch_id}/assign-rider", response_model=BatchOut)
def assign_rider(batch_id: str, payload: AssignRiderIn = AssignRiderIn(), db: Session = Depends(get_db)):
    try:
        batch = rider_assignment.assign_rider_to_batch(db, batch_id, payload.rider_id)
        return serialize_batch(batch)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.patch("/batches/{batch_id}/status", response_model=BatchOut)
def update_batch_status(batch_id: str, payload: BatchStatusUpdateIn, db: Session = Depends(get_db)):
    if payload.status not in VALID_BATCH_STATUSES:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of {VALID_BATCH_STATUSES}")

    batch = db.query(Batch).filter(Batch.id == batch_id).first()
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")

    if payload.status in ("picked_up", "dispatched", "delivered") and not batch.rider_id:
        raise HTTPException(status_code=400, detail="Assign a delivery partner before dispatching this batch.")

    batch.status = payload.status
    new_tracking = BATCH_TO_ORDER_TRACKING[payload.status]
    orders = db.query(Order).filter(Order.batch_id == batch.id).all()
    for o in orders:
        o.tracking_stage = new_tracking

    db.commit()
    db.refresh(batch)
    return serialize_batch(batch)
