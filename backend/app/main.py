import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Depends, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from .database import engine, SessionLocal, get_db, ensure_schema, IS_SQLITE
from .models import Restaurant
from .seed import reset_and_seed_db
from .api import students, restaurants, orders, batches, riders, analytics
from .services.swiggy_mcp import mcp_client

ENVIRONMENT = os.getenv("ENVIRONMENT", "development").lower()
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://127.0.0.1:5173").rstrip("/")
ADMIN_RESET_KEY = os.getenv("ADMIN_RESET_KEY", "").strip()


def _get_allowed_origins() -> list[str]:
    if ENVIRONMENT == "production":
        return [FRONTEND_URL]
    return list({FRONTEND_URL, "http://localhost:5173", "http://127.0.0.1:5173"})


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_schema(engine)
    db = SessionLocal()
    try:
        if db.query(Restaurant).count() == 0:
            reset_and_seed_db(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Swiggy Campus Batches API",
    description="Competition prototype API for Swiggy Food for Thought 2.0 — Campus Batch Pre-Ordering & Operations",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_allowed_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Admin-Key"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


app.include_router(students.router)
app.include_router(restaurants.router)
app.include_router(orders.router)
app.include_router(batches.router)
app.include_router(riders.router)
app.include_router(analytics.router)


@app.get("/api/health")
def health_check():
    mcp_status = mcp_client.get_status()
    return {
        "status": "ok",
        "service": "Swiggy Campus Batches Prototype",
        "environment": ENVIRONMENT,
        "database_backend": "sqlite" if IS_SQLITE else "postgresql",
        "swiggy_mcp": {
            "connected": mcp_status["connected"],
            "authenticated": mcp_status["authenticated"],
            "mode": mcp_status["mode"],
            "action_required": mcp_status["action_required"],
        },
    }


@app.post("/api/demo/reset")
def reset_demo(
    x_admin_key: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    if ENVIRONMENT == "production":
        if not ADMIN_RESET_KEY or x_admin_key != ADMIN_RESET_KEY:
            raise HTTPException(
                status_code=403,
                detail="Demo reset is protected in production. Provide a valid X-Admin-Key header.",
            )
    reset_and_seed_db(db)
    return {"status": "reset_complete", "message": "Demo data reset to 5 unbatched pre-orders."}
