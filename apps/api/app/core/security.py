import secrets
from dataclasses import dataclass

from fastapi import Depends, HTTPException, Request, Security
from fastapi.security import APIKeyCookie
from sqlalchemy import select
from sqlalchemy.orm import Session

from apps.api.app.db.session import account_write_lock, get_db
from apps.api.app.models.auth import AuthSession, User
from apps.api.app.services.auth_service import COOKIE_NAME, digest, now


cookie_scheme = APIKeyCookie(name=COOKIE_NAME, auto_error=False)


@dataclass
class Identity:
    user: User
    session: AuthSession


def current_identity(
    request: Request,
    db: Session = Depends(get_db),
    token: str | None = Security(cookie_scheme),
) -> Identity:
    row = (
        db.execute(
            select(AuthSession, User)
            .join(User)
            .where(
                AuthSession.token_hash == digest(token),
                AuthSession.expires_at > now(),
                User.active.is_(True),
            )
        ).first()
        if token
        else None
    )
    if not row:
        raise HTTPException(401, "Sign in to continue.")
    session, user = row
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        if not secrets.compare_digest(
            request.headers.get("X-CSRF-Token", ""), session.csrf_token
        ):
            raise HTTPException(
                403, "Your security token is invalid. Refresh and try again."
            )
    return Identity(user, session)


def account_writer(
    request: Request,
    db: Session = Depends(get_db),
    token: str | None = Security(cookie_scheme),
) -> Identity:
    account_write_lock(db)
    return current_identity(request, db, token)


def admin_reader(identity: Identity = Depends(current_identity)) -> Identity:
    if identity.user.role != "admin":
        raise HTTPException(403, "Admin access required.")
    return identity


def admin_writer(identity: Identity = Depends(account_writer)) -> Identity:
    return admin_reader(identity)
