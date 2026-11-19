"""Interactive local account bootstrap and recovery; never accepts passwords as arguments."""

import argparse
from getpass import getpass

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.db.session import account_write_lock, engine_for
from apps.api.app.models.auth import User
from apps.api.app.schemas.auth import AccountCredentials, EmailInput
from apps.api.app.services.auth_service import bootstrap_admin, set_password


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["create-admin", "reset-password"])
    args = parser.parse_args()
    try:
        email = EmailInput(email=input("Email: ").strip()).email
        name = input("Display name: ") if args.command == "create-admin" else "Recovery"
        password = getpass("New password (15–128 characters): ")
        if password != getpass("Confirm password: "):
            raise ValueError("Passwords do not match.")
        validated = AccountCredentials(display_name=name, password=password)
        with Session(engine_for(get_settings().database_url)) as db:
            account_write_lock(db)
            if args.command == "create-admin":
                bootstrap_admin(db, email, validated.display_name, password)
            else:
                user = db.scalar(select(User).where(User.email == email))
                if not user or not user.active:
                    raise ValueError("An active account with this email was not found.")
                set_password(db, user, password)
            db.commit()
        print("Account updated. Sign in through the application.")
    except ValidationError as exc:
        parser.exit(
            1,
            "; ".join(error["msg"] for error in exc.errors(include_input=False)) + "\n",
        )
    except (ValueError, RuntimeError) as exc:
        parser.exit(1, f"{exc}\n")
    except HTTPException as exc:
        parser.exit(1, f"{exc.detail}\n")
    except SQLAlchemyError:
        parser.exit(
            1, "Database unavailable. Check DATABASE_URL and apply migrations.\n"
        )


if __name__ == "__main__":
    main()
