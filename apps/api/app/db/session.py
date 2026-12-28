from functools import lru_cache

from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings


@lru_cache(maxsize=8)
def engine_for(database_url: str):
    return create_engine(database_url, pool_pre_ping=True, hide_parameters=True)


def get_db():
    with Session(engine_for(get_settings().database_url)) as db:
        yield db


def account_write_lock(db: Session):
    # Serialize staff mutations across workers, including last-admin checks.
    db.execute(text("SELECT pg_advisory_xact_lock(73210951)"))


def retention_read_lock(db: Session):
    # A cleanup decision must see either side of a hold, correction or policy change.
    db.execute(text("SELECT pg_advisory_xact_lock_shared(73210953)"))
