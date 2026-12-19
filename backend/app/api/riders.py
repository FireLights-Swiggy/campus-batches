from typing import List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..database import get_db
from ..models import Rider, Batch
from ..schemas import RiderOut

router = APIRouter(prefix="/api", tags=["riders"])


@router.get("/riders", response_model=List[RiderOut])
def get_riders(db: Session = Depends(get_db)):
    riders = db.query(Rider).order_by(Rider.id.asc()).all()
    result: List[RiderOut] = []
    for r in riders:
        active_batches = (
            db.query(Batch)
            .filter(Batch.rider_id == r.id, Batch.status != "delivered")
            .all()
        )
        assigned_orders = sum(b.total_orders for b in active_batches)
        route_km = round(sum(b.estimated_route_km for b in active_batches), 2)
        result.append(
            RiderOut(
                id=r.id,
                name=r.name,
                phone=r.phone,
                current_location=r.current_location,
                latitude=r.latitude,
                longitude=r.longitude,
                is_available=r.is_available,
                max_capacity=r.max_capacity,
                current_assigned_orders=assigned_orders,
                assigned_batch_ids=[b.id for b in active_batches],
                estimated_route_km=route_km,
                vehicle_type=r.vehicle_type,
                rating=r.rating,
            )
        )
    return result
