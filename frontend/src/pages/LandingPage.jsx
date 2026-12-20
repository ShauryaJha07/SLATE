import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Globe2,
  KeyRound,
  Layers,
  Lock,
  Moon,
  Scale,
  Sparkles,
  Sun,
} from 'lucide-react';
import BrandMark from '../components/BrandMark';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

const FEATURES = [
  {
    icon: Scale,
    title: '5 Exact Splitting Methods',
    desc: 'Split equally, by percentage (100%), exact amounts, weighted shares, or custom labeled allocations using integer minor-unit math.',
  },
  {
    icon: Layers,
    title: 'Intelligent Debt Simplification',
    desc: 'Minimize group transactions with exact offset detection and greedy min-cash-flow matching—complete with mathematical reconciliation proof.',
  },
  {
    icon: Globe2,
    title: 'Multi-Currency Global Ledgers',
    desc: '40+ ISO 4217 currencies including JPY, KWD, INR, EUR, USD, and GBP with verified live FX snapshots and zero silent rate invention.',
  },
  {
    icon: Sparkles,
    title: 'SLATE AI (Google Gemini)',
    desc: 'Ask natural-language questions about spending, categories, and settlements—grounded strictly in verified backend ledger records.',
  },
  {
    icon: KeyRound,
    title: 'External REST API & Keys',
    desc: 'Connect external apps with scoped, hashed, revocable API keys and interactive OpenAPI/Swagger documentation.',
  },
  {
    icon: Lock,
    title: 'Security & Audit Trail',
    desc: 'Scrypt password hashing, session token rotation, strict group authorization, immutable settlement audit logs, and rate limiting.',
  },
];

export default function LandingPage() {
  const { isDark, toggle } = useTheme();
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-navy-950 dark:text-slate-100">
      {/* Top nav */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-navy-950/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandMark size={34} />
          <div className="flex items-center gap-3">
            <button
              onClick={toggle}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-navy-900"
              aria-label="Toggle theme"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {isAuthenticated ? (
              <Link to="/dashboard" className="btn-primary py-2 text-sm">
                Open Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="hidden px-3 py-2 text-sm font-semibold text-slate-700 transition hover:text-navy-900 sm:inline-block dark:text-slate-300 dark:hover:text-white"
                >
                  Sign In
                </Link>
                <Link to="/register" className="btn-primary py-2 text-sm">
                  Get Started <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-white dark:border-slate-800/80 dark:bg-navy-900">
        <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:px-8 lg:py-24">
          <div className="lg:col-span-7">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
              Global Group Expense &amp; Settlement Platform
            </div>
            <h1 className="text-4xl font-extrabold tracking-tight text-navy-900 sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08] dark:text-white">
              Split Fair.
              <br />
              Settle Smart.{' '}
              <span className="text-emerald-600 dark:text-emerald-400">Anywhere.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg dark:text-slate-300">
              SLATE helps international travelers, roommates, families, and teams track shared
              expenses across currencies with exact minor-unit accuracy, automated debt
              simplification, and a Gemini-powered AI financial assistant.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to={isAuthenticated ? '/dashboard' : '/register'} className="btn-primary px-6 py-3 text-sm">
                Start with SLATE <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/login" className="btn-secondary px-6 py-3 text-sm">
                Sign in to workspace
              </Link>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Zero floating-point rounding drift
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> 40+ ISO 4217 currencies
              </span>
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> REST API + Swagger docs
              </span>
            </div>
          </div>

          {/* Product UI Illustration */}
          <div className="lg:col-span-5">
            <div className="rounded-3xl border border-slate-200 bg-navy-900 p-6 text-white shadow-elevated dark:border-slate-700/80 dark:bg-navy-950">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Ledger Example · Simplification
                  </p>
                  <p className="mt-1 text-lg font-bold">Debt Offset Preview</p>
                </div>
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                  Reconciled = 0
                </span>
              </div>
              <div className="mt-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2.5">
                  <span className="text-slate-300">Person A owes Person B</span>
                  <span className="tabular-nums font-semibold text-slate-100">₹300.00</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2.5">
                  <span className="text-slate-300">Person B owes Person C</span>
                  <span className="tabular-nums font-semibold text-slate-100">₹200.00</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-white/5 px-3.5 py-2.5">
                  <span className="text-slate-300">Person C owes Person A</span>
                  <span className="tabular-nums font-semibold text-slate-100">₹100.00</span>
                </div>
              </div>
              <div className="mt-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                  Simplified Settlement Plan (2 payments)
                </p>
                <div className="mt-2.5 space-y-2 text-sm font-medium">
                  <div className="flex items-center justify-between">
                    <span>Person A → Person B</span>
                    <span className="tabular-nums text-emerald-300">₹100.00 INR</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Person A → Person C</span>
                    <span className="tabular-nums text-emerald-300">₹100.00 INR</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Grid */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-12 max-w-2xl">
          <h2 className="text-3xl font-bold tracking-tight text-navy-900 dark:text-white">
            Engineered for accuracy across borders
          </h2>
          <p className="mt-3 text-slate-600 dark:text-slate-400">
            Built with deterministic ledger accounting, strict access isolation, and transparent
            currency handling.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="slate-card p-6">
                <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {f.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-8 dark:border-slate-800 dark:bg-navy-900">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <BrandMark size={28} />
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <Link to="/privacy" className="hover:text-emerald-600 hover:underline dark:hover:text-emerald-400">
              Privacy Policy
            </Link>
            <span>SLATE — Split Fair. Settle Smart. Anywhere.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
