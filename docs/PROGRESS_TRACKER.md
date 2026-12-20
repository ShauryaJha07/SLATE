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
| BUG-006 | Gemini `AQ.` 53-char key returned `401` and `gemini-2.5-flash` returned `404` | New Google AI Studio `AQ.` auth keys require official `google-genai` SDK with `api_version="v1beta"`, and `gemini-2.5-flash` is retired for new keys | Migrated `ai_service.py` to official `google-genai` SDK (`api_version="v1beta"`), updated default model to `gemini-3.5-flash-lite`, verified live response | Resolved |
| BUG-007 | Running `uvicorn` from repo root created an empty `E:\SLATE\data\slate.db` | Relative `sqlite:///./data/slate.db` resolved against cwd instead of `backend/` | Updated `get_normalized_database_url()` in `config.py` to resolve relative SQLite paths against `BASE_DIR`, removed empty root `data/` folder, added `data/` to `.gitignore` | Resolved |
| BUG-008 | `ExpenseModal` could wipe typed input when parent re-rendered | `useEffect` depended on unstable `groups` array ref (`groups={[group]}`) | Narrowed reset dependency to `[open, initialExpense?.id, defaultGroupId, user?.id]` | Resolved |
| BUG-009 | Percentage/Exact/Custom split looked like Equal & switching to Shares kept old %/amount values | `handleMethodChange` pre-filled `33.34/33.33/33.33` and kept non-zero values when changing modes | Added live `Entered / Remaining` counter, `Fill even` & `Clear` buttons, clean blank inputs on Percentage/Exact/Custom switch, and clean reset to `1` on Shares switch | Resolved |
| BUG-010 | Dark-mode `<input type="date">` calendar icon was nearly invisible | Missing CSS `color-scheme: dark` | Added `color-scheme: light` (`:root`) and `color-scheme: dark` (`.dark`) in `frontend/src/index.css` | Resolved |
| BUG-011 | `GET /api/expenses?date_to=YYYY-MM-DD` missed expenses added later that same day | FastAPI parsed date-only `date_to` as `00:00:00Z` | Extended midnight `date_to` inclusively to `23:59:59.999999Z` in `backend/app/routers/expenses.py` | Resolved |
| BUG-012 | Changing `split_method` from `equal` to `percentage` via API without `allocations` returned confusing decimal error | Reused `input_value="1/3"` | Added explicit `400` guard requesting explicit allocations when switching away from `equal` | Resolved |
| BUG-013 | Analytics Live Reference Rates stayed stuck on initial currency | Changing `From:` currency dropdown didn't refresh reference rates | Triggered `loadRatesTable(next, false)` on `From:` currency change in `AnalyticsPage.jsx` | Resolved |

#### Automated Testing Results (Iteration 2 — 20 December 2026)
- **Command:** `E:\SLATE\backend\.venv\Scripts\python.exe -m pytest E:\SLATE\backend\tests -v`
- **Result:** **20 passed, 0 failed** (`1.99s`)
  - `test_financial_engine.py`: 8/8 passed (minor units, `JPY`/`KWD`, FX math, 5 split methods, cyclic debt simplification)
  - `test_api_integration.py`: 6/6 passed (auth lifecycle, group isolation, multi-currency FX fallback, settlement lifecycle + duplicate guard, API key scopes/revocation, unconfigured Gemini `503`, invite links)
  - `test_edge_cases.py`: 6/6 passed (odd rounding across `USD`/`JPY`/`KWD`, preview-split + edit/delete perms + unsettled removal guard, invite revocation + search privacy, AI privacy isolation + mocked SDK flow, sliding-window rate limiter, SQLite path normalization)
- **Frontend Production Build:** `npm --prefix E:\SLATE\frontend run build` → **2,049 modules transformed, built in 3.99s** (0 errors).
- **Live Integrations Verified:**
  - `SLATE AI` (`google-genai` SDK, `v1beta`, `gemini-3.5-flash-lite`): **Live response verified**
  - Currency FX (`open.er-api.com`): **HTTP 200 verified** (`40` currencies, `100 USD -> 9266.82 INR`)
  - Backend `/api/health`: **OK** (`127.0.0.1:8000`)
- **Database Migration:** `python -m alembic upgrade head` succeeded (`0001_initial_schema`).
- **OpenAPI Generation:** 37 endpoints verified cleanly.

### Iteration 2 — Gap Closure & UI Polish (20 December 2026)
- [x] Fixed split SQLite path bug (`BUG-007`) so backend always uses `backend/data/slate.db`
- [x] Added **Group-wise Expense Overview** bar chart on `DashboardPage.jsx`
- [x] Added **Settlement Trends** chart (`completed` vs `pending`) and **Live Reference Rates** table with Refresh button on `AnalyticsPage.jsx`
- [x] Added **Sort**, **Paid By Member**, **Date From/To**, **Min/Max Amount**, and **Reset Filters** controls on `ExpensesPage.jsx`
- [x] Added **Active Pending Invitations** list + **Revoke** button on `GroupDetailPage.jsx`
- [x] Added **cURL / JavaScript / Python** tabbed developer snippets with Copy button on `ApiKeysPage.jsx`
- [x] Added live notification badge refresh across route changes and mark-read actions (`Layout.jsx` + `NotificationsPage.jsx`)
- [x] Verified **SLATE AI** end-to-end live response using `google-genai` (`v1beta`, `gemini-3.5-flash-lite`)

