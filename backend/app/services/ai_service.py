"""Direct Google Gemini API integration for SLATE AI Assistant.

Security & Accuracy Guarantees:
- GEMINI_API_KEY is read strictly from backend environment variables.
- Passed via x-goog-api-key header (never exposed to frontend or logged in URLs).
- Only verified, deterministic backend calculations scoped to the authenticated user
  are supplied as context. AI never invents expenses or overrides authoritative balances.
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.entities import Expense, Group, GroupMember, Settlement, User
from app.services.balance_engine import (
    LedgerExpense,
    LedgerSettlement,
    compute_currency_balances,
    simplify_debts,
)
from app.services.money import format_money, from_minor_units


class AiServiceError(RuntimeError):
    """Structured error raised when Gemini AI cannot fulfill a request."""

    def __init__(self, message: str, status_code: int = 502, context_summary: dict | None = None):
        super().__init__(message)
        self.status_code = status_code
        self.context_summary = context_summary


def build_verified_user_context(db: Session, user: User, group_id: int | None = None) -> dict[str, Any]:
    """Assemble strictly authorized, deterministic financial data for SLATE AI."""
    membership_q = (
        db.query(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .filter(GroupMember.user_id == user.id)
    )
    if group_id is not None:
        membership_q = membership_q.filter(Group.id == group_id)
    groups = membership_q.order_by(Group.created_at.desc()).all()

    now_utc = datetime.now(timezone.utc)
    groups_summary: list[dict[str, Any]] = []
    category_totals: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    monthly_totals: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    largest_expenses: list[dict[str, Any]] = []

    for group in groups:
        members = db.query(GroupMember).filter(GroupMember.group_id == group.id).all()
        member_ids = [m.user_id for m in members]
        users_rows = db.query(User).filter(User.id.in_(member_ids)).all() if member_ids else []
        user_lookup = {u.id: {"id": u.id, "full_name": u.full_name} for u in users_rows}

        exp_rows = (
            db.query(Expense)
            .filter(Expense.group_id == group.id)
            .order_by(Expense.expense_date.desc())
            .all()
        )
        stl_rows = (
            db.query(Settlement)
            .filter(Settlement.group_id == group.id)
            .order_by(Settlement.created_at.desc())
            .all()
        )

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

        balances_by_currency = compute_currency_balances(member_ids, ledger_expenses, ledger_settlements)
        formatted_balances: dict[str, list[dict]] = {}
        simplified_by_currency: dict[str, list[dict]] = {}

        for currency, member_balances in balances_by_currency.items():
            formatted_balances[currency] = [
                {
                    "member": user_lookup.get(b.user_id, {}).get("full_name", f"User {b.user_id}"),
                    "is_current_user": b.user_id == user.id,
                    "paid": format_money(b.total_paid_minor, currency),
                    "share": format_money(b.total_share_minor, currency),
                    "net_balance": format_money(b.net_balance_minor, currency),
                    "status": "owed money" if b.net_balance_minor > 0 else ("owes money" if b.net_balance_minor < 0 else "settled"),
                }
                for b in member_balances
            ]
            transfers, _expl = simplify_debts(member_balances, user_lookup)
            simplified_by_currency[currency] = [
                {
                    "from": user_lookup.get(t.from_user_id, {}).get("full_name", f"User {t.from_user_id}"),
                    "to": user_lookup.get(t.to_user_id, {}).get("full_name", f"User {t.to_user_id}"),
                    "amount": format_money(t.amount_minor, currency),
                    "reason": t.reason,
                }
                for t in transfers
            ]

        total_spend_by_currency: dict[str, int] = defaultdict(int)
        for e in exp_rows:
            total_spend_by_currency[e.currency] += e.amount_minor
            category_totals[e.currency][e.category] += e.amount_minor
            month_key = e.expense_date.strftime("%Y-%m")
            monthly_totals[e.currency][month_key] += e.amount_minor
            largest_expenses.append(
                {
                    "group": group.name,
                    "title": e.title,
                    "category": e.category,
                    "currency": e.currency,
                    "amount_minor": e.amount_minor,
                    "amount_formatted": format_money(e.amount_minor, e.currency),
                    "paid_by": user_lookup.get(e.paid_by_id, {}).get("full_name", f"User {e.paid_by_id}"),
                    "date": e.expense_date.strftime("%Y-%m-%d"),
                    "split_method": e.split_method,
                }
            )

        pending_settlements = [
            {
                "from": user_lookup.get(s.from_user_id, {}).get("full_name", f"User {s.from_user_id}"),
                "to": user_lookup.get(s.to_user_id, {}).get("full_name", f"User {s.to_user_id}"),
                "amount": format_money(s.amount_minor, s.currency),
                "status": s.status,
            }
            for s in stl_rows
            if s.status == "pending"
        ]

        groups_summary.append(
            {
                "group_id": group.id,
                "name": group.name,
                "category": group.category,
                "default_currency": group.default_currency,
                "member_count": len(member_ids),
                "members": [user_lookup[mid]["full_name"] for mid in member_ids if mid in user_lookup],
                "expense_count": len(exp_rows),
                "total_spend_by_currency": {
                    cur: format_money(amt, cur) for cur, amt in total_spend_by_currency.items()
                },
                "balances_by_currency": formatted_balances,
                "suggested_simplified_settlements": simplified_by_currency,
                "pending_settlement_records": pending_settlements,
            }
        )

    largest_expenses.sort(key=lambda item: item["amount_minor"], reverse=True)

    return {
        "as_of_utc": now_utc.isoformat(),
        "current_user": {
            "name": user.full_name,
            "preferred_currency": user.preferred_currency,
            "country": user.country,
        },
        "group_count": len(groups_summary),
        "groups": groups_summary,
        "category_breakdown_by_currency": {
            cur: {cat: from_minor_units(amt, cur) + f" {cur}" for cat, amt in cats.items()}
            for cur, cats in category_totals.items()
        },
        "monthly_totals_by_currency": {
            cur: {mo: from_minor_units(amt, cur) + f" {cur}" for mo, amt in sorted(months.items())}
            for cur, months in monthly_totals.items()
        },
        "top_expenses": [
            {k: v for k, v in item.items() if k != "amount_minor"}
            for item in largest_expenses[:12]
        ],
    }


SYSTEM_INSTRUCTION = """You are SLATE AI, the financial assistant inside SLATE (Group Expense Splitting and Settlement Management Assistant).
Your tagline context: "Split Fair. Settle Smart. Anywhere."

