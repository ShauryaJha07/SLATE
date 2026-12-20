# SLATE — One-Page Handwritten Project Report Outline

> **Academic Note:** This file is a **concise reference outline** prepared for you to write the required **one-page handwritten project report** manually for **BTIN135 (CIA-2/3)**. Do **not** submit this digital file as a substitute for the prescribed handwritten report.

---

**Course:** Introduction to Generative AI Applications (BTIN135) — CIA-2/3  
**Name:** ___________________________  **Register No.:** ___________________  

### 1. Project Title
**SLATE — Group Expense Splitting and Settlement Management Assistant**  
*Tagline: Split Fair. Settle Smart. Anywhere.*

### 2. Project Introduction
SLATE is a global, multi-currency web application designed to help groups—such as international travellers, roommates, families, students, and small teams—record shared expenses, compute exact individual balances, simplify debt repayments, and receive AI-assisted financial explanations through a unified SaaS platform.

### 3. Problem Statement
Managing shared group expenses manually or with spreadsheets becomes error-prone when participants use different currencies, split bills unequally, or create circular debts. Rounding mistakes, unclear payment histories, and lack of plain-language explanations often cause confusion and delayed settlements.

### 4. Project Objectives
1. Provide accurate multi-currency expense tracking using exact integer minor-unit arithmetic (no floating-point drift).
2. Support five flexible expense splitting methods (Equal, Percentage, Exact, Shares, Custom).
3. Automate zero-sum balance calculation and debt simplification to minimize repayment transactions.
4. Integrate Google Gemini API directly on the backend to explain spending and settlements using verified data.
5. Expose documented external REST APIs secured by scoped, hashed developer API keys.

### 5. Main Features
- Secure JWT authentication (`scrypt` hashing, session invalidation) and international user profiles (country, currency, timezone).
- Group management with role-based permissions (`owner`/`admin`/`member`), shareable invitation links, and activity logs.
- Expense ledger with search, filtering, sorting, CSV export, and five validated splitting modes.
- 40+ ISO 4217 currencies with verified live exchange-rate snapshots (no fabricated fallback rates).
- Debt simplification engine with step-by-step explanations and settlement status tracking (`pending`/`completed`/`cancelled`) with audit trail.
- Interactive analytics dashboard (monthly, category, group, and member charts), light/dark mode, and in-app notifications.
- External REST API documentation (Swagger/OpenAPI) with `X-API-Key` authentication.

### 6. Technology Stack
- **Frontend:** React.js, Vite, Tailwind CSS, React Router, Recharts, Lucide React
- **Backend:** Python, FastAPI, Pydantic, SQLAlchemy ORM, Alembic
- **Database:** SQLite (local development) and PostgreSQL (production)
- **AI & External APIs:** Google Gemini REST API (`gemini-2.5-flash`), Exchange-Rate API (`open.er-api.com` / `frankfurter.app`)
- **Security & Testing:** `scrypt`, PyJWT, HMAC-SHA256 API keys, `pytest`
- **Deployment:** Vercel (frontend), Render/Docker (backend & PostgreSQL)

### 7. Generative AI Integration
The backend integrates directly with the official Google Gemini API to power **SLATE AI**. All financial calculations are performed deterministically by SLATE's backend ledger first; only authorized, verified summaries (balances, category totals, monthly trends, simplified transfers) are passed as context to Gemini via a server-side `GEMINI_API_KEY` header. Gemini answers natural-language queries (e.g., *"Who owes me money?"*, *"Explain our settlement plan"*, *"How can we reduce spending?"*) without inventing numbers or exposing credentials to the frontend.

### 8. API Integration
SLATE implements 37 documented REST endpoints (`/docs` Swagger UI) covering authentication, users, groups, expenses, balances, settlements, currencies, notifications, AI, and API keys. External applications authenticate via a separate `X-API-Key` header using hashed, scoped (`read`/`write`/`ai`), revocable keys with usage tracking and rate limiting.

### 9. Expected Application Outcome
A secure, responsive, deployment-ready global expense-sharing platform that eliminates rounding errors, minimizes group settlement transfers, enables external developer integration via REST APIs, and demonstrates practical, privacy-aware Generative AI grounded in real database records.
