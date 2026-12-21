import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Receipt,
  Search,
  Settings,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api, resolveMediaUrl } from '../lib/api';
import { getInitials } from '../lib/format';
import BrandMark from './BrandMark';
import CommandSearch from './CommandSearch';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/groups', label: 'Groups', icon: Users },
  { to: '/expenses', label: 'Expenses', icon: Receipt },
  { to: '/settlements', label: 'Settlements', icon: ArrowLeftRight },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/assistant', label: 'SLATE AI', icon: Sparkles },
];

const SECONDARY_ITEMS = [
  { to: '/api-keys', label: 'API Keys', icon: KeyRound },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/settings', label: 'Settings', icon: Settings },
];

let lastBadgeFetchAt = 0;
let cachedBadgeCounts = { unread: 0, invites: 0 };
const BADGE_CACHE_TTL_MS = 30000;

export default function Layout({ children, title, subtitle, actions }) {
  const { user, logout } = useAuth();
  const { isDark, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(cachedBadgeCounts.unread);
  const [inviteCount, setInviteCount] = useState(cachedBadgeCounts.invites);

  const refreshUnread = useCallback((force = false) => {
    const now = Date.now();
    if (!force && lastBadgeFetchAt > 0 && now - lastBadgeFetchAt < BADGE_CACHE_TTL_MS) {
      setUnreadCount(cachedBadgeCounts.unread);
      setInviteCount(cachedBadgeCounts.invites);
      return;
    }
    lastBadgeFetchAt = now;
    api
      .listNotifications(true)
      .then((res) => {
        const count = res.unread_count || 0;
        cachedBadgeCounts = { ...cachedBadgeCounts, unread: count };
        setUnreadCount(count);
      })
      .catch(() => {});
    api
      .listMyInvitations()
      .then((res) => {
        const count = res.total || 0;
        cachedBadgeCounts = { ...cachedBadgeCounts, invites: count };
        setInviteCount(count);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshUnread(false);
  }, [location.pathname, refreshUnread]);

  useEffect(() => {
    const onForceRefresh = () => refreshUnread(true);
    window.addEventListener('slate:notifications-updated', onForceRefresh);
    return () => window.removeEventListener('slate:notifications-updated', onForceRefresh);
  }, [refreshUnread]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleLogout = async () => {
    lastBadgeFetchAt = 0;
    cachedBadgeCounts = { unread: 0, invites: 0 };
    await logout();
    navigate('/login');
  };

  const renderNavLink = (item) => {
    const Icon = item.icon;
    return (
      <NavLink
        key={item.to}
        to={item.to}
        onClick={() => setSidebarOpen(false)}
        className={({ isActive }) =>
          `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
            isActive
              ? 'bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-navy-800 dark:hover:text-white'
          }`
        }
      >
        <span className="flex items-center gap-3">
          <Icon className="h-[18px] w-[18px]" />
          <span>{item.label}</span>
        </span>
        {item.to === '/notifications' && unreadCount > 0 && (
          <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
        {item.to === '/groups' && inviteCount > 0 && (
          <span
            className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold text-white"
            title={`${inviteCount} pending group invitation(s)`}
          >
            {inviteCount}
          </span>
        )}
      </NavLink>
    );
  };

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-5 py-5">
        <Link to="/dashboard" onClick={() => setSidebarOpen(false)}>
          <BrandMark size={34} />
        </Link>
        <button
          onClick={() => setSidebarOpen(false)}
          className="rounded-lg p-1 text-slate-500 lg:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
        <div className="space-y-1">{NAV_ITEMS.map(renderNavLink)}</div>
        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <p className="mb-2 px-3.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Platform
          </p>
          <div className="space-y-1">{SECONDARY_ITEMS.map(renderNavLink)}</div>
        </div>
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 dark:bg-navy-950/60">
          {user?.avatar_url ? (
            <img
              src={resolveMediaUrl(user.avatar_url)}
              alt={user.full_name}
              className="h-9 w-9 rounded-full object-cover"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy-900 text-xs font-bold text-white dark:bg-emerald-600">
              {getInitials(user?.full_name)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {user?.full_name}
            </p>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              {user?.username ? `@${user.username} · ` : ''}
              {user?.preferred_currency} · {user?.country}
            </p>
          </div>
          <button
            onClick={handleLogout}
            title="Sign out"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-200 hover:text-rose-600 dark:hover:bg-navy-800 dark:hover:text-rose-400"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-navy-950">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white dark:border-slate-800/80 dark:bg-navy-900 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 bg-white shadow-elevated dark:bg-navy-900">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md dark:border-slate-800/80 dark:bg-navy-900/85 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 lg:hidden dark:border-slate-700 dark:text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <button
              onClick={() => setSearchOpen(true)}
              className="flex w-44 items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500 transition hover:border-slate-300 sm:w-72 dark:border-slate-700 dark:bg-navy-950 dark:text-slate-400"
            >
              <span className="flex items-center gap-2 truncate">
                <Search className="h-4 w-4 shrink-0" />
                <span className="truncate">Search groups &amp; expenses...</span>
              </span>
              <kbd className="hidden rounded border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold sm:inline dark:border-slate-600">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={toggle}
              className="rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-navy-800"
              aria-label="Toggle theme"
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Link
              to="/notifications"
              className="relative rounded-xl border border-slate-200 p-2 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-navy-800"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500" />
              )}
            </Link>
            <Link
              to="/assistant"
              className="hidden items-center gap-1.5 rounded-xl bg-navy-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-navy-800 sm:inline-flex dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask SLATE AI
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {(title || actions) && (
            <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                {title && (
                  <h1 className="truncate text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                    {title}
                  </h1>
                )}
                {subtitle && (
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
                )}
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
            </div>
          )}
          {children}
        </main>
      </div>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
