# SLATE — Academic Progress Tracker & Faculty Review Log

**Course:** Introduction to Generative AI Applications (`BTIN135`) — CIA-2/3  
**Project Name:** SLATE  
**Project Title:** Group Expense Splitting and Settlement Management Assistant  
**Tagline:** *Split Fair. Settle Smart. Anywhere.*  
**Development Mode:** Individual project, iterative development  
**Target College Repository:** `https://github.com/kamathn-blr/GenAI-CIA2-3-2026Batch.git` *(Do **not** push before faculty review and approval.)*

---

## Key Deadlines & Milestone Plan

| Date | Milestone | Target State |
| --- | --- | --- |
| **21 December 2026** | Last date for requesting a topic change | Topic confirmed: **SLATE** (no change needed) |
| **5 January 2027** | Last date for faculty review | Live deployed backend + frontend, working `GEMINI_API_KEY`, full demo walkthrough ready |
| **15 January 2027** | Final development, deployment, code & report submission | Faculty feedback resolved, final code pushed after approval, handwritten 1-page report submitted |

---

## Iteration Log

### Iteration 1 — Core Architecture, Backend, Frontend, Testing & Docs (20 December 2026)

**Status:** Core implementation completed; local backend tests passing; external credentials & deployment pending.

#### Features Implemented & Tested (Backend Automated Tests)
- [x] Exact integer minor-unit money engine for 40 ISO 4217 currencies (`USD`, `EUR`, `GBP`, `INR`, `JPY`, `KWD`, etc.)
- [x] Deterministic 5-method splitting engine (`equal`, `percentage`, `exact`, `shares`, `custom`) with exact sum invariants
- [x] Per-currency balance calculation engine with zero-sum verification
- [x] Debt simplification algorithm (exact opposite offset + greedy min-cash-flow matching + reconciliation proof + explanation)
- [x] Authentication lifecycle (`register`, `login`, `logout`, `change-password`, `scrypt` hashing, JWT `token_version` invalidation)
- [x] User profile & international preferences (`country`, `preferred_currency`, `timezone`, `language`, notification flags, avatar upload/delete)
- [x] Group CRUD, role-based access (`owner`, `admin`, `member`), member management, outsider `403` isolation, secure invitation links
- [x] Expense CRUD, search, filter, sort, CSV export (frontend), live split preview endpoint (`/api/expenses/preview-split`)
- [x] Multi-currency FX integration (`open_er_api` / `frankfurter` / `exchangerate_api`) with DB caching and strict outage fallback (no invented rates)
- [x] Settlement tracking (`pending`, `completed`, `cancelled`), duplicate pending guard, idempotency key, immutable audit trail
- [x] Separate developer API key system (`X-API-Key`, HMAC-SHA256 hashed, scopes `read`/`write`/`ai`, expiration, usage count, revocation)
- [x] SLATE AI backend service (Google Gemini REST API, backend-only `GEMINI_API_KEY`, verified data context, graceful `503` when unconfigured)
- [x] FastAPI OpenAPI / Swagger documentation (37 documented routes at `/docs`)
- [x] In-app notifications & group activity logs
- [x] Alembic database migration (`0001_initial_schema`)
- [x] React + Tailwind CSS frontend (35 source files, light/dark mode, Recharts analytics, responsive layout, global `Ctrl+K` search)

#### Bugs Identified & Resolved
| ID | Issue Found | Root Cause | Resolution | Status |
| --- | --- | --- | --- | --- |
| BUG-001 | `ModuleNotFoundError: pydantic_settings` and missing `email-validator` | Global Python environment lacked those two packages | Installed packages and isolated backend dependencies inside `backend/.venv` | Resolved |
| BUG-002 | `TypeError: Router.__init__() got an unexpected keyword argument 'on_startup'` | Global Python had incompatible `fastapi 0.115.6` + `starlette 1.10.0` | Created isolated `backend/.venv` with compatible `fastapi 0.168.3` + `starlette 1.11.2` | Resolved |
| BUG-003 | 5 integration tests returned `422` during registration | `email-validator` rejects RFC-reserved `.test` domains used in test fixtures | Updated test email addresses to valid non-reserved domains (`.org`) | Resolved |
| BUG-004 | Starlette deprecation warning on `HTTP_422_UNPROCESSABLE_ENTITY` | Deprecated constant name in newer Starlette | Updated `backend/app/main.py` to `HTTP_422_UNPROCESSABLE_CONTENT` | Resolved |
| BUG-005 | Windows `npm run build` blocked loading Rollup native binary | OS Application Control policy blocked `@rollup/rollup-win32-x64-msvc/rollup.win32-x64-msvc.node` | Switched Rollup dependency to its official pure-WebAssembly build (`@rollup/wasm-node`) in `frontend/package.json`; `vite build` (`2049 modules`, `2.66s`) and `vite dev` now run cleanly | Resolved |

#### Automated Testing Results (20 December 2026)
- **Command:** `E:\SLATE\backend\.venv\Scripts\python.exe -m pytest E:\SLATE\backend\tests -v`
- **Result:** **14 passed, 0 failed** (`6.55s`)
  - `test_financial_engine.py`: 8/8 passed (minor units, `JPY`/`KWD`, FX math, 5 split methods, cyclic debt simplification)
  - `test_api_integration.py`: 6/6 passed (auth lifecycle, group isolation, multi-currency FX fallback, settlement lifecycle + duplicate guard, API key scopes/revocation, unconfigured Gemini `503`, invite links)
- **Database Migration:** `python -m alembic upgrade head` succeeded (`0001_initial_schema`).
- **OpenAPI Generation:** 37 endpoints verified cleanly.
- **Frontend Static Audit:** 35 `.js/.jsx` files checked, 0 missing relative imports, 0 legacy brand strings.

---

### Pending / Planned for Iteration 2 (Before 5 January 2027 Faculty Review)
- [ ] Configure real `GEMINI_API_KEY` in `backend/.env` and verify live end-to-end **SLATE AI** answers on real user expenses.
- [ ] Test live external exchange-rate API conversion (`GET /api/currencies/rates?base=USD`) with network access.
- [ ] Resolve/accommodate frontend build check (build via Vercel Linux CI or after permitting Rollup addon locally) and perform full browser QA walkthrough.
- [ ] Deploy backend + PostgreSQL on Render (using `render.yaml`) and frontend on Vercel.
- [ ] Smoke-test live deployed URLs (auth, group, 5 splits, settlements, `SLATE AI`, `X-API-Key`, Swagger `/docs`).
- [ ] Complete at least one peer review testing cycle and log bugs/usability suggestions below.

---

## Faculty Review Feedback Log

| Review # | Date | Reviewer | Feedback / Suggestion | Action Taken | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | *TBD (by 5 Jan 2027)* | Faculty Guide | — | — | Pending |

## Peer Review Feedback Log

| Reviewer # | Date | Area Tested | Bug / Usability Suggestion | Action Taken | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | *TBD* | — | — | — | Pending |
