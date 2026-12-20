import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Plus,
  Receipt,
  Scale,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Layout from '../components/Layout';
import StatCard from '../components/StatCard';
import EmptyState from '../components/EmptyState';
import GroupModal from '../components/GroupModal';
import ExpenseModal from '../components/ExpenseModal';
import PendingInvitationsCard from '../components/PendingInvitationsCard';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CHART_COLORS } from '../lib/constants';
import { formatCurrency, formatDate, formatRelativeTime } from '../lib/format';

export default function DashboardPage() {
  const { user } = useAuth();
  const [selectedCurrency, setSelectedCurrency] = useState(null);
  const [summary, setSummary] = useState(null);
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);

  const loadData = useCallback(async (cur = selectedCurrency) => {
    setLoading(true);
    setError('');
    try {
      const [sumRes, grpRes] = await Promise.all([api.getDashboard(cur), api.listGroups()]);
      setSummary(sumRes);
      setGroups(grpRes.groups || []);
      if (!cur && sumRes?.active_currency) {
        setSelectedCurrency(sumRes.active_currency);
      }
    } catch (err) {
      setError(err.message || 'Could not load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [selectedCurrency]);

  useEffect(() => {
    loadData(selectedCurrency);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCurrency]);

  const kpis = summary?.kpis;
  const activeCur = summary?.active_currency || user?.preferred_currency || 'INR';
  const netMinor = kpis?.net_balance_minor || 0;
  const tz = user?.preferences?.timezone || 'UTC';

  return (
    <Layout
      title={`Welcome back, ${user?.full_name?.split(' ')[0] || 'there'}`}
      subtitle="Real-time overview of your shared expenses, balances, and settlements."
      actions={
        <>
          {summary?.available_currencies?.length > 1 && (
            <select
              value={activeCur}
              onChange={(e) => setSelectedCurrency(e.target.value)}
              className="slate-input w-28 py-2 text-xs font-semibold"
              aria-label="Filter dashboard currency"
            >
              {summary.available_currencies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
          <button onClick={() => setShowGroupModal(true)} className="btn-secondary">
            <Users className="h-4 w-4" /> New Group
          </button>
          <button
            onClick={() => setShowExpenseModal(true)}
            className="btn-primary"
            disabled={groups.length === 0}
            title={groups.length === 0 ? 'Create a group first' : 'Add a new expense'}
          >
            <Plus className="h-4 w-4" /> Add Expense
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </div>
      )}

      {loading && !summary ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="slate-card h-28 animate-pulse bg-slate-200/60 dark:bg-navy-900" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <PendingInvitationsCard onChanged={() => loadData(selectedCurrency)} compact />

          {/* Primary Financial KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label={`Total Group Expenses (${activeCur})`}
              value={formatCurrency(kpis?.total_group_expenses || 0, activeCur)}
              subtitle={`${summary?.active_groups_count || 0} active group(s)`}
              icon={Wallet}
              tone="navy"
            />
            <StatCard
              label="You Owe"
              value={formatCurrency(kpis?.you_owe || 0, activeCur)}
              subtitle="Across open currency ledgers"
              icon={ArrowUpRight}
              tone={kpis?.you_owe_minor > 0 ? 'rose' : 'default'}
            />
            <StatCard
              label="Others Owe You"
              value={formatCurrency(kpis?.others_owe_you || 0, activeCur)}
              subtitle="Receivable net balances"
              icon={ArrowDownLeft}
              tone={kpis?.others_owe_you_minor > 0 ? 'emerald' : 'default'}
            />
            <StatCard
              label="Your Net Balance"
              value={formatCurrency(kpis?.net_balance || 0, activeCur)}
              subtitle={
                netMinor > 0
                  ? 'Overall you are owed money'
                  : netMinor < 0
                  ? 'Overall you owe money'
                  : 'Completely settled'
              }
              icon={Scale}
              tone={netMinor > 0 ? 'emerald' : netMinor < 0 ? 'rose' : 'default'}
            />
          </div>

          {/* Quick Actions Bar */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Link
              to="/settlements"
              className="slate-card flex items-center justify-between p-4 transition hover:border-emerald-300 dark:hover:border-emerald-600/50"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                  <ArrowLeftRight className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-bold text-slate-900 dark:text-white">
                    View Settlements
                  </span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">
                    {summary?.pending_settlements_count || 0} pending payment(s)
                  </span>
                </span>
              </span>
            </Link>

            <button
              onClick={() => setShowGroupModal(true)}
              className="slate-card flex items-center gap-3 p-4 text-left transition hover:border-emerald-300 dark:hover:border-emerald-600/50"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Users className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900 dark:text-white">
                  Create Group
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  Trips, rent, dining, or teams
                </span>
              </span>
            </button>

            <button
              onClick={() => setShowExpenseModal(true)}
              disabled={groups.length === 0}
              className="slate-card flex items-center gap-3 p-4 text-left transition hover:border-emerald-300 disabled:opacity-50 dark:hover:border-emerald-600/50"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                <Receipt className="h-4 w-4" />
              </span>
              <span>
                <span className="block text-sm font-bold text-slate-900 dark:text-white">
                  Add Expense
                </span>
                <span className="block text-xs text-slate-500 dark:text-slate-400">
                  5 exact split methods supported
                </span>
              </span>
            </button>
          </div>

          {groups.length === 0 ? (
            <EmptyState
              icon={Users}
              title="Welcome to SLATE"
              description="Create your first group to start adding shared expenses, calculating exact balances, and simplifying settlements across any currency."
              action={
                <button onClick={() => setShowGroupModal(true)} className="btn-primary">
                  <Plus className="h-4 w-4" /> Create Your First Group
                </button>
              }
            />
          ) : (
            <>
              {/* Multi-currency summary pills if user has expenses in multiple currencies */}
              {summary?.totals_by_currency && Object.keys(summary.totals_by_currency).length > 1 && (
                <div className="slate-card p-4">
                  <p className="mb-2.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Separate Currency Ledgers (Never Silently Mixed)
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {Object.values(summary.totals_by_currency).map((row) => (
                      <button
                        key={row.currency}
                        onClick={() => setSelectedCurrency(row.currency)}
                        className={`rounded-xl border px-3.5 py-2 text-left text-xs transition ${
                          row.currency === activeCur
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15'
                            : 'border-slate-200 bg-slate-50 hover:border-slate-300 dark:border-slate-700 dark:bg-navy-950'
                        }`}
                      >
                        <span className="font-bold text-slate-900 dark:text-white">
                          {row.currency}
                        </span>
                        <span className="tabular-nums ml-2 text-slate-600 dark:text-slate-300">
                          Net {formatCurrency(row.net_balance, row.currency)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Charts row */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="slate-card p-5 lg:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Monthly Expense Summary ({activeCur})
                    </h2>
                  </div>
                  {summary?.monthly_summary?.length > 0 ? (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={summary.monthly_summary}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                          <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} />
                          <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                          <Tooltip
                            formatter={(val) => [formatCurrency(val, activeCur), 'Spent']}
                            contentStyle={{
                              borderRadius: '12px',
                              border: '1px solid rgba(148,163,184,0.25)',
                              backgroundColor: '#0F1F38',
                              color: '#FFFFFF',
                            }}
                          />
                          <Bar dataKey="amount" fill="#059669" radius={[8, 8, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                      Add expenses in {activeCur} to view monthly spending trends.
                    </div>
                  )}
                </div>

                <div className="slate-card p-5 lg:col-span-5">
                  <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
                    Spending by Category ({activeCur})
                  </h2>
                  {summary?.spending_by_category?.length > 0 ? (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={summary.spending_by_category}
                            dataKey="amount"
                            nameKey="category"
                            innerRadius={55}
                            outerRadius={88}
                            paddingAngle={3}
                          >
                            {summary.spending_by_category.map((_entry, idx) => (
                              <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val) => formatCurrency(val, activeCur)} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="flex h-64 items-center justify-center text-sm text-slate-400">
                      No categorized expenses in {activeCur} yet.
                    </div>
                  )}
                  {summary?.spending_by_category?.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                      {summary.spending_by_category.slice(0, 6).map((c, idx) => (
                        <span key={c.category} className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                          />
                          {c.category}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Group-wise Expense Overview */}
              {summary?.group_overview?.length > 0 && (
                <div className="slate-card p-5">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Group-wise Expense Overview ({activeCur})
                    </h2>
                    <Link
                      to="/analytics"
                      className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      Full analytics
                    </Link>
                  </div>
                  <div className="h-56">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={summary.group_overview} layout="vertical">
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                        <XAxis type="number" tick={{ fontSize: 12, fill: '#64748B' }} />
                        <YAxis
                          dataKey="group_name"
                          type="category"
                          width={140}
                          tick={{ fontSize: 12, fill: '#64748B' }}
                        />
                        <Tooltip formatter={(val) => [formatCurrency(val, activeCur), 'Total Spent']} />
                        <Bar dataKey="amount" fill="#0F1F38" radius={[0, 8, 8, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Group overview + recent expenses + activity */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                <div className="slate-card p-5 lg:col-span-7">
                  <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      Recent Expenses
                    </h2>
                    <Link
                      to="/expenses"
                      className="text-xs font-semibold text-emerald-600 hover:underline dark:text-emerald-400"
                    >
                      View all
                    </Link>
                  </div>
                  {summary?.recent_expenses?.length > 0 ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {summary.recent_expenses.map((e) => (
                        <Link
                          key={e.id}
                          to={`/groups/${e.group_id}`}
                          className="flex items-center justify-between gap-3 py-3 transition hover:opacity-80"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {e.title}
                            </p>
                            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                              {e.group_name} · Paid by {e.paid_by_name} · {formatDate(e.expense_date, tz)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="tabular-nums text-sm font-bold text-slate-900 dark:text-white">
                              {formatCurrency(e.amount, e.currency)}
                            </p>
                            <p className="text-[11px] uppercase text-slate-400">{e.split_method}</p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-slate-400">No expenses logged yet.</p>
                  )}
                </div>

                <div className="slate-card p-5 lg:col-span-5">
                  <h2 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
                    Recent Activity
                  </h2>
                  {summary?.recent_activity?.length > 0 ? (
                    <div className="space-y-3">
                      {summary.recent_activity.slice(0, 7).map((act) => (
                        <div key={act.id} className="flex items-start gap-3 text-sm">
                          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                          <div className="min-w-0">
                            <p className="text-slate-700 dark:text-slate-200">{act.summary}</p>
                            <p className="text-xs text-slate-400">
                              {formatRelativeTime(act.created_at)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="py-8 text-center text-sm text-slate-400">No recent activity yet.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      <GroupModal
        open={showGroupModal}
        onClose={() => setShowGroupModal(false)}
        onSaved={() => loadData(selectedCurrency)}
      />
      <ExpenseModal
        open={showExpenseModal}
        onClose={() => setShowExpenseModal(false)}
        onSaved={() => loadData(selectedCurrency)}
        groups={groups}
      />
    </Layout>
  );
}
