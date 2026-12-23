"""Regression tests covering bugs fixed during full project audit."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.rate_limit import SlidingWindowRateLimiter
from app.models.entities import ApiKey, Invitation
from app.services.ai_service import _format_currency_amount, _safe_int_id
from tests.conftest import register_and_auth


def test_expired_api_key_reports_inactive_and_expired(client: TestClient, test_db):
    user = register_and_auth(client, "Key Expiry User", "keyexp@slateapp.org")
    created = client.post(
        "/api/api-keys",
        headers=user["headers"],
        json={"name": "Short Key", "scopes": ["read"], "expires_in_days": 1},
    )
    assert created.status_code == 201
    key_id = created.json()["id"]

    row = test_db.query(ApiKey).filter(ApiKey.id == key_id).first()
    row.expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    test_db.commit()

    listed = client.get("/api/api-keys", headers=user["headers"]).json()["api_keys"]
    item = next(k for k in listed if k["id"] == key_id)
    assert item["is_expired"] is True
    assert item["is_active"] is False


def test_ai_helpers_handle_currency_precision_and_reject_bool_ids():
    assert _format_currency_amount(1500.4, "JPY") == "1500"
    assert _format_currency_amount("123.4", "INR") == "123.40"
    assert _format_currency_amount("1.5", "KWD") == "1.500"
    assert _format_currency_amount("bad", "USD") == "0.00"

    assert _safe_int_id(True) is None
    assert _safe_int_id(False) is None
    assert _safe_int_id(42) == 42
    assert _safe_int_id(7.0) == 7
    assert _safe_int_id(7.5) is None


def test_switch_percentage_to_exact_without_allocations_rejected(client: TestClient):
    alice = register_and_auth(client, "Switch Alice", "switch_a@slateapp.org")
    bob = register_and_auth(client, "Switch Bob", "switch_b@slateapp.org")

    grp = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={
            "name": "Switch Group",
            "category": "Travel",
            "default_currency": "USD",
            "member_emails": ["switch_b@slateapp.org"],
        },
    ).json()
    gid = grp["id"]
    invs = client.get("/api/groups/invitations/mine", headers=bob["headers"]).json()["invitations"]
    client.post(f"/api/groups/invitations/by-id/{invs[0]['id']}/accept", headers=bob["headers"])

    exp = client.post(
        "/api/expenses",
        headers=alice["headers"],
        json={
            "group_id": gid,
            "title": "Cab",
            "category": "Transportation",
            "amount": "100.00",
            "currency": "USD",
            "paid_by_id": alice["user"]["id"],
            "split_method": "percentage",
            "allocations": [
                {"user_id": alice["user"]["id"], "value": "60"},
                {"user_id": bob["user"]["id"], "value": "40"},
            ],
        },
    ).json()

    bad = client.put(
        f"/api/expenses/{exp['id']}",
        headers=alice["headers"],
        json={"split_method": "exact"},
    )
    assert bad.status_code == 400
    assert "explicit allocations" in bad.json()["detail"].lower()


def test_dashboard_materializes_due_recurring_bills(client: TestClient):
    alice = register_and_auth(client, "Dash Recur", "dash_recur@slateapp.org", currency="INR")
    grp = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Home Bills", "category": "Household", "default_currency": "INR"},
    ).json()
    gid = grp["id"]

    past_date = (datetime.now(timezone.utc) - timedelta(days=35)).strftime("%Y-%m-%dT12:00:00Z")
    exp = client.post(
        "/api/expenses",
        headers=alice["headers"],
        json={
            "group_id": gid,
            "title": "Power Bill",
            "category": "Utilities",
            "amount": "500.00",
            "currency": "INR",
            "paid_by_id": alice["user"]["id"],
            "split_method": "equal",
            "expense_date": past_date,
            "recurrence_frequency": "monthly",
            "allocations": [{"user_id": alice["user"]["id"]}],
        },
    )
    assert exp.status_code == 201

    dash = client.get("/api/dashboard/summary?currency=INR", headers=alice["headers"])
    assert dash.status_code == 200
    # Original + materialized occurrence = 2 x 500.00 = 1000.00
    assert dash.json()["kpis"]["total_group_expenses"] == "1000.00"


def test_register_skips_expired_email_invitation_notification(client: TestClient, test_db):
    owner = register_and_auth(client, "Inv Owner", "inv_owner_exp@slateapp.org")
    grp = client.post(
        "/api/groups",
        headers=owner["headers"],
        json={"name": "Old Trip", "category": "Travel", "default_currency": "INR"},
    ).json()

    inv = client.post(
        f"/api/groups/{grp['id']}/invitations",
        headers=owner["headers"],
        json={"invited_email": "late_user@slateapp.org", "expires_in_hours": 1, "max_uses": 1},
    ).json()
    row = test_db.query(Invitation).filter(Invitation.id == inv["id"]).first()
    row.expires_at = datetime.now(timezone.utc) - timedelta(hours=2)
    test_db.commit()

    late = register_and_auth(client, "Late User", "late_user@slateapp.org")
    notifs = client.get("/api/notifications", headers=late["headers"]).json()["notifications"]
    assert notifs == []


def test_rate_limiter_prunes_idle_buckets():
    limiter = SlidingWindowRateLimiter()
    for i in range(1050):
        allowed, _, _ = limiter.check(f"ip:{i}", limit=10, window_seconds=0)
        assert allowed is True
    # Since window_seconds=0, idle buckets were pruned when exceeding 1024 (leaving only the latest batch)
    assert len(limiter._buckets) < 100
