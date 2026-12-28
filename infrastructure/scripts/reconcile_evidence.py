"""Check the private evidence store against the configured PostgreSQL database."""

import argparse

from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.db.session import engine_for
from apps.api.app.services.evidence import reconcile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--remove-orphans",
        action="store_true",
        help="Delete unreferenced evidence and incomplete writes.",
    )
    args = parser.parse_args()
    with Session(engine_for(get_settings().database_url)) as db, db.begin():
        missing, orphans = reconcile(db, remove_orphans=args.remove_orphans)
    print(
        f"{missing} unavailable, {orphans} orphan files {'removed' if args.remove_orphans else 'found'}"
    )


if __name__ == "__main__":
    main()
