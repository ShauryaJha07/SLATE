import React, { useEffect, useState } from 'react';
import { ArrowRightLeft, RefreshCw } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Layout from '../components/Layout';
import EmptyState from '../components/EmptyState';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { CHART_COLORS, CURRENCIES } from '../lib/constants';
import { formatCurrency, formatDateTime } from '../lib/format';

export default function AnalyticsPage() {
  const { user } = useAuth();
  const [currency, setCurrency] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  // Live verified currency converter state
  const [fxAmount, setFxAmount] = useState('100');
  const [fxFrom, setFxFrom] = useState(user?.preferred_currency || 'USD');
  const [fxTo, setFxTo] = useState(user?.preferred_currency === 'EUR' ? 'USD' : 'EUR');
  const [fxResult, setFxResult] = useState(null);
  const [fxError, setFxError] = useState('');
  const [fxLoading, setFxLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    api
      .getDashboard(currency)
      .then((res) => {
        setData(res);
        if (!currency && res.active_currency) setCurrency(res.active_currency);
      })
      .finally(() => setLoading(false));
  }, [currency]);

  const handleConvert = async (e) => {
    e.preventDefault();
    setFxLoading(true);
    setFxError('');
    setFxResult(null);
    try {
      const res = await api.convertCurrency(fxAmount, fxFrom, fxTo);
      setFxResult(res);
    } catch (err) {
      setFxError(err.message || 'Live exchange rate service is unavailable.');
    } finally {
      setFxLoading(false);
    }
  };

  const activeCur = data?.active_currency || user?.preferred_currency || 'USD';
  const tz = user?.preferences?.timezone || 'UTC';

  return (
    <Layout
      title="Analytics & Currency Tools"
      subtitle="Spending insights, category & member trends, and verified live exchange-rate lookup."
      actions={
        data?.available_currencies?.length > 1 && (
          <select
            value={activeCur}
            onChange={(e) => setCurrency(e.target.value)}
            className="slate-input w-28 py-2 text-xs font-semibold"
          >
            {data.available_currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )
      }
    >
      {/* Live Currency Converter */}
      <div className="slate-card mb-6 p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <ArrowRightLeft className="h-4 w-4 text-emerald-600" /> Live Exchange-Rate Converter
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Powered strictly by live provider rates with timestamp. Never invents fallback rates.
            </p>
          </div>
        </div>
        <form onSubmit={handleConvert} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <input
            className="slate-input tabular-nums"
            value={fxAmount}
            onChange={(e) => setFxAmount(e.target.value)}
            placeholder="Amount"
            required
          />
          <select className="slate-input" value={fxFrom} onChange={(e) => setFxFrom(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                From: {c.code} ({c.symbol})
              </option>
            ))}
          </select>
          <select className="slate-input" value={fxTo} onChange={(e) => setFxTo(e.target.value)}>
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                To: {c.code} ({c.symbol})
              </option>
            ))}
          </select>
          <button type="submit" className="btn-navy" disabled={fxLoading}>
            <RefreshCw className={`h-4 w-4 ${fxLoading ? 'animate-spin' : ''}`} />
            {fxLoading ? 'Fetching...' : 'Convert'}
          </button>
        </form>
        {fxError && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            {fxError}
          </p>
        )}
        {fxResult && (
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <span className="tabular-nums font-bold text-emerald-900 dark:text-emerald-200">
              {formatCurrency(fxResult.original_amount, fxResult.from_currency)} ={' '}
              {formatCurrency(fxResult.converted_amount, fxResult.to_currency)}
            </span>
            <span className="text-xs text-emerald-800/80 dark:text-emerald-300/80">
              Rate {Number(fxResult.rate).toFixed(6)} · Source: {fxResult.provider} ·{' '}
              {formatDateTime(fxResult.fetched_at, tz)}
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="slate-card h-72 animate-pulse" />
          ))}
        </div>
      ) : !data?.monthly_summary?.length ? (
        <EmptyState
          title="No analytics data yet"
          description={`Add expenses in ${activeCur} to visualize monthly trends, category shares, group totals, and settlement history.`}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="slate-card p-5">
            <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
              Monthly Spending Trend ({activeCur})
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.monthly_summary}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                  <Tooltip formatter={(val) => formatCurrency(val, activeCur)} />
                  <Line type="monotone" dataKey="amount" stroke="#059669" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="slate-card p-5">
            <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
              Category Breakdown ({activeCur})
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.spending_by_category}
                    dataKey="amount"
                    nameKey="category"
                    innerRadius={52}
                    outerRadius={90}
                    paddingAngle={2}
                  >
                    {data.spending_by_category.map((_e, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val) => formatCurrency(val, activeCur)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="slate-card p-5">
            <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
              Spending by Group ({activeCur})
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.group_overview} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis type="number" tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis dataKey="group_name" type="category" width={120} tick={{ fontSize: 12, fill: '#64748B' }} />
                  <Tooltip formatter={(val) => formatCurrency(val, activeCur)} />
                  <Bar dataKey="amount" fill="#0F1F38" radius={[0, 8, 8, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="slate-card p-5">
            <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
              Paid by Member ({activeCur})
            </h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.member_spending}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748B' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748B' }} />
                  <Tooltip formatter={(val) => formatCurrency(val, activeCur)} />
                  <Bar dataKey="amount" fill="#10B981" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
