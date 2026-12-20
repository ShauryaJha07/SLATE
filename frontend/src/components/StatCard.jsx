import React from 'react';

export default function StatCard({ label, value, subtitle, icon: Icon, tone = 'default' }) {
  const toneStyles = {
    default: 'bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-slate-200',
    emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
    rose: 'bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
    amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
    navy: 'bg-navy-50 text-navy-800 dark:bg-slate-800 dark:text-slate-200',
  }[tone];

  const valueColor = {
    default: 'text-slate-900 dark:text-white',
    emerald: 'text-emerald-700 dark:text-emerald-400',
    rose: 'text-rose-700 dark:text-rose-400',
    amber: 'text-amber-700 dark:text-amber-400',
    navy: 'text-navy-900 dark:text-white',
  }[tone];

  return (
    <div className="slate-card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {label}
          </p>
          <p className={`tabular-nums mt-2 truncate text-2xl font-bold tracking-tight ${valueColor}`}>
            {value}
          </p>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        {Icon && (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${toneStyles}`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </div>
  );
}
