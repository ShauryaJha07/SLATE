import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, ScanLine, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api';
import { CURRENCIES, EXPENSE_CATEGORIES, SPLIT_METHODS } from '../lib/constants';
import { formatCurrency, getCurrencyMinorUnits, getInitials } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Modal from './Modal';

export default function ExpenseModal({
  open,
  onClose,
  onSaved,
  groups = [],
  defaultGroupId = null,
  initialExpense = null,
}) {
  const { user } = useAuth();
  const toast = useToast();
  const isEdit = Boolean(initialExpense);

  const [groupId, setGroupId] = useState('');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState('INR');
  const [category, setCategory] = useState('Food');
  const [paidById, setPaidById] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const [recurrence, setRecurrence] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [splitMethod, setSplitMethod] = useState('equal');
  const [convertToGroup, setConvertToGroup] = useState(true);

  // Per-member split state: { [userId]: { included: bool, value: string, label: string } }
  const [allocMap, setAllocMap] = useState({});
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // AI Receipt Scanner & Magic Add state
  const receiptInputRef = useRef(null);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [itemAssignees, setItemAssignees] = useState({});
  const [magicText, setMagicText] = useState('');
  const [parsingMagic, setParsingMagic] = useState(false);

  const resetScanner = () => {
    setScanning(false);
    setScanResult(null);
    setItemAssignees({});
    setMagicText('');
    setParsingMagic(false);
    if (receiptInputRef.current) receiptInputRef.current.value = '';
  };

  const handleMagicParse = async () => {
    const trimmed = magicText.trim();
    if (!trimmed || !groupId) return;
    setError('');
    setParsingMagic(true);
    try {
      const res = await api.parseExpense(groupId, trimmed);
      if (res.title) setTitle(res.title);
      if (res.amount) setAmount(String(res.amount));
      if (res.currency) setCurrency(res.currency);
      if (res.category && EXPENSE_CATEGORIES.includes(res.category)) setCategory(res.category);
      if (res.date) setExpenseDate(res.date);
      if (res.paid_by_id) setPaidById(String(res.paid_by_id));
      if (res.notes) setNotes(res.notes);
      if (Array.isArray(res.participant_ids) && res.participant_ids.length > 0) {
        const includedSet = new Set(res.participant_ids.map(Number));
        const nextMap = {};
        members.forEach((m) => {
          nextMap[m.user_id] = {
            included: includedSet.has(m.user_id),
            value: '',
            label: '',
          };
        });
        setSplitMethod('equal');
        setAllocMap(nextMap);
      }
      toast.success('Expense auto-filled from your description!');
      setMagicText('');
    } catch (err) {
      setError(err.message || 'Could not parse that expense.');
    } finally {
      setParsingMagic(false);
    }
  };

  const handleReceiptSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setScanning(true);
    try {
      const res = await api.scanReceipt(file);
      if (res.merchant) setTitle(res.merchant);
      if (res.total) setAmount(String(res.total));
      if (res.currency) setCurrency(res.currency);
      if (res.category && EXPENSE_CATEGORIES.includes(res.category)) setCategory(res.category);
      if (res.date) setExpenseDate(res.date);
      if (res.notes) setNotes(res.notes);
      setScanResult(res);

      const defaultIds = members.map((m) => m.user_id);
      const nextAssign = {};
      (res.items || []).forEach((it) => {
        nextAssign[it.id] = defaultIds;
      });
      setItemAssignees(nextAssign);
      toast.success(
        res.items?.length
          ? `Scanned ${res.items.length} item(s) from receipt.`
          : 'Receipt details filled in!'
      );
    } catch (err) {
      setError(err.message || 'Could not scan receipt image.');
    } finally {
      setScanning(false);
      if (receiptInputRef.current) receiptInputRef.current.value = '';
    }
  };

  const toggleItemAssignee = (itemId, userId) => {
    setItemAssignees((prev) => {
      const cur = prev[itemId] || [];
      if (cur.includes(userId)) {
        return { ...prev, [itemId]: cur.length > 1 ? cur.filter((id) => id !== userId) : cur };
      }
      return { ...prev, [itemId]: [...cur, userId] };
    });
  };

  const applyItemizedSplit = () => {
    if (!scanResult?.items?.length || !members.length) return;
    const mu = getCurrencyMinorUnits(currency);
    const scale = 10 ** mu;

    const totalNum = Number(amount || scanResult.total || 0);
    const targetMinor = Math.round(totalNum * scale);
    if (!Number.isFinite(targetMinor) || targetMinor <= 0) {
      setError('Enter a valid total amount before applying itemized split.');
      return;
    }

    // Sum raw item shares per member in floating minor units, then scale to targetMinor
    // so tax/GST/service charge/discounts distribute proportionally with zero rounding drift.
    const rawByUser = {};
    members.forEach((m) => {
      rawByUser[m.user_id] = 0;
    });
    scanResult.items.forEach((it) => {
      const assigned = itemAssignees[it.id] || [];
      if (!assigned.length) return;
      const itemMinor = Number(it.amount || 0) * scale;
      const each = itemMinor / assigned.length;
      assigned.forEach((uid) => {
        if (rawByUser[uid] !== undefined) rawByUser[uid] += each;
      });
    });

    const rawSum = Object.values(rawByUser).reduce((a, b) => a + b, 0);
    if (rawSum <= 0) {
      setError('Assign at least one item to a member.');
      return;
    }

    const scaled = members.map((m) => ({
      user_id: m.user_id,
      raw: (rawByUser[m.user_id] / rawSum) * targetMinor,
    }));
    const floored = scaled.map((s) => ({ ...s, minor: Math.floor(s.raw) }));
    let remainder = targetMinor - floored.reduce((a, b) => a + b.minor, 0);
    const order = floored
      .map((s, idx) => ({ idx, frac: s.raw - s.minor }))
      .sort((a, b) => b.frac - a.frac);
    for (let i = 0; i < remainder; i += 1) {
      floored[order[i % order.length].idx].minor += 1;
    }

    const nextMap = {};
    floored.forEach((row) => {
      nextMap[row.user_id] = {
        included: row.minor > 0,
        value: (row.minor / scale).toFixed(mu),
        label: '',
      };
    });
    setSplitMethod('exact');
    setAllocMap(nextMap);
    toast.success('Applied exact itemized split (tax/tip distributed proportionally).');
  };

  const selectedGroup = useMemo(
    () => groups.find((g) => String(g.id) === String(groupId)) || null,
    [groups, groupId]
  );

  const members = useMemo(() => selectedGroup?.members || [], [selectedGroup]);

  useEffect(() => {
    if (!open) return;
    setError('');
    setPreview(null);
    setPreviewError('');
    resetScanner();

    if (initialExpense) {
      setGroupId(String(initialExpense.group_id));
      setTitle(initialExpense.title || '');
      setAmount(initialExpense.amount || '');
      setCurrency(initialExpense.currency || 'INR');
      setCategory(initialExpense.category || 'Other');
      setPaidById(String(initialExpense.paid_by_id));
      setExpenseDate(
        initialExpense.expense_date
          ? new Date(initialExpense.expense_date).toISOString().slice(0, 10)
          : new Date().toISOString().slice(0, 10)
      );
      setDescription(initialExpense.description || '');
      setNotes(initialExpense.notes || '');
      setRecurrence(initialExpense.recurrence_frequency || '');
      setSplitMethod(initialExpense.split_method || 'equal');
      setConvertToGroup(true);

      const grp = groups.find((g) => g.id === initialExpense.group_id);
      const nextMap = {};
      (grp?.members || []).forEach((m) => {
        const existing = initialExpense.allocations?.find((a) => a.user_id === m.user_id);
        nextMap[m.user_id] = {
          included: Boolean(existing),
          value:
            existing && initialExpense.split_method !== 'equal'
              ? String(existing.input_value ?? existing.share_amount ?? '')
              : '',
          label: existing?.label || '',
        };
      });
      setAllocMap(nextMap);
    } else {
      const targetGid = defaultGroupId || groups[0]?.id || '';
      const grp = groups.find((g) => String(g.id) === String(targetGid));
      setGroupId(targetGid ? String(targetGid) : '');
      setTitle('');
      setAmount('');
      setCurrency(grp?.default_currency || user?.preferred_currency || 'INR');
      setCategory('Food');
      setPaidById(
        grp?.members?.some((m) => m.user_id === user?.id)
          ? String(user.id)
          : String(grp?.members?.[0]?.user_id || user?.id || '')
      );
      setExpenseDate(new Date().toISOString().slice(0, 10));
      setRecurrence('');
      setDescription('');
      setNotes('');
      setSplitMethod('equal');
      setConvertToGroup(true);

      const nextMap = {};
      (grp?.members || []).forEach((m) => {
        nextMap[m.user_id] = { included: true, value: '', label: '' };
      });
      setAllocMap(nextMap);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialExpense?.id, defaultGroupId, user?.id]);

  // If groups load asynchronously after modal opens in create mode, initialize the first group
  useEffect(() => {
    if (!open || isEdit || groupId || groups.length === 0) return;
    handleGroupChange(String(defaultGroupId || groups[0].id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isEdit, groupId, groups, defaultGroupId]);

  // Reset allocations when user changes the selected group during creation
  const handleGroupChange = (newGid) => {
    setGroupId(newGid);
    const grp = groups.find((g) => String(g.id) === String(newGid));
    if (grp) {
      setCurrency(grp.default_currency);
      setPaidById(
        grp.members.some((m) => m.user_id === user?.id)
          ? String(user.id)
          : String(grp.members[0]?.user_id || '')
      );
      const nextMap = {};
      grp.members.forEach((m) => {
        nextMap[m.user_id] = { included: true, value: '', label: '' };
      });
      setAllocMap(nextMap);
    }
  };

  // Helper: fill current split method evenly across included participants
  const fillEvenly = (method = splitMethod) => {
    const includedIds = members.filter((m) => allocMap[m.user_id]?.included).map((m) => m.user_id);
    const count = includedIds.length || 1;
    const totalNum = Number(amount);
    const minorUnits = getCurrencyMinorUnits(currency);

    setAllocMap((prev) => {
      const next = { ...prev };
      includedIds.forEach((uid, idx) => {
        const cur = next[uid] || { included: true, value: '', label: '' };
        if (method === 'percentage') {
          const base = Math.floor(10000 / count) / 100;
          const rem = (100 - base * count).toFixed(2);
          next[uid] = { ...cur, value: idx === 0 ? (base + Number(rem)).toFixed(2) : base.toFixed(2) };
        } else if (method === 'shares') {
          next[uid] = { ...cur, value: '1' };
        } else if (method === 'exact' || method === 'custom') {
          if (Number.isFinite(totalNum) && totalNum > 0) {
            const factor = Math.pow(10, minorUnits);
            const totalMinor = Math.round(totalNum * factor);
            const q = Math.floor(totalMinor / count);
            const r = totalMinor - q * count;
            const shareMinor = q + (idx < r ? 1 : 0);
            next[uid] = { ...cur, value: (shareMinor / factor).toFixed(minorUnits) };
          }
        }
      });
      return next;
    });
  };

  const clearSplitValues = () => {
    setAllocMap((prev) => {
      const next = { ...prev };
      members.forEach((m) => {
        const cur = next[m.user_id] || { included: true, value: '', label: '' };
        next[m.user_id] = { ...cur, value: '' };
      });
      return next;
    });
  };

  // Switch split method cleanly without carrying stale numbers from another mode
  const handleMethodChange = (method) => {
    const prevMethod = splitMethod;
    setSplitMethod(method);
    if (method === prevMethod) return;
    if (method === 'shares') {
      fillEvenly('shares');
    } else if (method === 'percentage' || method === 'exact' || method === 'custom') {
      // Clear stale values from another mode so users clearly enter their own percentages/amounts
      clearSplitValues();
    }
  };

  const buildAllocationsPayload = () => {
    return members
      .filter((m) => allocMap[m.user_id]?.included)
      .map((m) => {
        const entry = allocMap[m.user_id] || {};
        return {
          user_id: m.user_id,
          value: splitMethod === 'equal' ? null : entry.value || '0',
          label: entry.label?.trim() || null,
        };
      });
  };

  // Live deterministic split preview via backend engine
  useEffect(() => {
    if (!open || !amount || Number(amount) <= 0 || members.length === 0) {
      setPreview(null);
      setPreviewError('');
      return;
    }
    const allocs = buildAllocationsPayload();
    if (allocs.length === 0) {
      setPreview(null);
      setPreviewError('Select at least one participant.');
      return;
    }

    const timer = setTimeout(() => {
      api
        .previewSplit({
          amount: String(amount).trim(),
          currency,
          split_method: splitMethod,
          allocations: allocs,
        })
        .then((res) => {
          setPreview(res);
          setPreviewError('');
        })
        .catch((err) => {
          setPreview(null);
          setPreviewError(err.message || 'Split values do not balance yet.');
        });
    }, 260);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, amount, currency, splitMethod, allocMap, members]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!groupId) {
      setError('Please select a group.');
      return;
    }
    if (!title.trim()) {
      setError('Expense title is required.');
      return;
    }
    if (!amount || Number(amount) <= 0) {
      setError('Enter a valid positive amount.');
      return;
    }
    const allocations = buildAllocationsPayload();
    if (allocations.length === 0) {
      setError('Include at least one participant.');
      return;
    }

    const payload = {
      group_id: Number(groupId),
      title: title.trim(),
      description: description.trim() || null,
      notes: notes.trim() || null,
      category,
      amount: amount.trim(),
      currency,
      paid_by_id: Number(paidById),
      split_method: splitMethod,
      allocations,
      expense_date: expenseDate ? `${expenseDate}T12:00:00Z` : null,
      recurrence_frequency: recurrence || null,
      convert_to_group_currency: convertToGroup,
    };

    setSubmitting(true);
    try {
      const saved = isEdit
        ? await api.updateExpense(initialExpense.id, payload)
        : await api.createExpense(payload);

      if (saved.warning) {
        toast.info(saved.warning, 'Saved with original currency');
      } else {
        toast.success(isEdit ? `Updated "${saved.title}".` : `Added "${saved.title}".`);
      }
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save expense.');
    } finally {
      setSubmitting(false);
    }
  };

  const previewMap = useMemo(() => {
    const map = {};
    (preview?.allocations || []).forEach((a) => {
      map[a.user_id] = a;
    });
    return map;
  }, [preview]);

  const splitSummaryText = useMemo(() => {
    const included = members.filter((m) => allocMap[m.user_id]?.included);
    const vals = included.map((m) => Number(allocMap[m.user_id]?.value || 0)).map((v) => (Number.isFinite(v) ? v : 0));
    const sum = vals.reduce((acc, v) => acc + v, 0);
    if (splitMethod === 'percentage') {
      const rem = 100 - sum;
      return `Entered: ${sum.toFixed(2)}% · Remaining: ${rem.toFixed(2)}% (must equal 100%)`;
    }
    if (splitMethod === 'shares') {
      return `Total shares: ${sum % 1 === 0 ? sum : sum.toFixed(2)}`;
    }
    if (splitMethod === 'exact' || splitMethod === 'custom') {
      const totalNum = Number(amount || 0);
      const rem = (Number.isFinite(totalNum) ? totalNum : 0) - sum;
      return `Entered: ${formatCurrency(sum, currency)} · Remaining: ${formatCurrency(rem, currency)}`;
    }
    return 'Divided evenly across selected participants with exact minor-unit rounding.';
  }, [members, allocMap, splitMethod, amount, currency]);

  const minorUnits = getCurrencyMinorUnits(currency);
  const diffCurrency = selectedGroup && selectedGroup.default_currency !== currency;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? 'Edit Expense' : 'Add Expense'}
      subtitle="Exact minor-unit splitting across Equal, Percentage, Exact, Shares, or Custom modes."
      maxWidth="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </div>
        )}

        {/* AI Receipt Scanner (Gemini Vision + Itemized Split) */}
        {!isEdit && (
          <div className="rounded-xl border border-[#E5E5E2] bg-[#F7F7F5] p-3.5 dark:border-[#2A2A2F] dark:bg-[#111113]">
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
              onChange={handleReceiptSelected}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span className="font-medium text-[#111111] dark:text-white">
                  {scanning ? 'Reading receipt with Gemini Vision...' : 'Scan a receipt photo to auto-fill'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {scanResult && (
                  <button
                    type="button"
                    onClick={resetScanner}
                    className="rounded-md p-1 text-neutral-400 hover:bg-[#E7E7E2] hover:text-[#111111] dark:hover:bg-[#222226] dark:hover:text-white"
                    title="Clear scanned receipt"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => receiptInputRef.current?.click()}
                  disabled={scanning}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  {scanning ? (
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-neutral-400 border-t-transparent" />
                  ) : (
                    <ScanLine className="h-3.5 w-3.5" />
                  )}
                  {scanning ? 'Scanning...' : scanResult ? 'Rescan' : 'Scan Receipt'}
                </button>
              </div>
            </div>

            {/* Magic Add one-line natural-language bar */}
            <div className="mt-2.5 flex items-center gap-2 border-t border-[#E5E5E2] pt-2.5 dark:border-[#242428]">
              <input
                type="text"
                value={magicText}
                onChange={(e) => setMagicText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleMagicParse();
                  }
                }}
                placeholder='Or type: "Dinner 1800 paid by me split with Rahul"'
                className="slate-input flex-1 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleMagicParse}
                disabled={parsingMagic || !magicText.trim()}
                className="btn-primary shrink-0 px-3 py-1.5 text-xs"
              >
                {parsingMagic ? 'Filling...' : 'Magic Fill'}
              </button>
            </div>

            {scanResult?.items?.length > 0 && (
              <div className="mt-3 space-y-2 border-t border-[#E5E5E2] pt-3 dark:border-[#242428]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
                    Itemized split · tap who shared each item
                  </p>
                  <button
                    type="button"
                    onClick={applyItemizedSplit}
                    className="btn-primary px-3 py-1 text-xs"
                  >
                    Apply itemized split
                  </button>
                </div>
                <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                  {scanResult.items.map((it) => {
                    const assigned = itemAssignees[it.id] || [];
                    return (
                      <div
                        key={it.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E5E2] bg-white px-3 py-2 text-xs dark:border-[#26262A] dark:bg-[#161618]"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-medium text-[#111111] dark:text-white">
                            {it.quantity > 1 ? `${it.quantity}× ` : ''}
                            {it.name}
                          </span>
                          <span className="tabular-nums ml-2 text-neutral-500 dark:text-neutral-400">
                            {formatCurrency(it.amount, currency)}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {members.map((m) => {
                            const active = assigned.includes(m.user_id);
                            return (
                              <button
                                key={m.user_id}
                                type="button"
                                onClick={() => toggleItemAssignee(it.id, m.user_id)}
                                title={m.full_name}
                                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                  active
                                    ? 'bg-[#111111] text-white dark:bg-[#F4F4F5] dark:text-[#111111]'
                                    : 'bg-[#F0F0EC] text-neutral-500 hover:bg-[#E4E4DF] dark:bg-[#222226] dark:text-neutral-400'
                                }`}
                              >
                                {getInitials(m.full_name)}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {Number(scanResult.tax_or_tip || 0) !== 0 && (
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    Tax / tip / adjustment ({formatCurrency(scanResult.tax_or_tip, currency)}) will be distributed proportionally when applied.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="slate-label">Group</label>
            <select
              className="slate-input"
              value={groupId}
              onChange={(e) => handleGroupChange(e.target.value)}
              disabled={isEdit}
              required
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.default_currency})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="slate-label">Title</label>
            <input
              className="slate-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Shinkansen tickets, Monthly rent"
              required
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="slate-label">Amount</label>
            <input
              className="slate-input tabular-nums"
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={minorUnits === 0 ? '5000' : minorUnits === 3 ? '12.500' : '125.50'}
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
          <div>
            <label className="slate-label">Category</label>
            <select
              className="slate-input"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {diffCurrency && (
          <label className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200">
            <input
              type="checkbox"
              checked={convertToGroup}
              onChange={(e) => setConvertToGroup(e.target.checked)}
              className="mt-0.5 rounded border-sky-300 text-emerald-600 focus:ring-emerald-500"
            />
            <span>
              Snapshot verified live exchange rate from <strong>{currency}</strong> to group currency{' '}
              <strong>{selectedGroup.default_currency}</strong>. Original {currency} amount is always preserved;
              if the FX API is unavailable, no unverified rate will be invented.
            </span>
          </label>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="slate-label">Paid By</label>
            <select
              className="slate-input"
              value={paidById}
              onChange={(e) => setPaidById(e.target.value)}
              required
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} {m.user_id === user?.id ? '(You)' : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="slate-label">Date</label>
            <input
              type="date"
              className="slate-input"
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              required
            />
          </div>
          <div>
            <label className="slate-label">Repeat</label>
            <select
              className="slate-input"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value)}
            >
              <option value="">Does not repeat</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
        </div>

        {/* 5 Splitting Methods */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-navy-950/60">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Split Method
            </span>
            {preview ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Exact match ({formatCurrency(preview.amount, currency)})
              </span>
            ) : previewError ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 dark:text-rose-400">
                <AlertCircle className="h-3.5 w-3.5" />
                {previewError}
              </span>
            ) : null}
          </div>

          <div className="mb-3 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {SPLIT_METHODS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleMethodChange(m.id)}
                className={`rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                  splitMethod === m.id
                    ? 'border-[#111111] bg-[#111111] text-white dark:border-[#F4F4F5] dark:bg-[#F4F4F5] dark:text-[#111111]'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-navy-900 dark:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="tabular-nums">{splitSummaryText}</span>
            {splitMethod !== 'equal' && (
              <span className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fillEvenly(splitMethod)}
                  className="font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                >
                  Fill even
                </button>
                <button
                  type="button"
                  onClick={clearSplitValues}
                  className="font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                >
                  Clear
                </button>
              </span>
            )}
          </div>

          <div className="space-y-2">
            {members.map((m) => {
              const entry = allocMap[m.user_id] || { included: true, value: '', label: '' };
              const computed = previewMap[m.user_id];
              return (
                <div
                  key={m.user_id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-navy-900"
                >
                  <label className="flex min-w-[140px] flex-1 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={entry.included}
                      onChange={(e) =>
                        setAllocMap((prev) => ({
                          ...prev,
                          [m.user_id]: { ...entry, included: e.target.checked },
                        }))
                      }
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span className="truncate text-sm font-medium text-slate-900 dark:text-white">
                      {m.full_name}
                      {m.user_id === user?.id && (
                        <span className="ml-1 text-xs text-slate-400">(You)</span>
                      )}
                    </span>
                  </label>

                  {entry.included && splitMethod !== 'equal' && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={entry.value}
                        onChange={(e) =>
                          setAllocMap((prev) => ({
                            ...prev,
                            [m.user_id]: { ...entry, value: e.target.value },
                          }))
                        }
                        placeholder={
                          splitMethod === 'percentage'
                            ? '%'
                            : splitMethod === 'shares'
                            ? 'shares'
                            : currency
                        }
                        className="slate-input tabular-nums w-24 py-1.5 text-right text-xs"
                      />
                      <span className="w-8 text-xs font-semibold text-slate-400">
                        {splitMethod === 'percentage' ? '%' : splitMethod === 'shares' ? 'sh' : currency}
                      </span>
                    </div>
                  )}

                  {entry.included && splitMethod === 'custom' && (
                    <input
                      type="text"
                      value={entry.label}
                      onChange={(e) =>
                        setAllocMap((prev) => ({
                          ...prev,
                          [m.user_id]: { ...entry, label: e.target.value },
                        }))
                      }
                      placeholder="Label (e.g. dessert)"
                      className="slate-input w-32 py-1.5 text-xs"
                    />
                  )}

                  <div className="tabular-nums w-24 text-right text-xs font-bold text-slate-700 dark:text-slate-200">
                    {entry.included && computed
                      ? formatCurrency(computed.share_amount, currency)
                      : '—'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="slate-label">Description (optional)</label>
            <input
              className="slate-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary of the purchase"
            />
          </div>
          <div>
            <label className="slate-label">Notes (optional)</label>
            <input
              className="slate-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Receipt ref, invoice #, or context"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2.5 pt-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : isEdit ? 'Update Expense' : 'Add Expense'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
