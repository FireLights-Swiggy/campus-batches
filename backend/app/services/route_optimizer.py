import math
from typing import List, Dict, Any, Tuple
from ..models import Order, Restaurant


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate great-circle distance between two coordinates in kilometers."""
    r = 6371.0
    d_lat = math.radians(lat2 - lat1)
    d_lon = math.radians(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(lat1))
        * math.cos(math.radians(lat2))
        * math.sin(d_lon / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    # Multiply by 1.35 road/campus-path factor over straight-line distance
    return round(r * c * 1.35, 2)


def compute_batch_route(restaurant: Restaurant, orders: List[Order]) -> Tuple[List[Dict[str, Any]], float, int]:
    """
    Build an optimized campus delivery route:
    Restaurant Pickup -> Nearest-neighbor sequence of unique Hostel stops.
    Returns (route_stops, total_distance_km, estimated_duration_mins).
    """
    stops: List[Dict[str, Any]] = [
        {
            "stop_number": 0,
            "stop_type": "pickup",
            "label": restaurant.name,
            "sublabel": f"Pickup • {restaurant.address}",
            "latitude": restaurant.latitude,
            "longitude": restaurant.longitude,
            "order_ids": [o.id for o in orders],
            "distance_from_prev_km": 0.0,
        }
    ]

    # Group orders by delivery hostel so a rider makes one stop per hostel
    hostel_groups: Dict[str, List[Order]] = {}
    for order in orders:
        hostel_groups.setdefault(order.delivery_hostel, []).append(order)

    unvisited = list(hostel_groups.keys())
    curr_lat, curr_lon = restaurant.latitude, restaurant.longitude
    total_km = 0.0
    stop_idx = 1

    while unvisited:
        # Pick nearest unvisited hostel
        nearest_hostel = min(
            unvisited,
            key=lambda h: haversine_km(
                curr_lat,
                curr_lon,
                hostel_groups[h][0].delivery_latitude,
                hostel_groups[h][0].delivery_longitude,
            ),
        )
        group_orders = hostel_groups[nearest_hostel]
        target_lat = group_orders[0].delivery_latitude
        target_lon = group_orders[0].delivery_longitude
        leg_km = haversine_km(curr_lat, curr_lon, target_lat, target_lon)
        total_km += leg_km

        stops.append(
            {
                "stop_number": stop_idx,
                "stop_type": "delivery",
                "label": group_orders[0].delivery_hostel_name,
                "sublabel": f"Deliver {len(group_orders)} order(s): {', '.join(o.id for o in group_orders)}",
                "latitude": target_lat,
                "longitude": target_lon,
                "order_ids": [o.id for o in group_orders],
                "distance_from_prev_km": leg_km,
            }
        )
        curr_lat, curr_lon = target_lat, target_lon
        unvisited.remove(nearest_hostel)
        stop_idx += 1

    total_km = round(total_km, 2)
    # Estimate ~4 mins per km on campus + 2 mins per delivery stop
    est_mins = max(6, int(round(total_km * 4.5 + len(hostel_groups) * 2.5)))
    return stops, total_km, est_mins
