"""Group management, membership permissions, invitations, and activity history endpoints."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload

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


def _build_group_payload(
    group: Group,
    viewer_id: int,
    memberships: list[GroupMember],
    users_map: dict[int, User],
    exp_rows: list[Expense],
    stl_rows: list[Settlement],
    invites: list[Invitation] | None = None,
) -> dict:
    member_ids = [m.user_id for m in memberships]
    viewer_role = next((m.role for m in memberships if m.user_id == viewer_id), "member")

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
            "username": users_map[m.user_id].username if m.user_id in users_map else None,
            "email": users_map[m.user_id].email if m.user_id in users_map else "",
            "avatar_url": users_map[m.user_id].avatar_url if m.user_id in users_map else None,
            "upi_id": getattr(users_map[m.user_id], "upi_id", None) if m.user_id in users_map else None,
            "country": users_map[m.user_id].country if m.user_id in users_map else "IN",
            "preferred_currency": users_map[m.user_id].preferred_currency if m.user_id in users_map else "INR",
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

    if invites is not None:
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


def _serialize_group(db: Session, group: Group, viewer_id: int, *, include_details: bool = False) -> dict:
    memberships = db.query(GroupMember).filter(GroupMember.group_id == group.id).all()
    member_ids = [m.user_id for m in memberships]
    users_rows = db.query(User).filter(User.id.in_(member_ids)).all() if member_ids else []
    users_map = {u.id: u for u in users_rows}
    exp_rows = (
        db.query(Expense)
        .options(selectinload(Expense.allocations))
        .filter(Expense.group_id == group.id)
        .all()
    )
    stl_rows = db.query(Settlement).filter(Settlement.group_id == group.id).all()
    invites = None
    if include_details:
        invites = (
            db.query(Invitation)
            .filter(Invitation.group_id == group.id, Invitation.status == "pending")
            .order_by(Invitation.created_at.desc())
            .all()
        )
    return _build_group_payload(group, viewer_id, memberships, users_map, exp_rows, stl_rows, invites)


def _serialize_groups_bulk(db: Session, groups: list[Group], viewer_id: int) -> list[dict]:
    """Serialize many groups in 4 constant SQL queries (eliminates N+1 latency)."""
    if not groups:
        return []
    gids = [g.id for g in groups]

    members_by_group: dict[int, list[GroupMember]] = defaultdict(list)
    all_member_ids: set[int] = set()
    for m in db.query(GroupMember).filter(GroupMember.group_id.in_(gids)).all():
        members_by_group[m.group_id].append(m)
        all_member_ids.add(m.user_id)

    users_map = (
        {u.id: u for u in db.query(User).filter(User.id.in_(all_member_ids)).all()}
        if all_member_ids
        else {}
    )

    exps_by_group: dict[int, list[Expense]] = defaultdict(list)
    for e in (
        db.query(Expense)
        .options(selectinload(Expense.allocations))
        .filter(Expense.group_id.in_(gids))
        .all()
    ):
        exps_by_group[e.group_id].append(e)

    stls_by_group: dict[int, list[Settlement]] = defaultdict(list)
    for s in db.query(Settlement).filter(Settlement.group_id.in_(gids)).all():
        stls_by_group[s.group_id].append(s)

    return [
        _build_group_payload(
            g,
            viewer_id,
            members_by_group[g.id],
            users_map,
            exps_by_group[g.id],
            stls_by_group[g.id],
        )
        for g in groups
    ]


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
    return {"groups": _serialize_groups_bulk(db, groups, user.id), "total": len(groups)}


def _create_email_invitation(
    db: Session,
    *,
    group: Group,
    inviter: User,
    target_email: str,
    target_user: User | None = None,
    expires_in_hours: int = 168,
) -> tuple[Invitation, str]:
    """Create a pending email-locked invitation requiring explicit user approval before joining."""
    raw_token = generate_invite_token()
    expires_at = datetime.now(timezone.utc) + timedelta(hours=expires_in_hours)
    invite = Invitation(
        group_id=group.id,
        invited_by=inviter.id,
        invited_email=target_email,
        token_hash=hash_invite_token(raw_token),
        status="pending",
        max_uses=1,
        use_count=0,
        expires_at=expires_at,
    )
    db.add(invite)
    db.flush()

    if target_user:
        notify_users(
            db,
            user_ids=[target_user.id],
            group_id=group.id,
            notif_type="invitation",
            title=f"Invitation to join {group.name}",
            message=(
                f"{inviter.full_name} invited you to join '{group.name}'. "
                "Open Groups or this invitation to Accept or Decline."
            ),
            link=f"/join/{raw_token}",
            preference_flag="notify_invitations",
        )
    return invite, raw_token


def _accept_invite_record(db: Session, invite: Invitation, user: User) -> dict:
    """Validate and accept an Invitation row, adding the user to the group only after approval."""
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
        if invite.invited_email == user.email.lower():
            invite.status = "accepted"
            db.commit()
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
        summary=f"{user.full_name} accepted the invitation and joined '{group.name}'.",
        entity_type="member",
        entity_id=user.id,
    )
    notify_group_members(
        db,
        group_id=group.id,
        exclude_user_id=user.id,
        notif_type="group_activity",
        title=f"New member in {group.name}",
        message=f"{user.full_name} accepted your invitation and joined '{group.name}'.",
        link=f"/groups/{group.id}",
        preference_flag="notify_invitations",
    )
    db.commit()
    return {"message": f"Joined '{group.name}' successfully.", "group_id": group.id, "group_name": group.name}


@router.get("/invitations/mine", dependencies=[Depends(require_scope("read"))])
def list_my_invitations(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List pending, non-expired group invitations addressed to the authenticated user."""
    now = datetime.now(timezone.utc)
    invites = (
        db.query(Invitation)
        .filter(Invitation.invited_email == user.email.lower(), Invitation.status == "pending")
        .order_by(Invitation.created_at.desc())
        .all()
    )
    active = [inv for inv in invites if _ensure_utc(inv.expires_at) > now]
    group_ids = {inv.group_id for inv in active}
    inviter_ids = {inv.invited_by for inv in active}
    groups_map = (
        {g.id: g for g in db.query(Group).filter(Group.id.in_(group_ids)).all()} if group_ids else {}
    )
    inviters_map = (
        {u.id: u.full_name for u in db.query(User).filter(User.id.in_(inviter_ids)).all()} if inviter_ids else {}
    )
    return {
        "invitations": [
            {
                "id": inv.id,
                "group_id": inv.group_id,
                "group_name": groups_map[inv.group_id].name if inv.group_id in groups_map else f"Group {inv.group_id}",
                "group_category": groups_map[inv.group_id].category if inv.group_id in groups_map else "Other",
                "default_currency": groups_map[inv.group_id].default_currency if inv.group_id in groups_map else "INR",
                "invited_by_name": inviters_map.get(inv.invited_by, "A SLATE user"),
                "invited_email": inv.invited_email,
                "expires_at": inv.expires_at,
                "created_at": inv.created_at,
            }
            for inv in active
            if inv.group_id in groups_map
        ],
        "total": sum(1 for inv in active if inv.group_id in groups_map),
    }


