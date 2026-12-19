import json
from typing import Any, Dict, List, Optional

import httpx2
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client, create_mcp_http_client

from .swiggy_oauth import oauth_manager, DEFAULT_SESSION_ID

SWIGGY_FOOD_MCP_URL = "https://mcp.swiggy.com/food"

# Allowed read-only discovery tools (never place_food_order or payments)
ALLOWED_DISCOVERY_TOOLS = {
    "get_addresses",
    "search_restaurants",
    "get_restaurant_menu",
    "search_menu",
    "fetch_food_coupons",
}


def _failed(payload: Any) -> bool:
    return isinstance(payload, dict) and payload.get("success") is False and payload.get("error") is not None


def read_tool_data(result: Any) -> Any:
    """
    Official Swiggy Builders Club tool result parser:
    Reads machine-readable data from structuredContent / structured_content first,
    falling back to the JSON envelope in content[0].text when missing.
    """
    structured = getattr(result, "structured_content", None) or getattr(result, "structuredContent", None)
    is_error = getattr(result, "is_error", False) or getattr(result, "isError", False)
    content_blocks = getattr(result, "content", None) or []
    text = next((b.text for b in content_blocks if getattr(b, "type", None) == "text"), None)

    envelope = None
    if text:
        try:
            envelope = json.loads(text)
        except json.JSONDecodeError:
            pass

    if is_error or _failed(structured) or _failed(envelope):
        error = (structured or {}).get("error") or (envelope or {}).get("error")
        message = error.get("message") if isinstance(error, dict) else error
        raise RuntimeError(message or text or "MCP tool call failed")

    if structured:
        return structured

    if isinstance(envelope, dict):
        siblings = {k: v for k, v in envelope.items() if k not in ("success", "message", "data")}
        if "data" not in envelope:
            return siblings
        data = envelope["data"]
        return {**siblings, **data} if isinstance(data, dict) else data

    raise ValueError("Tool result has no machine-readable payload")


class SwiggyFoodMCPClient:
    """
    Official Python MCP SDK client for Swiggy Food (https://mcp.swiggy.com/food).
    Uses Streamable HTTP transport with OAuth 2.1 + PKCE Bearer tokens.
    """

    def __init__(self) -> None:
        self._discovered_tools: List[Dict[str, Any]] = []

    def is_configured(self, session_id: str = DEFAULT_SESSION_ID) -> bool:
        return oauth_manager.is_authenticated(session_id=session_id)

    def get_status(self, session_id: str = DEFAULT_SESSION_ID) -> Dict[str, Any]:
        authenticated = self.is_configured(session_id=session_id)
        return {
            "endpoint": SWIGGY_FOOD_MCP_URL,
            "mcp_configured": authenticated,
            "connected": authenticated,
            "authenticated": authenticated,
            "authorization_required": not authenticated,
            "login_url": "/api/mcp/auth/login",
            "auth_protocol": "OAuth 2.1 + PKCE (RFC 7591 DCR)",
            "sdk": "Official Python MCP SDK (streamable_http_client + ClientSession)",
            "mode": "live_mcp" if authenticated else "simulated_fallback",
            "discovered_tools": [t["name"] for t in self._discovered_tools],
            "action_required": (
                None
                if authenticated
                else "Authorize Swiggy account via OAuth 2.1 + PKCE (Phone + OTP) at /api/mcp/auth/login."
            ),
            "note": (
                "Authenticated via OAuth 2.1 + PKCE; live Swiggy Food MCP discovery enabled (read-only)."
                if authenticated
                else "Not authenticated with Swiggy MCP. Click 'Connect Swiggy MCP' to authorize; using simulated data as fallback."
            ),
        }

    async def _run_with_session(self, fn, session_id: str = DEFAULT_SESSION_ID):
        token = await oauth_manager.get_valid_access_token(session_id=session_id)
        if not token:
            raise PermissionError("Not authenticated with Swiggy Food MCP.")

        try:
            headers = {"Authorization": f"Bearer {token}"}
            async with create_mcp_http_client(headers=headers) as http_client:
                async with streamable_http_client(SWIGGY_FOOD_MCP_URL, http_client=http_client) as (read, write):
                    async with ClientSession(read, write) as session:
                        await session.initialize()
                        return await fn(session)
        except BaseException as exc:
            while hasattr(exc, "exceptions") and exc.exceptions:
                exc = exc.exceptions[0]
            if "401" in str(exc) or "-32001" in str(exc):
                new_token = await oauth_manager.refresh_access_token(session_id=session_id)
                if new_token:
                    headers = {"Authorization": f"Bearer {new_token}"}
                    async with create_mcp_http_client(headers=headers) as http_client:
                        async with streamable_http_client(SWIGGY_FOOD_MCP_URL, http_client=http_client) as (read, write):
                            async with ClientSession(read, write) as session:
                                await session.initialize()
                                return await fn(session)
            raise RuntimeError(str(exc)) from exc

    async def list_tools(self, session_id: str = DEFAULT_SESSION_ID) -> List[Dict[str, Any]]:
        async def _op(session: ClientSession):
            tools_res = await session.list_tools()
            tools = [
                {
                    "name": t.name,
                    "description": t.description,
                    "inputSchema": getattr(t, "input_schema", None) or getattr(t, "inputSchema", {}),
                }
                for t in tools_res.tools
            ]
            self._discovered_tools = tools
            return tools

        return await self._run_with_session(_op, session_id=session_id)

    async def call_discovery_tool(
        self,
        tool_name: str,
        arguments: Dict[str, Any],
        session_id: str = DEFAULT_SESSION_ID,
    ) -> Any:
        if tool_name not in ALLOWED_DISCOVERY_TOOLS:
            raise PermissionError(
                f"Tool '{tool_name}' is blocked in this prototype. Only read-only discovery tools are allowed."
            )

        async def _op(session: ClientSession):
            if not self._discovered_tools:
                tools_res = await session.list_tools()
                self._discovered_tools = [
                    {
                        "name": t.name,
                        "description": t.description,
                        "inputSchema": getattr(t, "input_schema", None) or getattr(t, "inputSchema", {}),
                    }
                    for t in tools_res.tools
                ]
            available_names = {t["name"] for t in self._discovered_tools}
            if tool_name not in available_names:
                raise RuntimeError(f"Tool '{tool_name}' is not available in this MCP session.")

            result = await session.call_tool(tool_name, arguments)
            return read_tool_data(result)

        return await self._run_with_session(_op, session_id=session_id)

    async def get_addresses(self, session_id: str = DEFAULT_SESSION_ID) -> Dict[str, Any]:
        return await self.call_discovery_tool("get_addresses", {}, session_id=session_id)

    async def search_restaurants(
        self,
        address_id: str,
        query: str = "biryani",
        session_id: str = DEFAULT_SESSION_ID,
    ) -> Dict[str, Any]:
        return await self.call_discovery_tool(
            "search_restaurants",
            {"addressId": address_id, "query": query},
            session_id=session_id,
        )

    async def get_restaurant_menu(
        self,
        restaurant_id: str,
        address_id: str,
        session_id: str = DEFAULT_SESSION_ID,
    ) -> Dict[str, Any]:
        return await self.call_discovery_tool(
            "get_restaurant_menu",
            {"restaurantId": restaurant_id, "addressId": address_id},
            session_id=session_id,
        )


mcp_client = SwiggyFoodMCPClient()
