# SLATE — Faculty Demo Guide, Peer Review Protocol & Submission Checklist

## 1. Live Faculty Demo Script (5–8 Minutes)

Use this step-by-step walkthrough during your faculty review (deadline: **5 January 2027**):

1. **Overview & Design System**
   - Open the Landing Page, toggle Light/Dark mode, and highlight the brand (*SLATE — Split Fair. Settle Smart. Anywhere.*).
2. **Authentication & International Profile**
   - Register two test users with different countries/currencies (e.g., User A in `USD`, User B in `INR` or `EUR`) and show `Settings` (timezone, preferred currency, notification preferences, avatar).
3. **Group Creation & Invitation Link**
   - Create a group (e.g., *International Trip*), add User B or generate a secure `/join/:token` invitation link, and show role badges (`owner` / `member`).
4. **5 Exact Splitting Methods**
   - Open **Add Expense** and demonstrate the live deterministic preview across `Equal` ($100 ÷ 3 = $33.34 + $33.33 + $33.33), `Percentage` (must equal 100%), `Exact`, `Shares`, and `Custom`.
   - Add a second expense in a different currency (e.g., `JPY` or `EUR`) and show preserved original currency + verified FX snapshot (or honest warning if FX API is offline).
5. **Balance Ledger & Debt Simplification**
   - Open **Balances & Simplify**. Show separate currency ledgers, `Sum of net balances = 0 (Reconciled)`, the simplified transfers, and expand the step-by-step calculation explanation.
6. **Settlement Recording & Audit Trail**
   - Click **Record Payment** on a suggested transfer, save as pending (confirm duplicate pending creation is blocked), mark completed, and show the balance drop to `0` plus the immutable audit log.
7. **SLATE AI (Google Gemini API)**
   - Open **SLATE AI** and ask:
     - *"Who owes me money right now?"*
     - *"Explain our current settlement situation."*
     - *"Which category consumed the most spending?"*
   - Point out that `GEMINI_API_KEY` stays strictly on the backend and Gemini receives only verified backend JSON calculations.
8. **External REST API & API Keys**
   - Open **API Keys**, generate a scoped `read` key (note it is shown only once), open `/docs` (Swagger UI), and show a `GET /api/groups` request using `X-API-Key`.

---

## 2. Peer Review Testing Guide

Share this guide with classmates/reviewers testing the deployed app (or local instance):

### Test Scenarios for Reviewers
- [ ] Register a new account, sign out, and sign back in.
- [ ] Try registering with a duplicate email (expect clear error message).
- [ ] Create a group and verify another uninvited user cannot access its URL (`403`).
- [ ] Add expenses using at least 3 different split methods and verify shares sum exactly to the bill.
- [ ] Try submitting an invalid Percentage split (e.g., 90%) or Exact split mismatch (expect validation block).
- [ ] Record a settlement and check that Balances and Dashboard KPIs update immediately.
- [ ] Test Search (`Ctrl+K`), Expenses filters, CSV export, and Dark/Light mode on mobile & desktop widths.
- [ ] Ask **SLATE AI** a spending question and verify the numbers match the Balances tab.

### Feedback Template (Copy for Each Reviewer)
```text
Reviewer Name / Initials:
Date:
Device / Browser:
Environment (Local / Deployed URL):
Features Tested:
Bugs Found (Steps to Reproduce):
Usability / UI Suggestions:
Overall Rating (1-5):
```

---

## 3. Final Academic Submission Checklist (Section 32)

> Updated honestly as of **20 December 2026**. Check off items only once actually verified.

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 1 | Application is fully functional | **Partial (Backend verified)** | Backend API & DB fully verified; live browser QA pending local Rollup policy or Vercel build |
| 2 | Application is deployed and accessible | **Pending** | Blueprints ready (`vercel.json`, `render.yaml`, `Dockerfile`); deployment not yet run |
| 3 | Direct Gemini or Grok API integration works | **Pending live key** | Direct Gemini backend code & `503` fallback tested; needs real `GEMINI_API_KEY` test |
| 4 | External API endpoints work correctly | **Verified (14/14 tests)** | 37 endpoints verified via OpenAPI and pytest integration suite |
| 5 | API key authentication works | **Verified** | Creation, one-time display, HMAC hashing, `read`/`write` scopes, revocation tested |
| 6 | API documentation is available | **Verified** | Interactive Swagger/OpenAPI at `/docs` + developer examples in `README.md` |
| 7 | Source code is organised | **Verified** | Clean `backend/` and `frontend/` separation + `docs/` |
| 8 | `README.md` contains necessary instructions | **Verified** | Setup, env vars, migrations, tests, AI, FX, API, deployment |
| 9 | Sensitive credentials are not included in repo | **Verified** | `.env`, `.dev_secret_key`, `*.db`, `data/`, `.venv/`, `node_modules/` in `.gitignore` |
| 10 | Application has undergone testing and debugging | **Backend Verified** | 14/14 pytest passed; frontend browser E2E pending after build/deploy |
| 11 | Faculty feedback has been incorporated | **Pending** | Target review deadline: **5 January 2027** |
| 12 | Final source code ready after faculty approval | **Pending** | Target repo: `https://github.com/kamathn-blr/GenAI-CIA2-3-2026Batch.git` (**do NOT push before approval**) |
| 13 | One-page handwritten project report prepared separately | **Pending** | Concise outline ready in `docs/ONE_PAGE_REPORT_OUTLINE.md` for manual handwriting |

### Key Academic Deadlines
- **21 December 2026:** Last date for requesting a topic change.
- **5 January 2027:** Last date for faculty review.
- **15 January 2027:** Final development, deployment, code, and report submission deadline.