STRICT RULES:
1. Only use the verified JSON financial data provided in the user prompt. NEVER invent expenses, amounts, members, exchange rates, or dates.
2. NEVER combine amounts in different currencies unless explicitly presented separately by currency. Always include ISO currency codes (e.g. USD, EUR, INR, JPY).
3. All balances and simplified settlements in the provided JSON were deterministically calculated by SLATE's backend ledger. Do NOT recalculate or contradict them; explain them clearly.
4. Settlements in SLATE record payment status only—do not claim bank transfers occurred automatically.
5. If data is missing or empty, state that plainly and guide the user on what to add.
6. Keep answers structured, concise, actionable, and easy to scan using markdown bullet points or small tables when helpful.
"""


def ask_slate_ai(
    db: Session,
    user: User,
    question: str,
    *,
    group_id: int | None = None,
    history: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Send user's question and verified financial context directly to the Google Gemini API."""
    settings = get_settings()
    context = build_verified_user_context(db, user, group_id=group_id)

    if not settings.gemini_api_key.strip():
        raise AiServiceError(
            "SLATE AI is not yet configured with a GEMINI_API_KEY on the backend. "
            "Add GEMINI_API_KEY to backend/.env to enable live Gemini responses.",
            status_code=503,
            context_summary=context,
        )

    model = settings.gemini_model.strip() or "gemini-2.5-flash"
    endpoint = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

    contents: list[dict[str, Any]] = []
    if history:
        for msg in history[-6:]:
            role = "user" if msg.get("role") == "user" else "model"
            text = (msg.get("content") or "").strip()
            if text:
                contents.append({"role": role, "parts": [{"text": text[:2000]}]})

    context_block = json.dumps(context, indent=2)
    contents.append(
        {
            "role": "user",
            "parts": [
                {
                    "text": (
                        "VERIFIED SLATE BACKEND DATA (STRICTLY AUTHORITATIVE, JSON):\n"
                        f"```json\n{context_block}\n```\n\n"
                        f"USER QUESTION:\n{question.strip()}"
                    )
                }
            ],
        }
    )

    payload = {
        "system_instruction": {"parts": [{"text": SYSTEM_INSTRUCTION}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.25,
            "maxOutputTokens": 1024,
        },
    }

    try:
        with httpx.Client(timeout=settings.gemini_timeout_seconds) as client:
            resp = client.post(
                endpoint,
                headers={
                    "x-goog-api-key": settings.gemini_api_key.strip(),
                    "Content-Type": "application/json",
                },
                json=payload,
            )
    except httpx.TimeoutException as exc:
        raise AiServiceError(
            "SLATE AI timed out waiting for the Gemini API. Please try again shortly.",
            status_code=504,
            context_summary=context,
        ) from exc
    except httpx.HTTPError as exc:
        raise AiServiceError(
            f"Could not reach Google Gemini API ({exc.__class__.__name__}).",
            status_code=502,
            context_summary=context,
        ) from exc

    if resp.status_code == 429:
        raise AiServiceError(
            "Gemini API rate limit reached. Please wait a moment and try again.",
            status_code=429,
            context_summary=context,
        )
    if resp.status_code in (401, 403):
        raise AiServiceError(
            "Gemini API rejected the configured backend API key. Verify GEMINI_API_KEY in backend/.env.",
            status_code=502,
            context_summary=context,
        )
    if resp.status_code >= 400:
        raise AiServiceError(
            f"Gemini API returned error HTTP {resp.status_code}. Please try again.",
            status_code=502,
            context_summary=context,
        )

    try:
        data = resp.json()
        candidates = data.get("candidates") or []
        parts = candidates[0]["content"]["parts"]
        answer = "\n".join(p.get("text", "") for p in parts if p.get("text")).strip()
        if not answer:
            raise ValueError("Empty text response from Gemini")
    except Exception as exc:
        raise AiServiceError(
            "Gemini API returned an unexpected response structure.",
            status_code=502,
            context_summary=context,
        ) from exc

    return {
        "answer": answer,
        "model": model,
        "grounded_group_count": context["group_count"],
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
