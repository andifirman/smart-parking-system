import secrets
from datetime import timedelta
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from apps.api.app.core.config import get_settings
from apps.api.app.core.security import (
    Identity,
    account_writer,
    admin_reader,
    admin_writer,
    current_identity,
)
from apps.api.app.db.session import account_write_lock, get_db
from apps.api.app.models.auth import AuthSession, Invitation, PasswordReset, User
from apps.api.app.schemas.auth import (
    AcceptInvitation,
    ChangePassword,
    InvitationPreview,
    InvitationPublic,
    InviteInput,
    LinkPublic,
    LoginInput,
    Message,
    ResetPassword,
    ResetPreview,
    SessionPublic,
    TokenInput,
    UserPublic,
    UserUpdate,
)
from apps.api.app.services import auth_service as service

router = APIRouter()


def session_response(identity: Identity) -> SessionPublic:
    return SessionPublic(
        user=UserPublic.model_validate(identity.user),
        csrf_token=identity.session.csrf_token,
        expires_at=identity.session.expires_at,
    )


def clear_cookie(response: Response):
    response.delete_cookie(
        service.COOKIE_NAME,
        path="/",
        httponly=True,
        secure=get_settings().production,
        samesite="lax",
    )


def find_user(db: Session, user_id: UUID):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found.")
    return user


@router.post("/api/auth/login", response_model=SessionPublic)
def login(
    body: LoginInput,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
):
    account_write_lock(db)
    user = service.authenticate(
        db,
        body.email,
        body.password,
        request.client.host if request.client else "unknown",
    )
    old = request.cookies.get(service.COOKIE_NAME)
    if old:
        db.execute(
            delete(AuthSession).where(AuthSession.token_hash == service.digest(old))
        )
    token, session = service.create_session(db, user)
    result = session_response(Identity(user, session))
    db.commit()
    response.set_cookie(
        service.COOKIE_NAME,
        token,
        max_age=12 * 60 * 60,
        path="/",
        httponly=True,
        secure=get_settings().production,
        samesite="lax",
    )
    return result


@router.get("/api/auth/session", response_model=SessionPublic)
def get_session(identity: Identity = Depends(current_identity)):
    return session_response(identity)


@router.post("/api/auth/logout", response_model=Message)
def logout(
    response: Response,
    identity: Identity = Depends(account_writer),
    db: Session = Depends(get_db),
):
    db.delete(identity.session)
    db.commit()
    clear_cookie(response)
    return {"detail": "Signed out."}


@router.post("/api/auth/password", response_model=Message)
def change_password(
    body: ChangePassword,
    request: Request,
    response: Response,
    identity: Identity = Depends(account_writer),
    db: Session = Depends(get_db),
):
    keys = service.throttle_keys(
        identity.user.email, request.client.host if request.client else "unknown"
    )
    service.check_throttle(db, keys)
    if not service.password_hasher.verify(
        body.current_password, identity.user.password_hash
    ):
        service.record_failure(db, keys)
        raise HTTPException(400, "Current password is incorrect.")
    service.set_password(db, identity.user, body.password)
    db.commit()
    clear_cookie(response)
    return {"detail": "Password changed. Sign in with your new password."}


@router.post("/api/auth/invitation-preview", response_model=InvitationPreview)
def preview_invitation(body: TokenInput, db: Session = Depends(get_db)):
    invite = service.valid_invitation(db, body.token)
    return {"email": invite.email, "role": invite.role, "expires_at": invite.expires_at}


@router.post("/api/auth/accept-invitation", response_model=Message, status_code=201)
def accept_invitation(body: AcceptInvitation, db: Session = Depends(get_db)):
    account_write_lock(db)
    service.accept_invitation(db, body.token, body.display_name, body.password)
    db.commit()
    return {"detail": "Account created. Sign in to continue."}


@router.post("/api/auth/reset-preview", response_model=ResetPreview)
def preview_reset(body: TokenInput, db: Session = Depends(get_db)):
    reset, user = service.valid_reset(db, body.token)
    return {"email": user.email, "expires_at": reset.expires_at}


@router.post("/api/auth/reset-password", response_model=Message)
def reset_password(body: ResetPassword, db: Session = Depends(get_db)):
    account_write_lock(db)
    _, user = service.valid_reset(db, body.token)
    service.set_password(db, user, body.password)
    db.commit()
    return {"detail": "Password reset. Sign in with your new password."}


@router.get("/api/admin/users", response_model=list[UserPublic])
def list_users(
    _identity: Identity = Depends(admin_reader), db: Session = Depends(get_db)
):
    return list(db.scalars(select(User).order_by(User.created_at, User.id)))


@router.patch("/api/admin/users/{user_id}", response_model=UserPublic)
def update_user(
    user_id: UUID,
    body: UserUpdate,
    _identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    user = find_user(db, user_id)
    service.update_user(db, user, body.role, body.active)
    db.flush()
    result = UserPublic.model_validate(user)
    db.commit()
    return result


@router.post("/api/admin/users/{user_id}/reset-link", response_model=LinkPublic)
def reset_link(
    user_id: UUID,
    _identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    user = find_user(db, user_id)
    if not user.active:
        raise HTTPException(
            409, "Reactivate this account before creating a reset link."
        )
    db.execute(delete(PasswordReset).where(PasswordReset.user_id == user.id))
    token = secrets.token_urlsafe(32)
    expires = service.now() + timedelta(hours=1)
    db.add(
        PasswordReset(
            token_hash=service.digest(token), user_id=user.id, expires_at=expires
        )
    )
    db.commit()
    return {
        "url": f"{get_settings().origin}/reset-password#token={token}",
        "expires_at": expires,
    }


@router.get("/api/admin/invitations", response_model=list[InvitationPublic])
def list_invitations(
    _identity: Identity = Depends(admin_reader), db: Session = Depends(get_db)
):
    return list(
        db.scalars(
            select(Invitation).order_by(Invitation.created_at.desc(), Invitation.id)
        )
    )


@router.post("/api/admin/invitations", response_model=LinkPublic, status_code=201)
def invite(
    body: InviteInput,
    identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    token, invite = service.issue_invitation(
        db, body.email, body.role, identity.user.id
    )
    result = {
        "url": f"{get_settings().origin}/invite#token={token}",
        "expires_at": invite.expires_at,
    }
    db.commit()
    return result


@router.delete("/api/admin/invitations/{invitation_id}", response_model=Message)
def revoke_invitation(
    invitation_id: UUID,
    _identity: Identity = Depends(admin_writer),
    db: Session = Depends(get_db),
):
    invitation = db.get(Invitation, invitation_id)
    if not invitation:
        raise HTTPException(404, "Invitation not found.")
    if invitation.consumed_at:
        raise HTTPException(409, "This invitation has already been accepted.")
    invitation.revoked_at = service.now()
    db.commit()
    return {"detail": "Invitation revoked."}