@router.get("/invitations/token/{token}", dependencies=[Depends(require_scope("read"))])
def preview_invitation_by_token(
    token: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Preview a group invitation token before the user explicitly accepts or declines it."""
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
    inviter = db.query(User).filter(User.id == invite.invited_by).first()
    already_member = (
        db.query(GroupMember)
        .filter(GroupMember.group_id == group.id, GroupMember.user_id == user.id)
        .first()
        is not None
    )
    return {
        "id": invite.id,
        "group_id": group.id,
        "group_name": group.name,
        "group_category": group.category,
        "default_currency": group.default_currency,
        "invited_by_name": inviter.full_name if inviter else "A SLATE user",
        "invited_email": invite.invited_email,
        "expires_at": invite.expires_at,
        "already_member": already_member,
    }


@router.post("/invitations/by-id/{invitation_id}/accept", dependencies=[Depends(require_scope("write"))])
def accept_invitation_by_id(
    invitation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Explicitly accept a pending email invitation addressed to the authenticated user."""
    invite = db.query(Invitation).filter(Invitation.id == invitation_id).first()
    if not invite:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found.")
    if not invite.invited_email or invite.invited_email != user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only accept invitations addressed to your own email.",
        )
    return _accept_invite_record(db, invite, user)


@router.post("/invitations/by-id/{invitation_id}/decline", dependencies=[Depends(require_scope("write"))])
def decline_invitation_by_id(
    invitation_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Explicitly decline a pending email invitation addressed to the authenticated user."""
    invite = db.query(Invitation).filter(Invitation.id == invitation_id).first()
    if not invite:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation not found.")
    if not invite.invited_email or invite.invited_email != user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only decline invitations addressed to your own email.",
        )
    if invite.status != "pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invitation is already {invite.status}.")

    invite.status = "revoked"
    group = db.query(Group).filter(Group.id == invite.group_id).first()
    group_name = group.name if group else f"Group {invite.group_id}"
    log_activity(
        db,
        group_id=invite.group_id,
        actor_id=user.id,
        event_type="invitation_declined",
        summary=f"{user.full_name} declined the invitation to '{group_name}'.",
        entity_type="invitation",
        entity_id=invite.id,
    )
    notify_users(
        db,
        user_ids=[invite.invited_by],
        exclude_user_id=user.id,
        group_id=invite.group_id,
        notif_type="invitation",
        title=f"Invitation declined ({group_name})",
        message=f"{user.full_name} declined your invitation to join '{group_name}'.",
        link=f"/groups/{invite.group_id}",
        preference_flag="notify_invitations",
    )
    db.commit()
    return {"message": f"Declined invitation to '{group_name}'.", "group_id": invite.group_id}


@router.post("/invitations/{token}/decline", dependencies=[Depends(require_scope("write"))])
def decline_invitation_by_token(
    token: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Decline a group invitation using its link token."""
    token_hash = hash_invite_token(token.strip())
    invite = db.query(Invitation).filter(Invitation.token_hash == token_hash).first()
    if not invite:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invitation link is invalid.")
    if invite.invited_email and invite.invited_email != user.email.lower():
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This invitation was addressed to a different email address.",
        )
    if invite.status == "pending" and invite.invited_email == user.email.lower():
        invite.status = "revoked"
        group = db.query(Group).filter(Group.id == invite.group_id).first()
        group_name = group.name if group else f"Group {invite.group_id}"
        log_activity(
            db,
            group_id=invite.group_id,
            actor_id=user.id,
            event_type="invitation_declined",
            summary=f"{user.full_name} declined the invitation to '{group_name}'.",
            entity_type="invitation",
            entity_id=invite.id,
        )
        notify_users(
            db,
            user_ids=[invite.invited_by],
            exclude_user_id=user.id,
            group_id=invite.group_id,
            notif_type="invitation",
            title=f"Invitation declined ({group_name})",
            message=f"{user.full_name} declined your invitation to join '{group_name}'.",
            link=f"/groups/{invite.group_id}",
            preference_flag="notify_invitations",
        )
        db.commit()
    return {"message": "Invitation declined."}


