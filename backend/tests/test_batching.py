from app.database import Base, engine, SessionLocal
from app.seed import reset_and_seed_db
from app.schemas import BatchConfigIn, OrderCreateIn, OrderItemIn, BatchStatusUpdateIn
from app.api.orders import create_order, get_orders, get_order, cancel_order
from app.api.batches import generate_batches, assign_rider, update_batch_status
from app.schemas import AssignRiderIn


def test_full_demo_flow():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        # 1. Reset demo data
        reset_and_seed_db(db)

        # 2. Verify 5 unbatched orders initially
        orders = get_orders(db=db)
        assert len(orders) == 5
        assert all(o.batch_status == "awaiting_batch" for o in orders)

        # 3. Generate batches
        gen = generate_batches(
            config=BatchConfigIn(
                min_batch_size=2,
                max_batch_size=4,
                max_route_distance_km=4.5,
                max_window_duration_mins=30,
            ),
            db=db,
        )
        assert len(gen["created_batches"]) == 2
        batches = gen["batches"]
        assert batches[0].id == "B001"
        assert batches[0].total_orders == 3
        assert batches[0].restaurant_id == "REST-A"
        assert batches[1].id == "B002"
        assert batches[1].total_orders == 2
        assert batches[1].restaurant_id == "REST-B"

        # 4. Verify no duplicate order assignment
        assigned_order_ids = [o.id for b in batches for o in b.orders]
        assert len(assigned_order_ids) == len(set(assigned_order_ids)) == 5

        # 5. Assign rider to B001 and B002
        r1 = assign_rider("B001", AssignRiderIn(), db=db)
        assert r1.rider_id is not None
        r2 = assign_rider("B002", AssignRiderIn(), db=db)
        assert r2.rider_id is not None

        # 6. Update B001 status to dispatched and verify student order tracking updates
        disp = update_batch_status("B001", BatchStatusUpdateIn(status="dispatched"), db=db)
        assert disp.status == "dispatched"

        ord1 = get_order("ORD-1001", db=db)
        assert ord1.tracking_stage == "out_for_delivery"

        # 7. Test student creating a new order & cancelling it
        new_ord = create_order(
            OrderCreateIn(
                student_id="STU-A",
                restaurant_id="REST-C",
                slot_id="SLOT-2000",
                items=[OrderItemIn(item_id="MENU-C1", quantity=1)],
                consent_accepted=True,
            ),
            db=db,
        )
        assert new_ord.discount_amount == 25.0

        cancelled = cancel_order(new_ord.id, db=db)
        assert cancelled.batch_status == "cancelled"

        # Reset back to clean state for demo
        reset_and_seed_db(db)
    finally:
        db.close()


def test_mock_fallback_when_mcp_unauthenticated(monkeypatch):
    import asyncio
    from app.services import restaurant_service
    from app.services.swiggy_mcp import mcp_client

    monkeypatch.setattr(mcp_client, "is_configured", lambda session_id="default": False)
    db = SessionLocal()
    try:
        restaurants = asyncio.run(restaurant_service.list_restaurants_live(db=db))
        assert len(restaurants) >= 3
        assert all(r["data_source"] == "simulated" for r in restaurants)

        menu = asyncio.run(restaurant_service.get_restaurant_menu_live(db=db, restaurant_id="REST-A"))
        assert menu is not None
        assert menu["data_source"] == "simulated"
        assert len(menu["items"]) > 0
    finally:
        db.close()


def test_oauth_db_persistence_and_encryption(monkeypatch):
    import asyncio
    from cryptography.fernet import Fernet
    from app.database import _normalize_database_url, ensure_schema, engine, SessionLocal
    from app.models import OAuthTokenRecord, OAuthPendingState
    from app.services.swiggy_oauth import SwiggyOAuthManager

    # 1. Verify PostgreSQL URL normalization
    assert _normalize_database_url("postgres://u:p@h:5432/db") == "postgresql+psycopg://u:p@h:5432/db"
    assert _normalize_database_url("postgresql://u:p@h:5432/db") == "postgresql+psycopg://u:p@h:5432/db"

    # 2. Verify non-destructive schema check
    ensure_schema(engine)

    # 3. Verify encrypted token persistence across two separate manager instances (simulating 2 workers)
    monkeypatch.setenv("TOKEN_ENCRYPTION_KEY", Fernet.generate_key().decode("ascii"))
    worker1 = SwiggyOAuthManager()
    worker2 = SwiggyOAuthManager()

    test_sid = "test_worker_sid_123"
    worker1._save_session(
        {"access_token": "secret_access_val", "refresh_token": "secret_refresh_val", "expires_in": 3600},
        session_id=test_sid,
    )

    db = SessionLocal()
    try:
        rec = db.query(OAuthTokenRecord).filter(OAuthTokenRecord.session_id == test_sid).first()
        assert rec is not None
        assert "secret_access_val" not in rec.encrypted_payload
        assert "secret_refresh_val" not in rec.encrypted_payload
    finally:
        db.close()

    loaded = worker2._load_session(session_id=test_sid)
    assert loaded is not None
    assert loaded["access_token"] == "secret_access_val"
    assert loaded["refresh_token"] == "secret_refresh_val"

    # Clean up test record
    worker2.clear_session(session_id=test_sid)
    assert worker1.is_authenticated(session_id=test_sid) is False
