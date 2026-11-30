import React from 'react';
import { InputField } from './InputField';
import { Button } from './Button';
import { todayISO } from '../../utils/dates';

interface SignOffFieldsProps {
  /** Field id for the name input; also the validation error key. */
  nameId: string;
  nameLabel: string;
  name: string;
  /** Field id for the date; validation error key is `signDate`. */
  dateId: string;
  date: string;
  onChange: (patch: { name: string; signDate: string }) => void;
  readOnly?: boolean;
  errors: Record<string, string>;
}

/**
 * Sign-off block: the typed name stands in for the signature. The date is filled in with today's date when a name is
 * entered and can then be changed (not in the future, not before screening). "Re-sign" clears both so the signer
 * signs again; every change is recorded in the audit trail when saved.
 */
export function SignOffFields({ nameId, nameLabel, name, dateId, date, onChange, readOnly, errors }: SignOffFieldsProps) {
  const setName = (v: string) => onChange({ name: v, signDate: v.trim() ? date || todayISO() : '' });
  const setDate = (v: string) => onChange({ name, signDate: v });
  const signed = !!name.trim() || !!date;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <InputField
          id={nameId}
          label={nameLabel}
          value={name}
          onChange={setName}
          required
          readOnly={readOnly}
          error={errors[nameId]}
          hint={readOnly ? undefined : 'Your typed name is your signature'}
          autoComplete="name"
        />
        <InputField
          id={dateId}
          label="Date"
          kind="date"
          value={date}
          onChange={setDate}
          required
          readOnly={readOnly || !name.trim()}
          error={errors.signDate}
          hint={readOnly ? undefined : name.trim() ? 'Today by default; change it if signed on another day' : 'Filled in when the name is entered'}
        />
      </div>
      {!readOnly && signed && (
        <Button variant="secondary" size="sm" onClick={() => onChange({ name: '', signDate: '' })}>
          Re-sign
        </Button>
      )}
    </div>
  );
}