def _find_user_by_identifier(db: Session, raw: str) -> tuple[User | None, str]:
    """Resolve a user by email or @username. Returns (user_or_none, normalized_identifier)."""
    cleaned = (raw or "").strip()
    if not cleaned:
        return None, ""
    if "@" in cleaned and not cleaned.startswith("@") and "." in cleaned.split("@", 1)[1]:
        norm = cleaned.lower()
        return db.query(User).filter(User.email == norm, User.is_active.is_(True)).first(), norm
    uname = cleaned.lstrip("@").lower()
    return db.query(User).filter(User.username == uname, User.is_active.is_(True)).first(), f"@{uname}"


@router.post("", status_code=status.HTTP_201_CREATED, dependencies=[Depends(require_scope("write"))])
def create_group(
    payload: GroupCreateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a new group and send pending invitations (requiring acceptance) to listed emails or @usernames."""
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

    invited_emails: list[str] = []
    unregistered_emails: list[str] = []
    seen_user_ids: set[int] = {user.id}
    seen_raw: set[str] = set()

    raw_invites = [str(e) for e in payload.member_emails] + [str(i) for i in payload.member_identifiers]
    for raw in raw_invites:
        member_user, norm = _find_user_by_identifier(db, raw)
        if not norm or norm in seen_raw:
            continue
        seen_raw.add(norm)
        if member_user:
            if member_user.id in seen_user_ids:
                continue
            seen_user_ids.add(member_user.id)
            _create_email_invitation(
                db,
                group=group,
                inviter=user,
                target_email=member_user.email.lower(),
                target_user=member_user,
            )
            invited_emails.append(member_user.email.lower())
        else:
            unregistered_emails.append(norm)

    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="group_created",
        summary=f"{user.full_name} created group '{group.name}' ({group.default_currency}).",
        entity_type="group",
        entity_id=group.id,
    )
    if invited_emails:
        log_activity(
            db,
            group_id=group.id,
            actor_id=user.id,
            event_type="invitation_created",
            summary=f"{user.full_name} sent pending invitation(s) to {', '.join(invited_emails)}.",
            entity_type="invitation",
        )

    db.commit()
    db.refresh(group)
    response = _serialize_group(db, group, user.id, include_details=True)
    if invited_emails:
        response["invited_emails"] = invited_emails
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
    """Send a pending group invitation to an existing user by email or @username (requires approval)."""
    group, _membership = require_group_admin(db, group_id, user.id)
    raw_identifier = payload.identifier or payload.username or (str(payload.email) if payload.email else "")
    if not raw_identifier.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Provide a friend's email address or @username.",
        )

    target_user, norm_label = _find_user_by_identifier(db, raw_identifier)
    if not target_user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No active SLATE account found for '{norm_label}'. Check the @username/email or create an invite link.",
        )
    target_email = target_user.email.lower()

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

    existing_invite = (
        db.query(Invitation)
        .filter(
            Invitation.group_id == group_id,
            Invitation.invited_email == target_email,
            Invitation.status == "pending",
        )
        .first()
    )
    if existing_invite and _ensure_utc(existing_invite.expires_at) > datetime.now(timezone.utc):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A pending invitation has already been sent to this user.",
        )

    _create_email_invitation(
        db,
        group=group,
        inviter=user,
        target_email=target_email,
        target_user=target_user,
    )
    log_activity(
        db,
        group_id=group.id,
        actor_id=user.id,
        event_type="invitation_created",
        summary=f"{user.full_name} invited {target_user.full_name} ({target_email}) to '{group.name}'.",
        entity_type="invitation",
        entity_id=target_user.id,
    )
    db.commit()
    result = _serialize_group(db, group, user.id, include_details=True)
    result["message"] = f"Invitation sent to {target_user.full_name}. They will join after accepting."
    return result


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
    return _accept_invite_record(db, invite, user)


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
