import os
import secrets
from typing import List, Optional
from fastapi import APIRouter, Cookie, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from ..database import get_db
from ..schemas import RestaurantOut, MenuItemOut
from ..services import restaurant_service
from ..services.swiggy_mcp import mcp_client
from ..services.swiggy_oauth import oauth_manager, DEFAULT_SESSION_ID

router = APIRouter(prefix="/api", tags=["restaurants"])

MCP_SESSION_COOKIE = "swiggy_mcp_sid"


def _get_frontend_url() -> str:
    return os.getenv("FRONTEND_URL", "http://127.0.0.1:5173").rstrip("/")


def _is_production() -> bool:
    return os.getenv("ENVIRONMENT", "development").lower() == "production"


def _resolve_session_id(cookie_sid: Optional[str]) -> str:
    return cookie_sid.strip() if cookie_sid and cookie_sid.strip() else DEFAULT_SESSION_ID


@router.get("/restaurants", response_model=List[RestaurantOut])
async def get_restaurants(
    search: Optional[str] = None,
    veg_only: Optional[bool] = None,
    non_veg_only: Optional[bool] = None,
    budget_friendly: Optional[bool] = None,
    cuisine: Optional[str] = None,
    min_rating: Optional[float] = None,
    swiggy_mcp_sid: Optional[str] = Cookie(default=None),
    db: Session = Depends(get_db),
):
    sid = _resolve_session_id(swiggy_mcp_sid)
    return await restaurant_service.list_restaurants_live(
        db=db,
        search=search,
        veg_only=veg_only,
        non_veg_only=non_veg_only,
        budget_friendly=budget_friendly,
        cuisine=cuisine,
        min_rating=min_rating,
        session_id=sid,
    )


@router.get("/restaurants/{restaurant_id}/menu")
async def get_restaurant_menu(
    restaurant_id: str,
    swiggy_mcp_sid: Optional[str] = Cookie(default=None),
    db: Session = Depends(get_db),
):
    sid = _resolve_session_id(swiggy_mcp_sid)
    data = await restaurant_service.get_restaurant_menu_live(db, restaurant_id, session_id=sid)
    if not data:
        raise HTTPException(status_code=404, detail="Restaurant not found")
    r = data["restaurant"]
    items = [MenuItemOut.model_validate(item) for item in data["items"]]
    return {
        "restaurant": {
            "id": r.id,
            "name": r.name,
            "cuisine": r.cuisine,
            "rating": r.rating,
            "prep_time_mins": r.prep_time_mins,
            "price_for_one": r.price_for_one,
            "is_pure_veg": r.is_pure_veg,
            "is_budget_friendly": r.is_budget_friendly,
            "image_url": r.image_url,
            "address": r.address,
            "latitude": r.latitude,
            "longitude": r.longitude,
            "data_source": data["data_source"],
        },
        "items": items,
        "data_source": data["data_source"],
    }


@router.get("/mcp/status")
def get_mcp_status(swiggy_mcp_sid: Optional[str] = Cookie(default=None)):
    sid = _resolve_session_id(swiggy_mcp_sid)
    return mcp_client.get_status(session_id=sid)


@router.get("/mcp/auth/login")
async def mcp_auth_login(swiggy_mcp_sid: Optional[str] = Cookie(default=None)):
    """Start OAuth 2.1 + PKCE authorization flow with Swiggy MCP."""
    sid = swiggy_mcp_sid.strip() if swiggy_mcp_sid and swiggy_mcp_sid.strip() else secrets.token_urlsafe(24)
    try:
        authorize_url = await oauth_manager.create_authorization_url(session_id=sid)
        return RedirectResponse(url=authorize_url)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to initiate Swiggy OAuth: {exc}")


@router.get("/mcp/auth/callback")
async def mcp_auth_callback(
    code: Optional[str] = None,
    state: Optional[str] = None,
    error: Optional[str] = None,
):
    """Handle OAuth 2.1 redirect callback and store encrypted tokens securely on the backend."""
    frontend_url = _get_frontend_url()
    if error:
        return RedirectResponse(url=f"{frontend_url}/?mcp_error={error}")
    if not code or not state:
        raise HTTPException(status_code=400, detail="Missing OAuth code or state parameter.")
    try:
        result = await oauth_manager.exchange_code(code=code, state=state)
        response = RedirectResponse(url=f"{frontend_url}/?mcp_connected=1")
        is_prod = _is_production()
        response.set_cookie(
            key=MCP_SESSION_COOKIE,
            value=result["session_id"],
            httponly=True,
            secure=is_prod,
            samesite="none" if is_prod else "lax",
            max_age=60 * 60 * 24 * 30,
            path="/",
        )
        return response
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"OAuth token exchange failed: {exc}")


@router.post("/mcp/auth/logout")
async def mcp_auth_logout(swiggy_mcp_sid: Optional[str] = Cookie(default=None)):
    sid = _resolve_session_id(swiggy_mcp_sid)
    await oauth_manager.logout(session_id=sid)
    return {"status": "logged_out", "mcp_configured": False}


@router.get("/mcp/tools")
async def list_mcp_tools(swiggy_mcp_sid: Optional[str] = Cookie(default=None)):
    """Dynamically discover available tools on https://mcp.swiggy.com/food."""
    sid = _resolve_session_id(swiggy_mcp_sid)
    if not oauth_manager.is_authenticated(session_id=sid):
        raise HTTPException(
            status_code=401,
            detail="Not authenticated with Swiggy MCP. Visit /api/mcp/auth/login first.",
        )
    try:
        tools = await mcp_client.list_tools(session_id=sid)
        return {"count": len(tools), "tools": tools}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"MCP list_tools failed: {exc}")


@router.get("/mcp/test-discovery")
async def test_mcp_discovery(
    query: str = Query(default="biryani"),
    swiggy_mcp_sid: Optional[str] = Cookie(default=None),
):
    """
    Test Swiggy Food MCP discovery:
    1. Dynamically discover tools
    2. Call get_addresses
    3. Use a returned addressId to call search_restaurants
    """
    sid = _resolve_session_id(swiggy_mcp_sid)
    if not oauth_manager.is_authenticated(session_id=sid):
        raise HTTPException(
            status_code=401,
            detail="Not authenticated with Swiggy MCP. Visit /api/mcp/auth/login first.",
        )
    try:
        tools = await mcp_client.list_tools(session_id=sid)
        addresses_data = await mcp_client.get_addresses(session_id=sid)
        addresses = addresses_data.get("addresses", [])
        if not addresses:
            return {
                "discovered_tools": [t["name"] for t in tools],
                "addresses_count": 0,
                "restaurants": None,
                "note": "No saved addresses returned by get_addresses.",
            }
        default_id = (
            addresses_data.get("resolution", {}).get("defaultAddressId")
            or addresses[0].get("id")
        )
        restaurants_data = await mcp_client.search_restaurants(
            address_id=default_id,
            query=query,
            session_id=sid,
        )
        return {
            "discovered_tools": [t["name"] for t in tools],
            "address_id_used": default_id,
            "addresses_count": len(addresses),
            "restaurants": restaurants_data,
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"MCP discovery test failed: {exc}")