### Iteration 3 — Consent-First Group Invitations (User Testing Improvement — 20 December 2026)
- [x] Identified during live testing: inviting an existing user by email directly added them to the group without their approval
- [x] Updated `POST /api/groups` (`member_emails`) and `POST /api/groups/{group_id}/members` to send **pending email invitations** instead of forcing membership (zero schema change required on live Supabase PostgreSQL)
- [x] Added `GET /api/groups/invitations/mine`, `GET /api/groups/invitations/token/{token}`, `POST /api/groups/invitations/by-id/{id}/accept`, `POST /api/groups/invitations/by-id/{id}/decline`, and `POST /api/groups/invitations/{token}/decline`
- [x] Updated `GroupsPage.jsx` with a **Pending Group Invitations** card (`Accept` / `Decline`)
- [x] Updated `JoinGroupPage.jsx` to preview invitations and require explicit **`Accept & Join`** / **`Decline`** instead of auto-joining
- [x] Updated `GroupDetailPage.jsx`, `GroupModal.jsx`, and `auth.py` notification links/labels
- [x] Expanded automated tests (`test_email_invitation_requires_explicit_approval_and_decline`) — verified **21 / 21 passed**

### Iteration 4 — Google Sign-In, Data Export & Database Reporting Views (20 December 2026)
- [x] Added idempotent Alembic migration `0002_add_google_oauth_fields` (`auth_provider`, `google_sub`, `email_verified`) — safe for existing Supabase PostgreSQL & SQLite databases
- [x] Added `GET /api/auth/providers` and `POST /api/auth/google` (cryptographic Google ID token verification via `google-auth`, email verification check, safe account linking, random unusable password hash for Google-only users, graceful `503` when `GOOGLE_CLIENT_ID` is unset)
- [x] Added `GET /api/users/me/export` + **Download JSON Backup** button in `SettingsPage.jsx` (categorized, user-isolated export with zero passwords/secrets)
- [x] Added `GoogleSignInButton.jsx` (official Google Identity Services button, light/dark adaptive, auto-enabled via backend `GOOGLE_CLIENT_ID`) to `LoginPage.jsx` and `RegisterPage.jsx`
- [x] Added read-only Supabase SQL reporting views (`backend/docs/supabase_views.sql`) and guide (`docs/DATABASE_AND_GOOGLE_LOGIN.md`)
- [x] Added 4 new tests (`test_google_auth_and_export.py`) covering providers, unconfigured `503`, valid/linked/unverified/invalid tokens, Google password guard, and isolated data export

### Iteration 5 — Unique `@username` Handles & Google Button UI Polish (20 December 2026)
- [x] Added idempotent Alembic migration `0003_add_username_to_users` (`users.username`, unique indexed, nullable for backwards compatibility)
- [x] Added `backend/app/services/usernames.py` (format validation, reserved-name blocking, collision-free auto-generation)
- [x] Added `GET /api/users/username-available`, optional `username` on `/register` (auto-created if blank & for Google sign-ins), and editable `username` in `PUT /api/users/me` (`409` on duplicate)
- [x] Updated `POST /api/groups` (`member_identifiers`) and `POST /api/groups/{group_id}/members` (`identifier`) to invite by **`@username` OR email** (still strictly requiring explicit Accept/Decline!)
- [x] Added live `@username` availability feedback on `RegisterPage.jsx` & `SettingsPage.jsx`, `@username` display in `Layout.jsx` & `GroupDetailPage.jsx`, and `@username or Email` invite inputs
- [x] Fixed white rectangular backdrop behind the Google Sign-In button in dark mode (`GoogleSignInButton.jsx`)
- [x] Added `test_usernames.py` — full suite verified **29 / 29 passed** (`3.68s`)

---

### Pending / Remaining User-Only Actions (Before 5 Jan / 15 Jan 2027)
- [x] Deployed backend + Supabase PostgreSQL on Render (`https://slate-bha8.onrender.com`) — `/api/health`, `/openapi.json` (37 routes), `/api/currencies` (40), and live FX (`open.er-api.com`) verified **HTTP 200**
- [x] Deployed frontend on Vercel (`https://slate-dun-xi.vercel.app`) — **HTTP 200** verified
- [x] Updated Render `CORS_ORIGINS` & `FRONTEND_URL` to `https://slate-dun-xi.vercel.app` — live CORS preflight verified **HTTP 200** (`access-control-allow-origin: https://slate-dun-xi.vercel.app`, `allow-credentials: true`)
- [ ] Smoke-test live deployed auth, groups, 5 splits, settlements, `SLATE AI`, and `X-API-Key` in browser
- [ ] Commit & push updated docs (`README.md`, `docs/`) to `https://github.com/ShauryaJha07/SLATE`
- [ ] Complete faculty review (deadline: **5 January 2027**) and log feedback below
- [ ] Complete at least one peer review cycle and log bugs/usability suggestions below
- [ ] Write the required **one-page handwritten report** manually using `docs/ONE_PAGE_REPORT_OUTLINE.md`
- [ ] Submit final approved source code to `https://github.com/kamathn-blr/GenAI-CIA2-3-2026Batch.git` (**only after faculty approval**, deadline **15 January 2027**)

---

## Faculty Review Feedback Log

| Review # | Date | Reviewer | Feedback / Suggestion | Action Taken | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | *TBD (by 5 Jan 2027)* | Faculty Guide | — | — | Pending |

## Peer Review Feedback Log

| Reviewer # | Date | Area Tested | Bug / Usability Suggestion | Action Taken | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | *TBD* | — | — | — | Pending |
