"""Group management, membership permissions, invitations, and activity history endpoints."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.config import get_settings
from app.core.deps import (
    get_current_user,
    require_group_admin,
    require_group_membership,
    require_group_owner,
    require_scope,
)
from app.core.security import generate_invite_token, hash_invite_token
from app.database import get_db
from app.models.entities import ActivityLog, Expense, Group, GroupMember, Invitation, Settlement, User
from app.schemas.api import (
    AddMemberRequest,
    CreateInvitationRequest,
    GROUP_CATEGORIES,
    GroupCreateRequest,
    GroupUpdateRequest,
)
from app.services.activity import log_activity, notify_group_members, notify_users
from app.services.balance_engine import (
    LedgerExpense,
    LedgerSettlement,
    compute_currency_balances,
)
from app.services.money import MoneyValidationError, from_minor_units, normalize_currency

router = APIRouter(prefix="/api/groups", tags=["Groups"])


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _serialize_group(db: Session, group: Group, viewer_id: int, *, include_details: bool = False) -> dict:
    memberships = db.query(GroupMember).filter(GroupMember.group_id == group.id).all()
    member_ids = [m.user_id for m in memberships]
    users_rows = db.query(User).filter(User.id.in_(member_ids)).all() if member_ids else []
    users_map = {u.id: u for u in users_rows}

    viewer_role = next((m.role for m in memberships if m.user_id == viewer_id), "member")

    exp_rows = db.query(Expense).filter(Expense.group_id == group.id).all()
    stl_rows = db.query(Settlement).filter(Settlement.group_id == group.id).all()

    spend_by_currency: dict[str, int] = defaultdict(int)
    for e in exp_rows:
        spend_by_currency[e.currency] += e.amount_minor

    ledger_expenses = [
        LedgerExpense(
            expense_id=e.id,
            currency=e.currency,
            amount_minor=e.amount_minor,
            paid_by_id=e.paid_by_id,
            allocations=[(a.user_id, a.share_minor) for a in e.allocations],
        )
        for e in exp_rows
    ]
    ledger_settlements = [
        LedgerSettlement(
            settlement_id=s.id,
            currency=s.currency,
            from_user_id=s.from_user_id,
            to_user_id=s.to_user_id,
            amount_minor=s.amount_minor,
            status=s.status,
        )
        for s in stl_rows
    ]
    balances = compute_currency_balances(member_ids, ledger_expenses, ledger_settlements)
    user_net_by_currency: dict[str, dict] = {}
    for cur, member_bals in balances.items():
        mine = next((b for b in member_bals if b.user_id == viewer_id), None)
        if mine:
            user_net_by_currency[cur] = {
                "net_balance_minor": mine.net_balance_minor,
                "net_balance": from_minor_units(mine.net_balance_minor, cur),
                "currency": cur,
            }

    members_out = [
        {
            "user_id": m.user_id,
            "role": m.role,
            "joined_at": m.joined_at,
            "full_name": users_map[m.user_id].full_name if m.user_id in users_map else f"User {m.user_id}",
            "email": users_map[m.user_id].email if m.user_id in users_map else "",
            "avatar_url": users_map[m.user_id].avatar_url if m.user_id in users_map else None,
            "country": users_map[m.user_id].country if m.user_id in users_map else "US",
            "preferred_currency": users_map[m.user_id].preferred_currency if m.user_id in users_map else "USD",
        }
        for m in sorted(memberships, key=lambda x: (0 if x.role == "owner" else 1 if x.role == "admin" else 2, x.joined_at))
    ]

    result = {
        "id": group.id,
        "name": group.name,
        "description": group.description,
        "category": group.category,
        "default_currency": group.default_currency,
        "created_by": group.created_by,
        "is_archived": group.is_archived,
        "viewer_role": viewer_role,
        "member_count": len(memberships),
        "expense_count": len(exp_rows),
        "pending_settlement_count": sum(1 for s in stl_rows if s.status == "pending"),
        "total_spend_by_currency": {
            cur: {
                "amount_minor": amt,
                "amount": from_minor_units(amt, cur),
                "currency": cur,
            }
            for cur, amt in sorted(spend_by_currency.items())
        },
        "user_net_by_currency": user_net_by_currency,
        "members": members_out,
        "created_at": group.created_at,
        "updated_at": group.updated_at,
    }

    if include_details:
        invites = (
            db.query(Invitation)
            .filter(Invitation.group_id == group.id, Invitation.status == "pending")
            .order_by(Invitation.created_at.desc())
            .all()
        )
        result["pending_invitations"] = [
            {
                "id": inv.id,
                "invited_email": inv.invited_email,
                "status": inv.status,
                "max_uses": inv.max_uses,
                "use_count": inv.use_count,
                "expires_at": inv.expires_at,
                "created_at": inv.created_at,
            }
            for inv in invites
        ]
    return result


@router.get("", dependencies=[Depends(require_scope("read"))])
def list_groups(
    search: str | None = Query(default=None),
    category: str | None = Query(default=None),
    include_archived: bool = Query(default=False),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all groups the authenticated user belongs to."""
    query = (
        db.query(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .filter(GroupMember.user_id == user.id)
    )
    if not include_archived:
        query = query.filter(Group.is_archived.is_(False))
    if category:
        query = query.filter(Group.category == category)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter(Group.name.ilike(pattern) | Group.description.ilike(pattern))

    groups = query.order_by(Group.updated_at.desc()).all()
    return {"groups": [_serialize_group(db, g, user.id) for g in groups], "total": len(groups)}


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_scope("write"))])
def create_group(
    payload: GroupCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new group and optionally add existing registered members by email."""
    try:
        currency = normalize_currency(payload.default_currency)
    except MoneyValidationError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    category = payload.category if payload.category in GROUP_CATEGORIES else "Other"

    group = Group(
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
        category=category,
        default_currency=currency,
        created_by=user.id,
    )
    db.add(group)
    db.flush()

    db.add(GroupMember(group_id=group.id, user_id=user.id, role="owner"))

    added_user_ids: list[int] = []
    unregistered_emails: list[str] = []
    seen_emails = {user.email.lower()}
    for email in payload.member_emails:
        em = str(email).strip().lower()
        if em in seen_emails:
            continue
        seen_emails.add(em)
        member_user = db.query(User).filter(User.email == em, User.is_active.is_(True)).first()
        if member_user:
            db.add(GroupMember(group_id=group.id, user_id=member_user.id, role="member"))
            added_user_ids.append(member_user.id)
        else:
            unregistered_emails.append(em)

    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="group_created",
        summary=f"{user.full_name} created group '{group.name}' ({group.default_currency}).",
        entity_type="group",
        entity_id=group.id,
    )

    if added_user_ids:
        notify_users(
            db,
            user_ids=added_user_ids,
            group_id=group.id,
            notif_type="invitation",
            title=f"Added to {group.name}",
            message=f"{user.full_name} added you to the group '{group.name}'.",
            link=f"/groups/{group.id}",
            preference_flag="notify_invitations",
        )

    db.commit()
    db.refresh(group)
    response = _serialize_group(db, group, user.id, include_details=True)
    if unregistered_emails:
        response["unregistered_emails"] = unregistered_emails
    return response


@router.get("/{group_id}", dependencies=[Depends(require_scope("read"))])
def get_group(
    group_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch full details for a group (members only)."""
    group, _membership = require_group_membership(db, group_id, user.id)
    return _serialize_group(db, group, user.id, include_details=True)


@router.put("/{group_id}", dependencies=[Depends(require_scope("write"))])
def update_group(
    group_id: int,
    payload: GroupUpdateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Update group settings (owner or admin only)."""
    group, _membership = require_group_admin(db, group_id, user.id)

    if payload.name is not None:
        group.name = payload.name.strip()
    if payload.description is not None:
        group.description = payload.description.strip() or None
    if payload.category is not None:
        if payload.category not in GROUP_CATEGORIES:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid category. Choose from: {', '.join(GROUP_CATEGORIES)}.",
            )
        group.category = payload.category
    if payload.default_currency is not None:
        try:
            group.default_currency = normalize_currency(payload.default_currency)
        except MoneyValidationError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    if payload.is_archived is not None:
        group.is_archived = payload.is_archived

    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="group_updated",
        summary=f"{user.full_name} updated settings for '{group.name}'.",
        entity_type="group",
        entity_id=group.id,
    )
    db.commit()
    db.refresh(group)
    return _serialize_group(db, group, user.id, include_details=True)


@router.delete("/{group_id}", dependencies=[Depends(require_scope("write"))])
def delete_group(
    group_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a group and its records (owner only)."""
    group, _membership = require_group_owner(db, group_id, user.id)
    name = group.name
    db.delete(group)
    db.commit()
    return {"message": f"Group '{name}' has been deleted.", "deleted_group_id": group_id}


@router.post("/{group_id}/members", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_scope("write"))])
def add_member(
    group_id: int,
    payload: AddMemberRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add an existing registered user to a group (owner or admin)."""
    group, _membership = require_group_admin(db, group_id, user.id)
    target_email = payload.email.strip().lower()
    target_user = db.query(User).filter(User.email == target_email, User.is_active.is_(True)).first()
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active SLATE account found for that email. Create an invitation link instead.",
        )

    existing = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == target_user.id)
        .first()
    )
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This user is already a member of the group.",
        )

    db.add(GroupMember(group_id=group.id, user_id=target_user.id, role=payload.role))
    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="member_added",
        summary=f"{user.full_name} added {target_user.full_name} to '{group.name}'.",
        entity_type="member",
        entity_id=target_user.id,
    )
    notify_users(
        db,
        user_ids=[target_user.id],
        group_id=group.id,
        notif_type="invitation",
        title=f"Added to {group.name}",
        message=f"{user.full_name} added you to '{group.name}'.",
        link=f"/groups/{group.id}",
        preference_flag="notify_invitations",
    )
    db.commit()
    return _serialize_group(db, group, user.id, include_details=True)


@router.delete("/{group_id}/members/{member_user_id}", dependencies=[Depends(require_scope("write"))])
def remove_member(
    group_id: int,
    member_user_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Remove a member (owner/admin removes others; members may leave if settled)."""
    group, actor_membership = require_group_membership(db, group_id, user.id)
    target_membership = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group_id, GroupMember.user_id == member_user_id)
        .first()
    )
    if not target_membership:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found in group.")

    if target_membership.role == "owner":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The group owner cannot be removed. Delete the group instead.",
        )

    is_self = member_user_id == user.id
    if not is_self and actor_membership.role not in ("owner", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group owners or admins can remove other members.",
        )

    # Check if member has non-zero balance in any currency before removal
    exp_rows = db.query(Expense).filter(Expense.group_id == group_id).all()
    stl_rows = db.query(Settlement).filter(Settlement.group_id == group_id).all()
    all_mids = [m.user_id for m in db.query(GroupMember).filter(GroupMember.group_id == group_id).all()]
    balances = compute_currency_balances(
        all_mids,
        [
            LedgerExpense(e.id, e.currency, e.amount_minor, e.paid_by_id, [(a.user_id, a.share_minor) for a in e.allocations])
            for e in exp_rows
        ],
        [
            LedgerSettlement(s.id, s.currency, s.from_user_id, s.to_user_id, s.amount_minor, s.status)
            for s in stl_rows
        ],
    )
    unsettled = [
        cur
        for cur, rows in balances.items()
        if any(r.user_id == member_user_id and r.net_balance_minor != 0 for r in rows)
    ]
    if unsettled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot remove member with unsettled balance(s) in: {', '.join(unsettled)}. Settle first.",
        )

    target_user = db.query(User).filter(User.id == member_user_id).first()
    target_name = target_user.full_name if target_user else f"User {member_user_id}"
    db.delete(target_membership)
    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="member_removed",
        summary=f"{target_name} {'left' if is_self else 'was removed from'} '{group.name}'.",
        entity_type="member",
        entity_id=member_user_id,
    )
    db.commit()
    return {"message": f"{target_name} removed from group."}


