"""Runtime settings; schema generation does not require a running database."""

import os
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from sqlalchemy.engine import make_url

load_dotenv(Path(__file__).resolve().parents[4] / ".env")


@dataclass(frozen=True)
class Settings:
    database_url: str
    origin: str
    production: bool


def get_settings() -> Settings:
    production = os.getenv("APP_ENV", "development") != "development"
    origin = os.getenv("APP_ORIGIN", "")
    parsed = urlsplit(origin)
    if (
        parsed.scheme not in {"http", "https"}
        or not parsed.netloc
        or parsed.path
        or parsed.query
        or parsed.fragment
        or parsed.username
    ):
        raise RuntimeError(
            "Set APP_ORIGIN to the browser origin, without a trailing slash."
        )
    if production and parsed.scheme != "https":
        raise RuntimeError("APP_ORIGIN must use HTTPS outside development.")
    database_url = os.getenv("DATABASE_URL", "")
    try:
        url = make_url(database_url)
        if url.get_backend_name() != "postgresql":
            raise ValueError()
    except Exception:
        raise RuntimeError("Set DATABASE_URL to a PostgreSQL connection URL.") from None
    return Settings(
        str(
            url.set(drivername="postgresql+psycopg").render_as_string(
                hide_password=False
            )
        ),
        origin,
        production,
    )
