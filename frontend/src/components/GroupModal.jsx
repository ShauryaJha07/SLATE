import React, { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { CURRENCIES, GROUP_CATEGORIES } from '../lib/constants';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Modal from './Modal';

export default function GroupModal({ open, onClose, onSaved, initialGroup = null }) {
  const { user } = useAuth();
  const toast = useToast();
  const isEdit = Boolean(initialGroup);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Travel');
  const [defaultCurrency, setDefaultCurrency] = useState(user?.preferred_currency || 'INR');
  const [memberEmails, setMemberEmails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    if (initialGroup) {
      setName(initialGroup.name || '');
      setDescription(initialGroup.description || '');
      setCategory(initialGroup.category || 'Other');
      setDefaultCurrency(initialGroup.default_currency || 'INR');
      setMemberEmails('');
    } else {
      setName('');
      setDescription('');
      setCategory('Travel');
      setDefaultCurrency(user?.preferred_currency || 'INR');
      setMemberEmails('');
    }
  }, [open, initialGroup, user?.preferred_currency]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Group name must be at least 2 characters.');
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        const updated = await api.updateGroup(initialGroup.id, {
          name: name.trim(),
          description: description.trim(),
          category,
          default_currency: defaultCurrency,
        });
        toast.success(`Updated group "${updated.name}".`);
        onSaved?.(updated);
      } else {
        const emails = memberEmails
          .split(/[,;\n]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        const created = await api.createGroup({
          name: name.trim(),
          description: description.trim() || null,
          category,
          default_currency: defaultCurrency,
          member_identifiers: emails,
        });
        if (created.unregistered_emails?.length) {
          toast.info(
            `Group created! Unregistered emails were skipped (${created.unregistered_emails.join(
              ', '
            )}) — generate a shareable invitation link inside the group.`,
            'Member note'
          );
        } else if (created.invited_emails?.length) {
          toast.success(
            `Group "${created.name}" created and invitation(s) sent! Members join after accepting.`
          );
        } else {
          toast.success(`Created group "${created.name}".`);
        }
        onSaved?.(created);
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Could not save group.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Group' : 'Create New Group'}
      subtitle={
        isEdit
          ? 'Update group metadata and default currency.'
          : 'Organise shared expenses across friends, roommates, trips, or teams.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        <div>
          <label className="slate-label">Group Name</label>
          <input
            className="slate-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Tokyo Trip 2027, Apartment 4B"
            required
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="slate-label">Category</label>
            <select
              className="slate-input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {GROUP_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="slate-label">Default Currency</label>
            <select
              className="slate-input"
              value={defaultCurrency}
              onChange={(e) => setDefaultCurrency(e.target.value)}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} — {c.name} ({c.symbol})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="slate-label">Description (optional)</label>
          <textarea
            className="slate-input min-h-[78px]"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Context, dates, or shared budget notes..."
          />
        </div>

        {!isEdit && (
          <div>
            <label className="slate-label">Invite Members by @username or Email (optional)</label>
            <input
              className="slate-input"
              value={memberEmails}
              onChange={(e) => setMemberEmails(e.target.value)}
              placeholder="@rahul, priya@gmail.com"
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Separate multiple @usernames or emails with commas. Users receive an invitation and join only after accepting.
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Group'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