@router.post("/{group_id}/invitations", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_scope("write"))])
def create_invitation(
    group_id: int,
    payload: CreateInvitationRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a secure shareable group invitation link."""
    group, _membership = require_group_admin(db, group_id, user.id)
    settings = get_settings()

    raw_token = generate_invite_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=payload.expires_in_hours)
    invite = Invitation(
        group_id=group.id,
        invited_by=user.id,
        invited_email=payload.invited_email.strip().lower() if payload.invited_email else None,
        token_hash=hash_invite_token(raw_token),
        status="pending",
        max_uses=payload.max_uses,
        use_count=0,
        expires_at=expires_at,
    )
    db.add(invite)

    if invite.invited_email:
        target = db.query(User).filter(User.email == invite.invited_email).first()
        if target:
            notify_users(
                db,
                user_ids=[target.id],
                group_id=group.id,
                notif_type="invitation",
                title=f"Invitation to join {group.name}",
                message=f"{user.full_name} invited you to join '{group.name}'.",
                link=f"/join/{raw_token}",
                preference_flag="notify_invitations",
            )

    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="invitation_created",
        summary=f"{user.full_name} created an invitation link for '{group.name}'.",
        entity_type="invitation",
    )
    db.commit()
    db.refresh(invite)

    invite_url = f"{settings.frontend_url.rstrip('/')}/join/{raw_token}"
    return {
        "id": invite.id,
        "group_id": group.id,
        "token": raw_token,
        "invite_url": invite_url,
        "invited_email": invite.invited_email,
        "max_uses": invite.max_uses,
        "expires_at": invite.expires_at,
        "status": invite.status,
    }


@router.delete("/{group_id}/invitations/{invitation_id}", dependencies=[Depends(require_scope("write"))])
def revoke_invitation(
    group_id: int,
    invitation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Revoke a pending group invitation."""
    require_group_admin(db, group_id, user.id)
    invite = (
        db.query(Invitation)
        .filter(Invitation.id == invitation_id, Invitation.group_id == group_id)
        .first()
    )
    if not invite:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found.")
    invite.status = "revoked"
    db.commit()
    return {"message": "Invitation revoked."}


@router.post("/invitations/{token}/accept", dependencies=[Depends(require_scope("write"))])
def accept_invitation(
    token: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Accept a group invitation token and join the group."""
    token_hash = hash_invite_token(token.strip())
    invite = db.query(Invitation).filter(Invitation.token_hash == token_hash).first()
    if not invite:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation link is invalid.")
    if invite.status != "pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invitation is {invite.status}.")
    if _ensure_utc(invite.expires_at) <= datetime.now(timezone.utc):
        invite.status = "expired"
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invitation link has expired.")
    if invite.use_count >= invite.max_uses:
        invite.status = "accepted"
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invitation link reached max uses.")
    if invite.invited_email and invite.invited_email != user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This invitation was addressed to a different email address.",
        )

    group = db.query(Group).filter(Group.id == invite.group_id).first()
    if not group:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Associated group no longer exists.")

    existing = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group.id, GroupMember.user_id == user.id)
        .first()
    )
    if existing:
        return {"message": "You are already a member of this group.", "group_id": group.id, "group_name": group.name}

    db.add(GroupMember(group_id=group.id, user_id=user.id, role="member"))
    invite.use_count += 1
    invite.accepted_at = datetime.now(timezone.utc)
    if invite.use_count >= invite.max_uses:
        invite.status = "accepted"

    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="member_joined",
        summary=f"{user.full_name} joined '{group.name}' via invitation link.",
        entity_type="member",
        entity_id=user.id,
    )
    notify_group_members(
        db,
        group_id=group.id,
        exclude_user_id=user.id,
        notif_type="group_activity",
        title=f"New member in {group.name}",
        message=f"{user.full_name} joined '{group.name}'.",
        link=f"/groups/{group.id}",
        preference_flag="notify_invitations",
    )
    db.commit()
    return {"message": f"Joined '{group.name}' successfully.", "group_id": group.id, "group_name": group.name}


@router.get("/{group_id}/activity", dependencies=[Depends(require_scope("read"))])
def get_group_activity(
    group_id: int,
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Retrieve chronological activity log for a group."""
    require_group_membership(db, group_id, user.id)
    logs = (
        db.query(ActivityLog)
        .filter(ActivityLog.group_id == group_id)
        .order_by(ActivityLog.created_at.desc())
        .limit(limit)
        .all()
    )
    actor_ids = {l.actor_id for l in logs if l.actor_id}
    actors = {u.id: u.full_name for u in db.query(User).filter(User.id.in_(actor_ids)).all()} if actor_ids else {}
    return {
        "activity": [
            {
                "id": l.id,
                "event_type": l.event_type,
                "summary": l.summary,
                "actor_name": actors.get(l.actor_id, "System") if l.actor_id else "System",
                "entity_type": l.entity_type,
                "entity_id": l.entity_id,
                "created_at": l.created_at,
            }
            for l in logs
        ]
    }
