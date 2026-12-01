import React, { useState } from 'react';
import { CalendarClockIcon, HistoryIcon, UserCheckIcon } from 'lucide-react';
import { formatTimestamp, todayISO } from '../../utils/dates';
import { MIN_EDIT_REASON_LENGTH } from '../../utils/accountRules';
import { Button } from '../ui/Button';
import { InputField } from '../ui/InputField';
import { TextAreaField } from '../ui/TextAreaField';
import type { ModuleMeta } from '../../types/crf';

interface ModuleFooterMetaProps {
  meta: ModuleMeta;
  /** Whether this user may correct the completed date (same people who may reopen the module). */
  canChangeDate?: boolean;
  /** Earliest allowed date (the screening date), YYYY-MM-DD. */
  minDate?: string;
  /** Saves a new completed date; resolves to true when it was saved. */
  onChangeDate?: (completedAt: string, reason: string) => Promise<boolean>;
}

/** The local calendar day of a timestamp, YYYY-MM-DD. */
function localDay(iso: string): string {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The chosen day at the same time of day as the original completion (the time is kept, only the date changes). */
function withSameTime(day: string, originalIso: string): string {
  const o = new Date(originalIso || Date.now());
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, o.getHours(), o.getMinutes(), o.getSeconds()).toISOString();
}

export function ModuleFooterMeta({ meta, canChangeDate, minDate, onChangeDate }: ModuleFooterMetaProps) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<{ day?: string; reason?: string }>({});
  const [busy, setBusy] = useState(false);

  if (!meta.completed && !meta.draftSavedAt && meta.edits.length === 0) return null;

  const start = () => {
    setDay(localDay(meta.completedAt));
    setReason('');
    setError({});
    setOpen(true);
  };

  const save = async () => {
    const next: { day?: string; reason?: string } = {};
    if (!day) next.day = 'Choose a date';
    else if (day > todayISO()) next.day = 'Cannot be in the future';
    else if (minDate && day < minDate) next.day = 'Cannot be before the screening date';
    if (reason.trim().length < MIN_EDIT_REASON_LENGTH) next.reason = `At least ${MIN_EDIT_REASON_LENGTH} characters`;
    setError(next);
    if (next.day || next.reason || !onChangeDate) return;
    setBusy(true);
    const ok = await onChangeDate(withSameTime(day, meta.completedAt), reason.trim());
    setBusy(false);
    if (ok) setOpen(false);
  };

  return (
    <footer className="mt-6 space-y-3 border-t border-line pt-4 text-sm text-ink-soft">
      {meta.completed ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="flex items-start gap-2">
              <UserCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-ok-600" aria-hidden="true" />
              <span>
                Completed by <strong className="text-ink">{meta.completedBy}</strong> ({meta.completedRole}) on{' '}
                <span className="tabular-nums">{formatTimestamp(meta.completedAt)}</span>
              </span>
            </p>
            {canChangeDate && onChangeDate && !open && (
              <Button variant="secondary" size="sm" icon={<CalendarClockIcon className="h-4 w-4" aria-hidden="true" />} onClick={start}>
                Change date
              </Button>
            )}
          </div>
          {open && (
            <div className="space-y-3 rounded-xl border border-line bg-canvas p-3 motion-safe:animate-fade-in">
              <InputField
                id="completed-date"
                label="Completed date"
                kind="date"
                value={day}
                onChange={setDay}
                required
                error={error.day}
                hint="Only the date changes; the time stays as recorded"
              />
              <TextAreaField
                id="completed-date-reason"
                label="Reason for the change"
                value={reason}
                onChange={setReason}
                required
                error={error.reason}
                placeholder="e.g. Completed on paper on this date, entered later"
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => void save()} disabled={busy}>
                  {busy ? 'Saving…' : 'Save date'}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setOpen(false)} disabled={busy}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : (
        meta.draftSavedAt && <p className="text-ink-muted">Draft saved on this device · {formatTimestamp(meta.draftSavedAt)}</p>
      )}
      {meta.edits.length > 0 && (
        <div>
          <p className="mb-1.5 flex items-center gap-2 font-medium text-ink">
            <HistoryIcon className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            Edit audit trail
          </p>
          <ul className="space-y-1.5 border-l-2 border-line pl-3">
            {meta.edits.map((e, i) => (
              <li key={`${e.at}-${i}`}>
                <span className="tabular-nums text-ink-muted">{formatTimestamp(e.at)}</span> · {e.by} ({e.role})
                <span className="block text-ink">“{e.reason}”</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </footer>
  );
}
