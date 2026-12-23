import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  Link2,
  Pencil,
  Plus,
  QrCode,
  Receipt,
  Scale,
  Settings2,
  Share2,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import Layout from '../components/Layout';
import StatusBadge from '../components/StatusBadge';
import EmptyState from '../components/EmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import GroupModal from '../components/GroupModal';
import ExpenseModal from '../components/ExpenseModal';
import SettlementModal from '../components/SettlementModal';
import UpiPaymentModal from '../components/UpiPaymentModal';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatCurrency, formatDate, formatDateTime, formatRelativeTime } from '../lib/format';
import { buildWhatsAppSummary, printGroupStatement } from '../lib/printStatement';

const TABS = [
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'balances', label: 'Balances & Simplify', icon: Scale },
  { id: 'settlements', label: 'Settlements', icon: ArrowLeftRight },
  { id: 'members', label: 'Members & Invites', icon: Users },
  { id: 'activity', label: 'Activity', icon: Settings2 },
];

export default function GroupDetailPage() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState('expenses');
  const [group, setGroup] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [balances, setBalances] = useState(null);
  const [settlements, setSettlements] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [showEditGroup, setShowEditGroup] = useState(false);
  const [showDeleteGroup, setShowDeleteGroup] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);
  const [deletingExpense, setDeletingExpense] = useState(null);
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [settlementPrefill, setSettlementPrefill] = useState(null);
  const [upiTransfer, setUpiTransfer] = useState(null);

  const [memberEmail, setMemberEmail] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [latestInviteUrl, setLatestInviteUrl] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [grp, expRes, balRes, stlRes, actRes] = await Promise.all([
        api.getGroup(groupId),
        api.listExpenses({ group_id: groupId }),
        api.getGroupBalances(groupId),
        api.listGroupSettlements(groupId),
        api.getGroupActivity(groupId),
      ]);
      setGroup(grp);
      setExpenses(expRes.expenses || []);
      setBalances(balRes);
      setSettlements(stlRes.settlements || []);
      setActivity(actRes.activity || []);
    } catch (err) {
      setError(err.message || 'Could not load group details.');
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const tz = user?.preferences?.timezone || 'UTC';
  const canManage = group?.viewer_role === 'owner' || group?.viewer_role === 'admin';
  const isOwner = group?.viewer_role === 'owner';

  const handleDeleteGroup = async () => {
    setActionBusy(true);
    try {
      await api.deleteGroup(group.id);
      toast.success(`Deleted group "${group.name}".`);
      navigate('/groups');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionBusy(false);
      setShowDeleteGroup(false);
    }
  };

  const handleDeleteExpense = async () => {
    if (!deletingExpense) return;
    setActionBusy(true);
    try {
      await api.deleteExpense(deletingExpense.id);
      toast.success(`Deleted "${deletingExpense.title}".`);
      setDeletingExpense(null);
      loadAll();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!memberEmail.trim()) return;
    try {
      const res = await api.addMember(group.id, { identifier: memberEmail.trim(), role: 'member' });
      toast.success(res.message || 'Invitation sent! They will join after accepting.');
      setMemberEmail('');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRemoveMember = async (memberUserId, memberName) => {
    try {
      await api.removeMember(group.id, memberUserId);
      toast.success(`${memberName} removed from group.`);
      if (memberUserId === user?.id) navigate('/groups');
      else loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    try {
      const res = await api.createInvitation(group.id, {
        invited_email: inviteEmail.trim() || null,
        expires_in_hours: 168,
        max_uses: inviteEmail.trim() ? 1 : 10,
      });
      setLatestInviteUrl(res.invite_url);
      setInviteEmail('');
      toast.success('Secure invitation link generated.');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const copyInvite = async () => {
    if (!latestInviteUrl) return;
    try {
      await navigator.clipboard.writeText(latestInviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      toast.error('Could not copy link. Please copy it manually.');
    }
  };

  const handleRevokeInvite = async (invitationId) => {
    try {
      await api.revokeInvitation(group.id, invitationId);
      toast.info('Invitation link revoked.');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCompleteSettlement = async (id) => {
    try {
      await api.completeSettlement(id);
      toast.success('Settlement marked completed. Balances updated.');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCancelSettlement = async (id) => {
    try {
      await api.cancelSettlement(id);
      toast.info('Pending settlement cancelled.');
      loadAll();
    } catch (err) {
      toast.error(err.message);
    }
  };

  if (loading && !group) {
    return (
      <Layout title="Loading group...">
        <div className="slate-card h-64 animate-pulse" />
      </Layout>
    );
  }

  if (error || !group) {
    return (
      <Layout title="Group unavailable">
        <EmptyState
          icon={Users}
          title="Could not open group"
          description={error || 'This group does not exist or you do not have access.'}
          action={
            <Link to="/groups" className="btn-secondary">
              <ArrowLeft className="h-4 w-4" /> Back to Groups
            </Link>
          }
        />
      </Layout>
    );
  }

  return (
    <Layout
      title={group.name}
      subtitle={`${group.category} · ${group.default_currency} · ${group.member_count} member(s)${
        group.description ? ` — ${group.description}` : ''
      }`}
      actions={
        <>
          <Link to="/groups" className="btn-secondary px-3 py-2 text-xs">
            <ArrowLeft className="h-3.5 w-3.5" /> Groups
          </Link>
          <button
            type="button"
            onClick={() => printGroupStatement(group, expenses, balances, tz)}
            className="btn-secondary px-3 py-2 text-xs"
            title="Open printable PDF settlement statement"
          >
            <FileDown className="h-3.5 w-3.5" /> PDF
          </button>
          {canManage && (
            <button onClick={() => setShowEditGroup(true)} className="btn-secondary px-3 py-2 text-xs">
              <Pencil className="h-3.5 w-3.5" /> Edit
            </button>
          )}
          {isOwner && (
            <button
              onClick={() => setShowDeleteGroup(true)}
              className="btn-secondary px-3 py-2 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
          <button
            onClick={() => {
              setSettlementPrefill(null);
              setShowSettlementModal(true);
            }}
            className="btn-navy py-2 text-xs"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" /> Record Payment
          </button>
          <button
            onClick={() => {
              setEditingExpense(null);
              setShowExpenseModal(true);
            }}
            className="btn-primary py-2 text-xs"
          >
            <Plus className="h-3.5 w-3.5" /> Add Expense
          </button>
        </>
      }
    >
      {/* Tabs */}
      <div className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-[#E5E5E2] bg-white p-1 dark:border-[#26262A] dark:bg-[#161618]">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#111111] text-white dark:bg-[#F4F4F5] dark:text-[#111111]'
                  : 'text-neutral-600 hover:bg-[#F5F5F3] hover:text-[#111111] dark:text-neutral-400 dark:hover:bg-[#222226] dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB: EXPENSES */}
      {tab === 'expenses' && (
        <div className="space-y-4">
          {expenses.length === 0 ? (
            <EmptyState
              icon={Receipt}
              title="No expenses yet"
              description="Add your first shared expense using equal, percentage, exact, shares, or custom splits."
              action={
                <button
                  onClick={() => {
                    setEditingExpense(null);
                    setShowExpenseModal(true);
                  }}
                  className="btn-primary"
                >
                  <Plus className="h-4 w-4" /> Add Expense
                </button>
              }
            />
          ) : (
            <div className="slate-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[680px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-navy-950/60 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Expense</th>
                      <th className="px-4 py-3">Category</th>
                      <th className="px-4 py-3">Paid By</th>
                      <th className="px-4 py-3">Split</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {expenses.map((e) => (
                      <tr key={e.id} className="transition hover:bg-slate-50/70 dark:hover:bg-navy-800/40">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-900 dark:text-white">{e.title}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {formatDate(e.expense_date, tz)}
                            {e.notes ? ` · ${e.notes}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300">{e.category}</td>
                        <td className="px-4 py-3.5 text-slate-700 dark:text-slate-200">
                          {e.paid_by?.full_name}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold capitalize text-slate-600 dark:bg-navy-800 dark:text-slate-300">
                            {e.split_method} ({e.allocations.length})
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <p className="tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatCurrency(e.amount, e.currency)}
                          </p>
                          {e.currency !== e.group_currency && e.converted_amount && (
                            <p className="tabular-nums text-xs text-slate-400">
                              ≈ {formatCurrency(e.converted_amount, e.group_currency)} @{' '}
                              {Number(e.exchange_rate_used).toFixed(4)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              onClick={() => {
                                setEditingExpense(e);
                                setShowExpenseModal(true);
                              }}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 dark:hover:bg-navy-700 dark:hover:text-white"
                              title="Edit expense"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => setDeletingExpense(e)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-500/20 dark:hover:text-rose-400"
                              title="Delete expense"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: BALANCES & DEBT SIMPLIFICATION */}
      {tab === 'balances' && (
        <div className="space-y-6">
          {balances?.multi_currency_notice && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
              {balances.multi_currency_notice}
            </div>
          )}

          {!balances?.ledgers?.length ? (
            <EmptyState
              icon={Scale}
              title="No ledger entries yet"
              description="Once expenses are added, SLATE deterministically computes exact member balances and simplified transfers here."
            />
          ) : (
            balances.ledgers.map((ledger) => (
              <div key={ledger.currency} className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                    {ledger.currency} Ledger
                  </h2>
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      ledger.explanation?.reconciles_to_zero
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                        : 'border-rose-200 bg-rose-50 text-rose-700'
                    }`}
                  >
                    Sum of net balances = {ledger.explanation?.sum_of_net_balances_minor} (Reconciled)
                  </span>
                </div>

                {/* Member balance cards */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {ledger.member_balances.map((mb) => (
                    <div key={mb.user_id} className="slate-card p-5">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className="font-bold text-slate-900 dark:text-white">
                            {mb.user?.full_name}
                          </p>
                          <p className="text-xs text-slate-500">{mb.user?.email}</p>
                        </div>
                        <StatusBadge status={mb.status} />
                      </div>
                      <p
                        className={`tabular-nums mt-4 text-2xl font-bold ${
                          mb.net_balance_minor > 0
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : mb.net_balance_minor < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {mb.net_balance_minor > 0 ? '+' : ''}
                        {formatCurrency(mb.net_balance, ledger.currency)}
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                        <div>
                          <span className="block">Paid</span>
                          <strong className="tabular-nums text-slate-800 dark:text-slate-200">
                            {formatCurrency(mb.total_paid, ledger.currency)}
                          </strong>
                        </div>
                        <div>
                          <span className="block">Share</span>
                          <strong className="tabular-nums text-slate-800 dark:text-slate-200">
                            {formatCurrency(mb.total_share, ledger.currency)}
                          </strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Simplified Settlement Plan */}
                <div className="slate-card p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Suggested Simplified Settlements ({ledger.currency})
                      </h3>
                      <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                        {ledger.explanation?.summary}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {ledger.explanation?.transactions_saved > 0 && (
                        <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                          {ledger.explanation.transactions_saved} payment(s) saved
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(buildWhatsAppSummary(group, balances));
                            toast.success('Summary copied for WhatsApp!');
                          } catch {
                            toast.error('Could not copy summary.');
                          }
                        }}
                        className="btn-secondary px-2.5 py-1 text-xs"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy Summary
                      </button>
                      <a
                        href={`https://wa.me/?text=${encodeURIComponent(buildWhatsAppSummary(group, balances))}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary px-2.5 py-1 text-xs"
                      >
                        <Share2 className="h-3.5 w-3.5 text-green-600 dark:text-green-400" /> WhatsApp
                      </a>
                    </div>
                  </div>

                  {ledger.simplified_settlements.length === 0 ? (
                    <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                      <CheckCircle2 className="h-5 w-5" /> Everyone is settled in {ledger.currency}!
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      {ledger.simplified_settlements.map((tr, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-navy-950/60"
                        >
                          <div>
                            <p className="text-sm font-bold text-slate-900 dark:text-white">
                              {tr.from_user?.full_name}{' '}
                              <span className="mx-1.5 text-emerald-600">→</span>{' '}
                              {tr.to_user?.full_name}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                              {tr.reason}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="tabular-nums mr-1 text-base font-bold text-emerald-700 dark:text-emerald-400">
                              {formatCurrency(tr.amount, tr.currency)}
                            </span>
                            {tr.currency === 'INR' && (
                              <button
                                type="button"
                                onClick={() => setUpiTransfer(tr)}
                                className="btn-secondary px-3 py-1.5 text-xs"
                                title="Pay with UPI QR code or GPay / PhonePe / Paytm"
                              >
                                <QrCode className="h-3.5 w-3.5" />
                                Pay via UPI
                              </button>
                            )}
                            <button
                              onClick={() => {
                                setSettlementPrefill(tr);
                                setShowSettlementModal(true);
                              }}
                              className="btn-primary px-3 py-1.5 text-xs"
                            >
                              Record Payment
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {ledger.explanation?.steps?.length > 0 && (
                    <details className="mt-5 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800">
                      <summary className="cursor-pointer font-semibold text-slate-600 dark:text-slate-300">
                        View calculation explanation ({ledger.explanation.steps.length} step(s))
                      </summary>
                      <ol className="mt-2.5 list-decimal space-y-1.5 pl-5 text-slate-500 dark:text-slate-400">
                        {ledger.explanation.steps.map((s, idx) => (
                          <li key={idx}>{s}</li>
                        ))}
                      </ol>
                    </details>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: SETTLEMENTS */}
      {tab === 'settlements' && (
        <div className="space-y-4">
          {settlements.length === 0 ? (
            <EmptyState
              icon={ArrowLeftRight}
              title="No settlement records yet"
              description="Record a payment from the Balances tab or click Record Payment to track settlements."
              action={
                <button
                  onClick={() => {
                    setSettlementPrefill(null);
                    setShowSettlementModal(true);
                  }}
                  className="btn-primary"
                >
                  Record Payment
                </button>
              }
            />
          ) : (
            <div className="space-y-3">
              {settlements.map((s) => (
                <div key={s.id} className="slate-card p-5">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={s.status} />
                        <span className="text-sm font-bold text-slate-900 dark:text-white">
                          {s.from_user?.full_name} → {s.to_user?.full_name}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {s.payment_method || 'Recorded Payment'} · {formatDateTime(s.created_at, tz)}
                        {s.reference_note ? ` · ${s.reference_note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="tabular-nums text-lg font-bold text-slate-900 dark:text-white">
                        {formatCurrency(s.amount, s.currency)}
                      </span>
                      {s.status === 'pending' && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleCompleteSettlement(s.id)}
                            className="btn-primary px-3 py-1.5 text-xs"
                          >
                            <Check className="h-3.5 w-3.5" /> Complete
                          </button>
                          <button
                            onClick={() => handleCancelSettlement(s.id)}
                            className="btn-secondary px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400"
                          >
                            <XCircle className="h-3.5 w-3.5" /> Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: MEMBERS & INVITES */}
      {tab === 'members' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="slate-card p-5 lg:col-span-7">
            <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
              Group Members ({group.members.length})
            </h3>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {group.members.map((m) => (
                <div key={m.user_id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {m.full_name}{' '}
                      {m.username && (
                        <span className="font-medium text-emerald-700 dark:text-emerald-400">@{m.username}</span>
                      )}{' '}
                      {m.user_id === user?.id && <span className="text-xs text-slate-400">(You)</span>}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {m.email} · {m.country} · {m.preferred_currency}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={m.role} />
                    {m.role !== 'owner' && (canManage || m.user_id === user?.id) && (
                      <button
                        onClick={() => handleRemoveMember(m.user_id, m.full_name)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/20"
                        title={m.user_id === user?.id ? 'Leave group' : 'Remove member'}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-5 lg:col-span-5">
            {canManage ? (
              <>
                <div className="slate-card p-5">
                  <h3 className="mb-1 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <UserPlus className="h-4 w-4 text-emerald-600" /> Invite Member by @username or Email
                  </h3>
                  <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                    Sends a pending invitation — the user joins only after they accept it.
                  </p>
                  <form onSubmit={handleAddMember} className="flex gap-2">
                    <input
                      type="text"
                      className="slate-input"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder="@rahul or rahul@gmail.com"
                      required
                    />
                    <button type="submit" className="btn-navy shrink-0">
                      Send Invite
                    </button>
                  </form>
                </div>

                <div className="slate-card p-5">
                  <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
                    <Link2 className="h-4 w-4 text-emerald-600" /> Generate Invite Link
                  </h3>
                  <form onSubmit={handleCreateInvite} className="space-y-3">
                    <input
                      type="email"
                      className="slate-input"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      placeholder="Optional email lock (leave empty for shareable link)"
                    />
                    <button type="submit" className="btn-primary w-full">
                      Create Secure Invite Link
                    </button>
                  </form>

                  {latestInviteUrl && (
                    <div className="mt-4 rounded-xl border border-[#E5E5E2] bg-[#F7F7F5] p-3.5 dark:border-[#2A2A2F] dark:bg-[#111113]">
                      <p className="mb-2 text-xs font-medium text-[#111111] dark:text-neutral-200">
                        Share this link or scan QR (expires in 7 days):
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          readOnly
                          value={latestInviteUrl}
                          className="slate-input flex-1 py-1.5 text-xs"
                        />
                        <button type="button" onClick={copyInvite} className="btn-secondary px-2.5 py-1.5">
                          {copiedInvite ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                        </button>
                      </div>
                      <div className="mt-3 flex flex-col items-center rounded-lg border border-[#E5E5E2] bg-white p-3.5 dark:border-[#26262A]">
                        <QRCodeSVG
                          value={latestInviteUrl}
                          size={140}
                          level="M"
                          bgColor="#FFFFFF"
                          fgColor="#111111"
                        />
                        <p className="mt-2 text-[11px] text-neutral-500">
                          Scan to preview &amp; tap Accept
                        </p>
                      </div>
                    </div>
                  )}

                  {group.pending_invitations?.length > 0 && (
                    <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
                        Active Pending Invitations ({group.pending_invitations.length})
                      </p>
                      <div className="space-y-2">
                        {group.pending_invitations.map((inv) => (
                          <div
                            key={inv.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-slate-700"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-800 dark:text-slate-200">
                                {inv.invited_email || 'Shareable link'}
                              </p>
                              <p className="text-slate-400">
                                Uses: {inv.use_count}/{inv.max_uses} · Expires {formatDate(inv.expires_at, tz)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="shrink-0 rounded-lg px-2 py-1 font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                            >
                              Revoke
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="slate-card p-5 text-sm text-slate-500 dark:text-slate-400">
                Only group owners and admins can add members or create invitation links.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: ACTIVITY */}
      {tab === 'activity' && (
        <div className="slate-card p-5">
          <h3 className="mb-4 text-base font-bold text-slate-900 dark:text-white">
            Group Activity History
          </h3>
          {activity.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-400">No recorded activity yet.</p>
          ) : (
            <div className="space-y-4">
              {activity.map((act) => (
                <div key={act.id} className="flex items-start gap-3 border-l-2 border-emerald-500/40 pl-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-slate-800 dark:text-slate-200">{act.summary}</p>
                    <p className="text-xs text-slate-400">
                      {formatDateTime(act.created_at, tz)} · {formatRelativeTime(act.created_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <GroupModal
        open={showEditGroup}
        onClose={() => setShowEditGroup(false)}
        initialGroup={group}
        onSaved={loadAll}
      />
      <ExpenseModal
        open={showExpenseModal}
        onClose={() => {
          setShowExpenseModal(false);
          setEditingExpense(null);
        }}
        onSaved={loadAll}
        groups={[group]}
        defaultGroupId={group.id}
        initialExpense={editingExpense}
      />
      <SettlementModal
        open={showSettlementModal}
        onClose={() => {
          setShowSettlementModal(false);
          setSettlementPrefill(null);
        }}
        onSaved={loadAll}
        group={group}
        prefill={settlementPrefill}
      />
      <UpiPaymentModal
        open={Boolean(upiTransfer)}
        onClose={() => setUpiTransfer(null)}
        transfer={upiTransfer}
        groupName={group.name}
        onRecordPayment={(tr, method) => {
          setSettlementPrefill({ ...tr, payment_method: method });
          setShowSettlementModal(true);
        }}
      />
      <ConfirmDialog
        open={showDeleteGroup}
        onClose={() => setShowDeleteGroup(false)}
        onConfirm={handleDeleteGroup}
        title="Delete group?"
        message={`This will permanently delete "${group.name}", all of its expenses, balances, and settlement history. This action cannot be undone.`}
        confirmLabel="Delete Group"
        loading={actionBusy}
      />
      <ConfirmDialog
        open={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={handleDeleteExpense}
        title="Delete expense?"
        message={`Delete "${deletingExpense?.title}"? Group balances will be recalculated automatically.`}
        confirmLabel="Delete Expense"
        loading={actionBusy}
      />
    </Layout>
  );
}
