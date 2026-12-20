# SLATE — Final Verification & Test Report

**Project:** SLATE — Group Expense Splitting and Settlement Management Assistant  
**Tagline:** *Split Fair. Settle Smart. Anywhere.*  
**Course:** Introduction to Generative AI Applications (`BTIN135`) — CIA-2/3  
**Date Verified:** 20 December 2026  
**Frontend (Vercel):** `https://slate-dun-xi.vercel.app`  
**Backend API (Render + Supabase PostgreSQL):** `https://slate-bha8.onrender.com`  
**Swagger / OpenAPI Docs:** `https://slate-bha8.onrender.com/docs` (`46` documented routes)  
**Personal GitHub Repo:** `https://github.com/ShauryaJha07/SLATE` (latest commit: `63c9c7f`)

---

## Executive Summary

| Category | Checks | Result |
| --- | --- | --- |
| Backend Automated Suite (`pytest`) | 29 tests (unit, financial math, integration, edge cases, OAuth, usernames) | **29 / 29 PASSED** (`11.41s`) |
| Live Production Probes (Vercel + Render) | 27 HTTP / CORS / OAuth / FX / Bundle / Security header checks | **27 / 27 PASSED** |
| Database Migrations (`alembic`) | `0001_initial_schema` → `0002_add_google_oauth_fields` → `0003_add_username_to_users` | **At head (`0003`)** |
| Frontend Static Audit | 38 `.js/.jsx` files (relative imports & brand consistency) | **0 missing imports, 0 legacy strings** |
| Frontend Production Build (`vite build`) | 2,052 modules bundled cleanly (Vercel + local `@rollup/wasm-node`) | **PASSED** (`0 errors`) |
| Secret Hygiene Scan | Source tree scanned for API keys, tokens, private keys | **0 secret hits** (`.env` gitignored) |
| Live Google Gemini AI (`SLATE AI`) | Direct backend `google-genai` SDK (`v1beta`, `gemini-3.5-flash-lite`) | **Verified live** |
| Live Currency Exchange Rates | `open.er-api.com` (`40` ISO 4217 currencies) | **Verified live (`HTTP 200`)** |

**Overall Technical Status:** **PASS — 0 open code bugs.**

---

## 1. Automated Backend Test Suite (`29 / 29 PASSED`)

- **`test_financial_engine.py` (8 / 8):**
  - Exact minor-unit precision (`USD` 2dp, `JPY` 0dp, `KWD` 3dp, `0.10 + 0.20 == 0.30`).
  - Exact Decimal currency conversion.
  - All 5 splitting methods: Equal rounding, Percentage 100% validation, Exact match, Proportional Shares, Custom with labels.
  - Debt simplification cyclic case (`A→B $30, B→C $20, C→A $10` → `A→B $10, A→C $10`, zero-sum proof).
- **`test_api_integration.py` (7 / 7):**
  - Auth lifecycle (register, login, duplicate email `409`, profile update, password rotation, logout invalidation).
  - Multi-currency group & expense isolation (`403` for outsiders), FX outage fallback (never invents rates).
  - Settlement lifecycle (`pending` → `completed`), duplicate pending guard (`409`), audit history.
  - Developer API keys (`X-API-Key`, one-time secret display, scopes, JWT-only management, revocation).
  - Unconfigured Gemini graceful `503`.
  - Shareable invitation link preview & acceptance.
  - Email invitations requiring explicit Accept/Decline (never auto-adds).
- **`test_edge_cases.py` (7 / 7):**
  - Odd rounding across currencies (`$1/7`, `$0.01/3`, `JPY 1000/3`, `KWD 1.000/3`).
  - `/api/expenses/preview-split`, expense edit/delete authorization (`403`), unsettled member removal guard (`409`).
  - Invitation revocation & global search privacy isolation.
  - `SLATE AI` strict user data privacy isolation + mocked Gemini SDK call.
  - Sliding-window rate limiter enforcement.
  - Relative SQLite URL normalization against `backend/`.
  - Inclusive `date_to=YYYY-MM-DD` filter & split-method switch validation.
- **`test_google_auth_and_export.py` (4 / 4):**
  - `GET /api/auth/providers`, unconfigured `503`, valid ID token & `access_token` flows, unverified email (`403`), invalid token (`401`), Google-only password guard (`400`), categorized & isolated `/api/users/me/export`.
