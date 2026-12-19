import re
from typing import List, Optional, Dict, Any
from sqlalchemy.orm import Session
from ..models import Restaurant, MenuItem, DeliverySlot
from .swiggy_mcp import mcp_client

# Cached selected address_id for the current authenticated MCP session
_cached_address_id: Optional[str] = None


def _parse_price_for_one(cost_for_two: Optional[str]) -> Optional[int]:
    if not cost_for_two:
        return None
    m = re.search(r"(\d+)", cost_for_two.replace(",", ""))
    if m:
        return max(50, int(m.group(1)) // 2)
    return None


async def _resolve_address_id(session_id: str = "default") -> Optional[str]:
    global _cached_address_id
    if _cached_address_id:
        return _cached_address_id
    addrs = await mcp_client.get_addresses(session_id=session_id)
    addr_list = addrs.get("addresses", [])
    if not addr_list:
        return None
    # Prefer IIT Patna or Patna saved address if available, else defaultAddressId
    iitp = next(
        (
            a
            for a in addr_list
            if "iit patna" in (a.get("addressLine", "") + " " + a.get("addressTag", "")).lower()
        ),
        None,
    )
    patna = next(
        (
            a
            for a in addr_list
            if "patna" in (a.get("addressLine", "") + " " + a.get("addressTag", "")).lower()
        ),
        None,
    )
    chosen = iitp or patna
    if chosen and chosen.get("id"):
        _cached_address_id = chosen["id"]
        return _cached_address_id
    default_id = addrs.get("resolution", {}).get("defaultAddressId") or addr_list[0].get("id")
    _cached_address_id = default_id
    return _cached_address_id


def _filter_results(
    items: List[dict],
    search: Optional[str] = None,
    veg_only: Optional[bool] = None,
    non_veg_only: Optional[bool] = None,
    budget_friendly: Optional[bool] = None,
    cuisine: Optional[str] = None,
    min_rating: Optional[float] = None,
) -> List[dict]:
    out = []
    for r in items:
        if veg_only and not r.get("is_pure_veg"):
            continue
        if non_veg_only and r.get("is_pure_veg"):
            continue
        if budget_friendly and not r.get("is_budget_friendly"):
            continue
        if min_rating and (r.get("rating") is None or r["rating"] < min_rating):
            continue
        if search:
            term = search.strip().lower()
            if term not in (r.get("name") or "").lower() and term not in (r.get("cuisine") or "").lower():
                continue
        if cuisine and cuisine.lower() != "all":
            if cuisine.lower() not in (r.get("cuisine") or "").lower():
                continue
        out.append(r)
    return out


def list_restaurants(
    db: Session,
    search: Optional[str] = None,
    veg_only: Optional[bool] = None,
    non_veg_only: Optional[bool] = None,
    budget_friendly: Optional[bool] = None,
    cuisine: Optional[str] = None,
    min_rating: Optional[float] = None,
) -> List[dict]:
    """Simulated SQLite restaurant provider (used as fallback or when unauthenticated)."""
    restaurants = db.query(Restaurant).filter(Restaurant.data_source == "simulated").order_by(Restaurant.id.asc()).all()
    active_slots = [s.label for s in db.query(DeliverySlot).filter(DeliverySlot.is_active.is_(True)).all()]

    items = [
        {
            "id": r.id,
            "name": r.name,
            "cuisine": r.cuisine,
            "rating": r.rating,
            "prep_time_mins": r.prep_time_mins,
            "price_for_one": r.price_for_one,
            "cost_for_two": f"₹{r.price_for_one * 2} for two",
            "availability_status": "OPEN",
            "is_pure_veg": r.is_pure_veg,
            "is_budget_friendly": r.is_budget_friendly,
            "image_url": r.image_url,
            "address": r.address,
            "latitude": r.latitude,
            "longitude": r.longitude,
            "data_source": "simulated",
            "available_slots": active_slots,
        }
        for r in restaurants
    ]
    return _filter_results(items, search, veg_only, non_veg_only, budget_friendly, cuisine, min_rating)


async def list_restaurants_live(
    db: Session,
    search: Optional[str] = None,
    veg_only: Optional[bool] = None,
    non_veg_only: Optional[bool] = None,
    budget_friendly: Optional[bool] = None,
    cuisine: Optional[str] = None,
    min_rating: Optional[float] = None,
    session_id: str = "default",
) -> List[dict]:
    """
    Uses live Swiggy Food MCP search_restaurants when authenticated;
    falls back gracefully to seeded SQLite restaurants if unauthenticated or on error.
    """
    if not mcp_client.is_configured(session_id=session_id):
        return list_restaurants(db, search, veg_only, non_veg_only, budget_friendly, cuisine, min_rating)

    active_slots = [s.label for s in db.query(DeliverySlot).filter(DeliverySlot.is_active.is_(True)).all()]
    try:
        address_id = await _resolve_address_id(session_id=session_id)
        if not address_id:
            return list_restaurants(db, search, veg_only, non_veg_only, budget_friendly, cuisine, min_rating)

        query_term = (search or (cuisine if cuisine and cuisine != "All" else None) or "biryani").strip()
        mcp_data = await mcp_client.search_restaurants(address_id=address_id, query=query_term, session_id=session_id)
        raw_restaurants = mcp_data.get("restaurants", [])
        if not raw_restaurants:
            return list_restaurants(db, search, veg_only, non_veg_only, budget_friendly, cuisine, min_rating)

        live_items: List[dict] = []
        for idx, raw in enumerate(raw_restaurants):
            rid = str(raw["id"])
            cuisines_list = raw.get("cuisines") or []
            cuisine_str = ", ".join(cuisines_list) if isinstance(cuisines_list, list) else str(cuisines_list)
            cost_for_two = raw.get("costForTwo")
            price_one = _parse_price_for_one(cost_for_two)
            prep_mins = raw.get("deliveryTimeMinutes")
            rating = raw.get("avgRating")
            image_url = raw.get("imageUrl")
            area_name = raw.get("areaName") or ""
            avail = raw.get("availabilityStatus")
            # Simulated campus hub coordinates for Operations map compatibility
            lat = 25.5390 + (idx % 3) * 0.0012
            lon = 84.8480 + (idx % 4) * 0.0018

            # Upsert into SQLite so checkout & batching work seamlessly
            existing = db.query(Restaurant).filter(Restaurant.id == rid).first()
            if existing:
                existing.name = raw.get("name", existing.name)
                existing.cuisine = cuisine_str or existing.cuisine
                if rating is not None:
                    existing.rating = float(rating)
                if prep_mins is not None:
                    existing.prep_time_mins = int(prep_mins)
                if price_one is not None:
                    existing.price_for_one = price_one
                if image_url:
                    existing.image_url = image_url
                existing.address = area_name or existing.address
                existing.data_source = "swiggy_mcp"
            else:
                db.add(
                    Restaurant(
                        id=rid,
                        name=raw.get("name", f"Restaurant {rid}"),
                        cuisine=cuisine_str or "Multi-Cuisine",
                        rating=float(rating) if rating is not None else 4.0,
                        prep_time_mins=int(prep_mins) if prep_mins is not None else 25,
                        price_for_one=price_one if price_one is not None else 180,
                        is_pure_veg=False,
                        is_budget_friendly=(price_one is not None and price_one <= 160),
                        image_url=image_url or "",
                        address=area_name or "Swiggy Live Partner",
                        latitude=lat,
                        longitude=lon,
                        data_source="swiggy_mcp",
                    )
                )

            live_items.append(
                {
                    "id": rid,
                    "name": raw.get("name"),
                    "cuisine": cuisine_str,
                    "rating": float(rating) if rating is not None else None,
                    "prep_time_mins": int(prep_mins) if prep_mins is not None else None,
                    "price_for_one": price_one,
                    "cost_for_two": cost_for_two,
                    "availability_status": avail,
                    "is_pure_veg": False,
                    "is_budget_friendly": bool(price_one is not None and price_one <= 160),
                    "image_url": image_url,
                    "address": area_name,
                    "latitude": lat,
                    "longitude": lon,
                    "data_source": "swiggy_mcp",
                    "available_slots": active_slots,
                }
            )
        db.commit()
        return _filter_results(live_items, search, veg_only, non_veg_only, budget_friendly, cuisine, min_rating)
    except Exception:
        # Graceful fallback to simulated campus data if MCP fails
        return list_restaurants(db, search, veg_only, non_veg_only, budget_friendly, cuisine, min_rating)


def get_restaurant_menu(db: Session, restaurant_id: str) -> Optional[dict]:
    restaurant = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
    if not restaurant:
        return None
    items = (
        db.query(MenuItem)
        .filter(MenuItem.restaurant_id == restaurant_id)
        .order_by(MenuItem.category.asc(), MenuItem.id.asc())
        .all()
    )
    return {
        "restaurant": restaurant,
        "items": items,
        "data_source": restaurant.data_source or "simulated",
    }


async def get_restaurant_menu_live(db: Session, restaurant_id: str, session_id: str = "default") -> Optional[dict]:
    """
    Retrieves live menu via Swiggy Food MCP get_restaurant_menu when authenticated
    and restaurant_id is not a seeded simulated REST-* ID; falls back gracefully.
    """
    if mcp_client.is_configured(session_id=session_id) and not restaurant_id.startswith("REST-"):
        try:
            address_id = await _resolve_address_id(session_id=session_id)
            if address_id:
                mcp_menu = await mcp_client.get_restaurant_menu(
                    restaurant_id=restaurant_id,
                    address_id=address_id,
                    session_id=session_id,
                )
                r_raw = mcp_menu.get("restaurant", {})
                categories = mcp_menu.get("categories", [])

                rest_obj = db.query(Restaurant).filter(Restaurant.id == restaurant_id).first()
                cuisines_list = r_raw.get("cuisines") or []
                cuisine_str = ", ".join(cuisines_list) if isinstance(cuisines_list, list) else str(cuisines_list)
                if not rest_obj:
                    rest_obj = Restaurant(
                        id=restaurant_id,
                        name=r_raw.get("name", f"Restaurant {restaurant_id}"),
                        cuisine=cuisine_str or "Multi-Cuisine",
                        rating=float(r_raw.get("avgRating") or 4.0),
                        prep_time_mins=int(r_raw.get("deliveryTime") or 25),
                        price_for_one=_parse_price_for_one(r_raw.get("costForTwoMessage")) or 180,
                        is_pure_veg=False,
                        is_budget_friendly=False,
                        image_url=r_raw.get("imageUrl") or "",
                        address=r_raw.get("address") or r_raw.get("areaName") or "",
                        latitude=25.5395,
                        longitude=84.8495,
                        data_source="swiggy_mcp",
                    )
                    db.add(rest_obj)
                    db.flush()

                menu_objs: List[MenuItem] = []
                for cat in categories:
                    cat_title = cat.get("title") or "Menu"
                    for item in cat.get("items", []):
                        item_id = str(item["id"])
                        price = float(item.get("price") or 0)
                        if price <= 0:
                            continue
                        is_veg = bool(item.get("isVeg", True))
                        is_best = bool(item.get("isBestseller", False))
                        desc = item.get("description") or ""
                        img = item.get("imageUrl") or ""

                        existing_item = db.query(MenuItem).filter(MenuItem.id == item_id).first()
                        if existing_item:
                            existing_item.name = item.get("name", existing_item.name)
                            existing_item.category = cat_title
                            existing_item.description = desc
                            existing_item.price = price
                            existing_item.is_veg = is_veg
                            existing_item.image_url = img
                            existing_item.is_bestseller = is_best
                            menu_objs.append(existing_item)
                        else:
                            new_item = MenuItem(
                                id=item_id,
                                restaurant_id=restaurant_id,
                                name=item.get("name", "Menu Item"),
                                category=cat_title,
                                description=desc,
                                price=price,
                                is_veg=is_veg,
                                prep_time_mins=rest_obj.prep_time_mins or 20,
                                image_url=img,
                                is_bestseller=is_best,
                            )
                            db.add(new_item)
                            menu_objs.append(new_item)

                db.commit()
                return {
                    "restaurant": rest_obj,
                    "items": menu_objs,
                    "data_source": "swiggy_mcp",
                }
        except Exception:
            pass

    return get_restaurant_menu(db, restaurant_id)
