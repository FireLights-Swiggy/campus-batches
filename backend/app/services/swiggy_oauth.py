import base64
import hashlib
import json
import os
import secrets
import time
from datetime import datetime, timedelta
from typing import Any, Dict, Optional
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken

from ..database import SessionLocal, BASE_DIR
from ..models import OAuthClientRecord, OAuthPendingState, OAuthTokenRecord

SWIGGY_MCP_BASE = "https://mcp.swiggy.com"
AUTHORIZE_URL = f"{SWIGGY_MCP_BASE}/auth/authorize"
TOKEN_URL = f"{SWIGGY_MCP_BASE}/auth/token"
REGISTER_URL = f"{SWIGGY_MCP_BASE}/auth/register"
LOGOUT_URL = f"{SWIGGY_MCP_BASE}/auth/logout"

DEFAULT_SESSION_ID = "default"
STATE_TTL_MINUTES = 10


def get_redirect_uri() -> str:
    return os.getenv(
        "SWIGGY_MCP_REDIRECT_URI",
        "http://127.0.0.1:8000/api/mcp/auth/callback",
    ).strip()


def _get_fernet() -> Fernet:
    raw_key = os.getenv("TOKEN_ENCRYPTION_KEY", "").strip()
    env = os.getenv("ENVIRONMENT", "development").lower()
    if not raw_key:
        if env == "production":
            raise RuntimeError("TOKEN_ENCRYPTION_KEY environment variable must be set in production.")
        # Local development fallback key derived deterministically from workspace path
        digest = hashlib.sha256(f"dev-only:{BASE_DIR}".encode("utf-8")).digest()
        return Fernet(base64.urlsafe_b64encode(digest))
    try:
        return Fernet(raw_key.encode("utf-8"))
    except Exception:
        # Derive a valid 32-byte Fernet key if user provided an arbitrary passphrase
        digest = hashlib.sha256(raw_key.encode("utf-8")).digest()
        return Fernet(base64.urlsafe_b64encode(digest))


def _generate_pkce_pair() -> tuple[str, str]:
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode("ascii")
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    return verifier, challenge