- **`test_usernames.py` (3 / 3):**
  - Custom `@username` validation, reserved-name blocking (`admin`), duplicate `409`, collision-free auto-generation (`alex`, `alex_2`).
  - Updating `@username` & inviting via `@username` or email (both requiring explicit approval).

---

## 2. Live Production QA Probes (`27 / 27 PASSED`)

- **Vercel Frontend (`https://slate-dun-xi.vercel.app`):**
  - `/`, `/login`, `/register`, `/privacy` → all **HTTP 200**
  - Live JS bundle (`/assets/index-DUdLIpGR.js`) confirmed to contain: OAuth 2.0 redirect flow, `@username` availability check, `Pending Group Invitations` card, Privacy Policy content, `Download JSON Backup`, and **zero** leaked Gemini keys.
  - Security headers verified: `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
- **Render Backend (`https://slate-bha8.onrender.com`):**
  - `/api/health` → `HTTP 200` (`environment: production`, `status: ok`)
  - `/openapi.json` → `HTTP 200`, **46 documented routes** (22/22 core & new routes confirmed present)
  - `/api/auth/providers` → `google_enabled: true`
  - `/api/users/username-available` → rejects reserved `admin`, approves unused handle
  - `/api/auth/google` → rejects forged token (`HTTP 401`)
  - `/api/groups` → blocks unauthenticated (`HTTP 401`) and forged `X-API-Key` (`HTTP 401`)
  - `/api/currencies/rates?base=USD` → `HTTP 200` (`open.er-api.com`, `40` currencies, `USD_INR=92.668193`)
  - `/api/currencies/convert?amount=100&from=USD&to=INR` → `HTTP 200` (`9266.82 INR`)
  - CORS preflight for `/api/auth/login` and `/api/auth/google` → `HTTP 200`, `ACAO: https://slate-dun-xi.vercel.app`
  - Security headers verified: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`.

---

## 3. Notable Bugs Discovered & Resolved Across Iterations

- **BUG-001 / BUG-002:** Isolated backend deps in `backend/.venv` to resolve FastAPI/Starlette version conflict.
- **BUG-003 / BUG-004:** Updated test fixtures off reserved `.test` domains and updated deprecated Starlette `422` constant.
- **BUG-005:** Switched Rollup to official `@rollup/wasm-node` and removed conflicting npm override (`EOVERRIDE` on Vercel).
- **BUG-006:** Migrated `SLATE AI` to official `google-genai` SDK (`api_version="v1beta"`, `gemini-3.5-flash-lite`) and fixed stale OS env override.
- **BUG-007:** Fixed relative SQLite path resolution to always anchor to `backend/data/slate.db`.
- **BUG-008 – BUG-013:** Fixed `ExpenseModal` reset bug, split-method switching & `Fill even`/`Clear` UX, dark-mode date picker icon (`color-scheme: dark`), inclusive `date_to` filtering, `equal → percentage` update guard, and Analytics FX table refresh.
- **BUG-014:** Changed group member invites from direct-add to explicit **Accept / Decline** consent workflow across backend & UI + `no-cache` header on `/index.html`.
- **BUG-015:** Replaced blocked Google iframe overlay / async popup with full-page **OAuth 2.0 redirect** (`accounts.google.com/o/oauth2/v2/auth`) with CSRF `state` verification and fixed `create_group` duplicate-identifier check (`seen_user_ids`).

---

## 4. Remaining Academic & Manual Milestones (Not Code Bugs)

- [ ] **Push `docs/FINAL_TEST_REPORT.md` & updated `README.md`** to `ShauryaJha07/SLATE`.
- [ ] **One manual interactive click-test** of Google Sign-In in your browser (since automated scripts cannot complete a real Google account login prompt).
- [ ] **Peer review cycle** with 1–2 classmates logged in `docs/PROGRESS_TRACKER.md`.
- [ ] **5 January 2027:** Faculty review demo *(wake Render via `/api/health` ~1 min prior)*.
- [ ] **15 January 2027:** Handwrite one-page report from `docs/ONE_PAGE_REPORT_OUTLINE.md` and submit to `https://github.com/kamathn-blr/GenAI-CIA2-3-2026Batch.git` **only after faculty approval**.
