import React, { useEffect, useState } from 'react';
import { Info } from 'lucide-react';
import { api } from '../lib/api';
import { CURRENCIES, PAYMENT_METHODS } from '../lib/constants';
import { useToast } from '../context/ToastContext';
import Modal from './Modal';

export default function SettlementModal({
  open,
  onClose,
  onSaved,
  group,
  prefill = null,
}) {
  const toast = useToast();
  const members = group?.members || [];

  const [fromUserId, setFromUserId] = useState('');
  const [toUserId, setToUserId] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [referenceNote, setReferenceNote] = useState('');
  const [markCompleted, setMarkCompleted] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !group) return;
    setError('');
    setFromUserId(String(prefill?.from_user_id || members[0]?.user_id || ''));
    setToUserId(String(prefill?.to_user_id || members[1]?.user_id || ''));
    setAmount(prefill?.amount ? String(prefill.amount) : '');
    setCurrency(prefill?.currency || group.default_currency || 'INR');
    setPaymentMethod(prefill?.payment_method || (prefill?.currency === 'INR' ? 'UPI' : 'Bank Transfer'));
    setReferenceNote(prefill?.reference_note || prefill?.reason || '');
    setMarkCompleted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, group?.id, prefill]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!fromUserId || !toUserId || fromUserId === toUserId) {
      setError('Please choose two different group members.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setError('Please enter a valid positive settlement amount.');
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createSettlement(group.id, {
        from_user_id: Number(fromUserId),
        to_user_id: Number(toUserId),
        amount: amount.trim(),
        currency,
        payment_method: paymentMethod,
        reference_note: referenceNote.trim() || null,
        mark_completed: markCompleted,
      });
      toast.success(
        markCompleted
          ? 'Payment recorded and marked completed.'
          : 'Pending settlement record created.'
      );
      onSaved?.(created);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not record settlement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Settlement Payment"
      subtitle={`Group: ${group?.name || ''}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-700 dark:bg-navy-950 dark:text-slate-300">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            SLATE records payment statuses and reconciles group balances. It does{' '}
            <strong>not</strong> initiate a real bank or card transfer.
          </span>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="slate-label">Sender (Paid By)</label>
            <select
              className="slate-input"
              value={fromUserId}
              onChange={(e) => setFromUserId(e.target.value)}
              required
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name}
                  {m.is_placeholder ? ` (${m.is_guest ? 'Guest' : 'Unregistered'})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="slate-label">Receiver (Paid To)</label>
            <select
              className="slate-input"
              value={toUserId}
              onChange={(e) => setToUserId(e.target.value)}
              required
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name}
                  {m.is_placeholder ? ` (${m.is_guest ? 'Guest' : 'Unregistered'})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="slate-label">Amount</label>
            <input
              className="slate-input tabular-nums"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              required
            />
          </div>
          <div>
            <label className="slate-label">Currency</label>
            <select
              className="slate-input"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="slate-label">Payment Method</label>
          <select
            className="slate-input"
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value)}
          >
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="slate-label">Reference / Note (optional)</label>
          <input
            className="slate-input"
            value={referenceNote}
            onChange={(e) => setReferenceNote(e.target.value)}
            placeholder="Transaction reference, bank memo, or note"
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-2.5 dark:border-slate-700">
          <input
            type="checkbox"
            checked={markCompleted}
            onChange={(e) => setMarkCompleted(e.target.checked)}
            className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
          />
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
            Mark as completed immediately (updates group balances)
          </span>
        </label>

        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Recording...' : markCompleted ? 'Record Completed Payment' : 'Save Pending Record'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
