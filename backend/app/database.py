import os
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import sessionmaker, declarative_base

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SQLITE_URL = f"sqlite:///{os.path.join(BASE_DIR, 'campus_batches.db')}"


def _normalize_database_url(raw_url: str) -> str:
    url = raw_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://") and "+psycopg" not in url:
        return "postgresql+psycopg://" + url[len("postgresql://") :]
    return url


DATABASE_URL = _normalize_database_url(os.getenv("DATABASE_URL") or DEFAULT_SQLITE_URL)
IS_SQLITE = DATABASE_URL.startswith("sqlite")

engine_kwargs = {"connect_args": {"check_same_thread": False}} if IS_SQLITE else {
    "pool_pre_ping": True,
    "pool_recycle": 300,
}

engine = create_engine(DATABASE_URL, **engine_kwargs)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


def ensure_schema(target_engine=engine) -> None:
    """
    Safe non-destructive schema initialization and additive migration.
    Creates missing tables without wiping existing data.
    """
    Base.metadata.create_all(bind=target_engine)
    inspector = inspect(target_engine)
    # Example safe additive migration check for future columns
    if "restaurants" in inspector.get_table_names():
        cols = {c["name"] for c in inspector.get_columns("restaurants")}
        if "data_source" not in cols:
            with target_engine.begin() as conn:
                conn.execute(text("ALTER TABLE restaurants ADD COLUMN data_source VARCHAR DEFAULT 'simulated'"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