class SwiggyOAuthManager:
    """
    Production-ready OAuth 2.1 + PKCE manager for Swiggy MCP.
    - Persists DCR client_id, pending PKCE states, and Fernet-encrypted tokens in SQLAlchemy DB
      (PostgreSQL in production, SQLite locally), safe across multiple workers and restarts.
    - Never exposes tokens, client secrets, or encryption keys to the frontend or logs.
    """

    def _save_session(self, token_data: Dict[str, Any], session_id: str = DEFAULT_SESSION_ID) -> None:
        expires_in = int(token_data.get("expires_in", 432000))
        payload = {
            "access_token": token_data["access_token"],
            "refresh_token": token_data.get("refresh_token"),
            "token_type": token_data.get("token_type", "Bearer"),
            "scope": token_data.get("scope", "mcp:tools mcp:resources"),
            "expires_at": time.time() + expires_in,
        }
        encrypted = _get_fernet().encrypt(json.dumps(payload).encode("utf-8")).decode("ascii")
        db = SessionLocal()
        try:
            rec = db.query(OAuthTokenRecord).filter(OAuthTokenRecord.session_id == session_id).first()
            if rec:
                rec.encrypted_payload = encrypted
                rec.updated_at = datetime.utcnow()
            else:
                db.add(OAuthTokenRecord(session_id=session_id, encrypted_payload=encrypted))
            db.commit()
        finally:
            db.close()

    def _load_session(self, session_id: str = DEFAULT_SESSION_ID) -> Optional[Dict[str, Any]]:
        db = SessionLocal()
        try:
            rec = db.query(OAuthTokenRecord).filter(OAuthTokenRecord.session_id == session_id).first()
            if not rec and session_id != DEFAULT_SESSION_ID:
                rec = db.query(OAuthTokenRecord).filter(OAuthTokenRecord.session_id == DEFAULT_SESSION_ID).first()
            if rec:
                try:
                    raw = _get_fernet().decrypt(rec.encrypted_payload.encode("ascii")).decode("utf-8")
                    return json.loads(raw)
                except (InvalidToken, Exception):
                    return None
        finally:
            db.close()

        env_token = os.getenv("SWIGGY_MCP_TOKEN", "").strip()
        if env_token:
            return {
                "access_token": env_token,
                "refresh_token": os.getenv("SWIGGY_MCP_REFRESH_TOKEN"),
                "expires_at": time.time() + 3600,
                "scope": "mcp:tools",
            }
        return None

    def clear_session(self, session_id: str = DEFAULT_SESSION_ID) -> None:
        db = SessionLocal()
        try:
            db.query(OAuthTokenRecord).filter(OAuthTokenRecord.session_id == session_id).delete()
            if session_id != DEFAULT_SESSION_ID:
                db.query(OAuthTokenRecord).filter(OAuthTokenRecord.session_id == DEFAULT_SESSION_ID).delete()
            db.commit()
        finally:
            db.close()

    async def _get_or_register_client_id(self, redirect_uri: str) -> str:
        env_client_id = os.getenv("SWIGGY_MCP_CLIENT_ID", "").strip()
        if env_client_id:
            return env_client_id

        db = SessionLocal()
        try:
            existing = db.query(OAuthClientRecord).filter(OAuthClientRecord.redirect_uri == redirect_uri).first()
            if existing:
                return existing.client_id
        finally:
            db.close()

        payload = {
            "client_name": "Swiggy Campus Batches",
            "redirect_uris": [redirect_uri],
            "grant_types": ["authorization_code", "refresh_token"],
            "response_types": ["code"],
            "token_endpoint_auth_method": "none",
            "scope": "mcp:tools mcp:resources",
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(REGISTER_URL, json=payload)
            resp.raise_for_status()
            client_id = resp.json()["client_id"]

        db = SessionLocal()
        try:
            existing = db.query(OAuthClientRecord).filter(OAuthClientRecord.redirect_uri == redirect_uri).first()
            if not existing:
                db.add(OAuthClientRecord(redirect_uri=redirect_uri, client_id=client_id))
                db.commit()
        finally:
            db.close()
        return client_id

    async def create_authorization_url(
        self,
        redirect_uri: Optional[str] = None,
        session_id: str = DEFAULT_SESSION_ID,
    ) -> str:
        target_redirect = redirect_uri or get_redirect_uri()
        client_id = await self._get_or_register_client_id(target_redirect)
        verifier, challenge = _generate_pkce_pair()
        state = secrets.token_urlsafe(24)

        db = SessionLocal()
        try:
            cutoff = datetime.utcnow() - timedelta(minutes=STATE_TTL_MINUTES)
            db.query(OAuthPendingState).filter(OAuthPendingState.created_at < cutoff).delete()
            db.add(
                OAuthPendingState(
                    state=state,
                    code_verifier=verifier,
                    redirect_uri=target_redirect,
                    client_id=client_id,
                    session_id=session_id,
                )
            )
            db.commit()
        finally:
            db.close()

        params = {
            "response_type": "code",
            "client_id": client_id,
            "redirect_uri": target_redirect,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "state": state,
            "scope": "mcp:tools mcp:resources",
        }
        return f"{AUTHORIZE_URL}?{urlencode(params)}"

    async def exchange_code(self, code: str, state: str) -> Dict[str, Any]:
        db = SessionLocal()
        try:
            pending = db.query(OAuthPendingState).filter(OAuthPendingState.state == state).first()
            if not pending:
                raise ValueError("Invalid or expired OAuth state parameter.")
            if pending.created_at < datetime.utcnow() - timedelta(minutes=STATE_TTL_MINUTES):
                db.delete(pending)
                db.commit()
                raise ValueError("OAuth state expired. Please restart authorization.")
            verifier = pending.code_verifier
            redirect_uri = pending.redirect_uri
            client_id = pending.client_id
            session_id = pending.session_id
            db.delete(pending)
            db.commit()
        finally:
            db.close()

        payload = {
            "grant_type": "authorization_code",
            "code": code,
            "code_verifier": verifier,
            "redirect_uri": redirect_uri,
            "client_id": client_id,
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(TOKEN_URL, json=payload)
            resp.raise_for_status()
            token_data = resp.json()
            self._save_session(token_data, session_id=session_id)
            return {
                "authenticated": True,
                "session_id": session_id,
                "expires_in": token_data.get("expires_in"),
            }

    async def refresh_access_token(self, session_id: str = DEFAULT_SESSION_ID) -> Optional[str]:
        session = self._load_session(session_id=session_id)
        if not session or not session.get("refresh_token"):
            return None

        payload = {
            "grant_type": "refresh_token",
            "refresh_token": session["refresh_token"],
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(TOKEN_URL, json=payload)
            if resp.status_code != 200:
                self.clear_session(session_id=session_id)
                return None
            token_data = resp.json()
            self._save_session(token_data, session_id=session_id)
            return token_data["access_token"]

    async def get_valid_access_token(self, session_id: str = DEFAULT_SESSION_ID) -> Optional[str]:
        session = self._load_session(session_id=session_id)
        if not session:
            return None
        expires_at = float(session.get("expires_at", 0))
        if time.time() >= (expires_at - 60):
            return await self.refresh_access_token(session_id=session_id)
        return session.get("access_token")

    async def logout(self, session_id: str = DEFAULT_SESSION_ID) -> None:
        token = await self.get_valid_access_token(session_id=session_id)
        if token:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    await client.post(LOGOUT_URL, headers={"Authorization": f"Bearer {token}"})
            except Exception:
                pass
        self.clear_session(session_id=session_id)

    def is_authenticated(self, session_id: str = DEFAULT_SESSION_ID) -> bool:
        session = self._load_session(session_id=session_id)
        return bool(session and session.get("access_token"))


oauth_manager = SwiggyOAuthManager()
