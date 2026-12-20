import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Mail, Plus, Search, Users, X } from 'lucide-react';
import Layout from '../components/Layout';
import EmptyState from '../components/EmptyState';
import GroupModal from '../components/GroupModal';
import StatusBadge from '../components/StatusBadge';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { GROUP_CATEGORIES } from '../lib/constants';
import { formatCurrency, formatDate } from '../lib/format';

export default function GroupsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const tz = user?.preferences?.timezone || 'UTC';
  const [groups, setGroups] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [busyInviteId, setBusyInviteId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const loadInvitations = useCallback(() => {
    api
      .listMyInvitations()
      .then((res) => setInvitations(res.invitations || []))
      .catch(() => setInvitations([]));
  }, []);

  const loadGroups = useCallback(() => {
    setLoading(true);
    api
      .listGroups({ search: search.trim() || undefined, category: category || undefined })
      .then((res) => setGroups(res.groups || []))
      .catch(() => setGroups([]))
      .finally(() => setLoading(false));
  }, [search, category]);

  useEffect(() => {
    loadInvitations();
  }, [loadInvitations]);

  useEffect(() => {
    const timer = setTimeout(loadGroups, 180);
    return () => clearTimeout(timer);
  }, [loadGroups]);

  const handleAcceptInvite = async (inv) => {
    setBusyInviteId(inv.id);
    try {
      await api.acceptInvitationById(inv.id);
      toast.success(`Joined "${inv.group_name}"!`);
      window.dispatchEvent(new Event('slate:notifications-updated'));
      loadInvitations();
      loadGroups();
    } catch (err) {
      toast.error(err.message || 'Could not accept invitation.');
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleDeclineInvite = async (inv) => {
    setBusyInviteId(inv.id);
    try {
      await api.declineInvitationById(inv.id);
      toast.info(`Declined invitation to "${inv.group_name}".`);
      window.dispatchEvent(new Event('slate:notifications-updated'));
      loadInvitations();
    } catch (err) {
      toast.error(err.message || 'Could not decline invitation.');
    } finally {
      setBusyInviteId(null);
    }
  };

  return (
    <Layout
      title="Groups"
      subtitle="Manage shared travel trips, households, events, dining groups, and teams."
      actions={
        <button onClick={() => setShowCreate(true)} className="btn-primary">
          <Plus className="h-4 w-4" /> Create Group
        </button>
      }
    >
      {invitations.length > 0 && (
        <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-emerald-900 dark:text-emerald-200">
            <Mail className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Pending Group Invitations ({invitations.length})
          </div>
          <div className="space-y-2.5">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200/80 bg-white px-4 py-3 sm:flex-row sm:items-center dark:border-emerald-500/20 dark:bg-navy-900"
              >
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {inv.group_name}
                    <span className="ml-2 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-navy-800 dark:text-slate-300">
                      {inv.group_category} · {inv.default_currency}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Invited by <strong>{inv.invited_by_name}</strong> · Expires {formatDate(inv.expires_at, tz)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => handleAcceptInvite(inv)}
                    disabled={busyInviteId === inv.id}
                    className="btn-primary px-3 py-1.5 text-xs"
                  >
                    <Check className="h-3.5 w-3.5" /> Accept
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeclineInvite(inv)}
                    disabled={busyInviteId === inv.id}
                    className="btn-secondary px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400"
                  >
                    <X className="h-3.5 w-3.5" /> Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <div className="mb-6 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            className="slate-input pl-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groups by name or description..."
          />
        </div>
        <select
          className="slate-input sm:w-48"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All Categories</option>
          {GROUP_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="slate-card h-44 animate-pulse" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Users}
          title={search || category ? 'No matching groups' : 'No groups yet'}
          description="Create a group to track shared expenses, invite members, and simplify settlements."
          action={
            <button onClick={() => setShowCreate(true)} className="btn-primary">
              <Plus className="h-4 w-4" /> Create Group
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => {
            const defNet = g.user_net_by_currency?.[g.default_currency];
            const netMinor = defNet?.net_balance_minor || 0;
            const totalSpend = g.total_spend_by_currency?.[g.default_currency]?.amount || '0';

            return (
              <Link
                key={g.id}
                to={`/groups/${g.id}`}
                className="slate-card group flex flex-col justify-between p-5 transition hover:-translate-y-0.5 hover:border-emerald-300 dark:hover:border-emerald-500/50"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600 dark:bg-navy-800 dark:text-slate-300">
                      {g.category}
                    </span>
                    <StatusBadge status={g.viewer_role} />
                  </div>
                  <h3 className="mt-3 text-lg font-bold text-slate-900 group-hover:text-emerald-700 dark:text-white dark:group-hover:text-emerald-400">
                    {g.name}
                  </h3>
                  {g.description && (
                    <p className="mt-1 line-clamp-2 text-sm text-slate-500 dark:text-slate-400">
                      {g.description}
                    </p>
                  )}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {g.member_count} member(s) · {g.expense_count} expense(s)
                    </span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {g.default_currency}
                    </span>
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between">
                    <span className="text-xs text-slate-400">
                      Spent{' '}
                      <strong className="tabular-nums text-slate-700 dark:text-slate-200">
                        {formatCurrency(totalSpend, g.default_currency)}
                      </strong>
                    </span>
                    <span
                      className={`tabular-nums text-sm font-bold ${
                        netMinor > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : netMinor < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500'
                      }`}
                    >
                      {netMinor === 0
                        ? 'Settled'
                        : `${netMinor > 0 ? '+' : ''}${formatCurrency(
                            defNet.net_balance,
                            g.default_currency
                          )}`}
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      <GroupModal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        onSaved={loadGroups}
      />
    </Layout>
  );
}
