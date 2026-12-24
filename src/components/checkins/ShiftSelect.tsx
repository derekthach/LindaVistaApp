'use client';

import type { TranslationKey } from '@/lib/i18n/translations';
import {
  ASSIGNED_SHIFTS,
  type AssignedShift,
} from '@/lib/shifts/assignedShift';

const SHIFT_LABEL_KEYS: Record<AssignedShift, TranslationKey> = {
  1: 'shift_1',
  2: 'shift_2',
  3: 'shift_3',
};

export default function ShiftSelect({
  value,
  onChange,
  disabledShifts = [],
  disabled = false,
  name = 'assigned_shift',
  id,
  t,
  style,
}: {
  value: AssignedShift | '';
  onChange: (shift: AssignedShift) => void;
  disabledShifts?: readonly AssignedShift[];
  disabled?: boolean;
  name?: string;
  id?: string;
  t: (key: TranslationKey) => string;
  style?: React.CSSProperties;
}) {
  return (
    <select
      id={id}
      name={name}
      value={value === '' ? '' : String(value)}
      disabled={disabled}
      onChange={(e) => {
        const next = Number(e.target.value);
        if (next === 1 || next === 2 || next === 3) onChange(next);
      }}
      style={style}
    >
      {ASSIGNED_SHIFTS.map((shift) => (
        <option key={shift} value={String(shift)} disabled={disabledShifts.includes(shift)}>
          {t(SHIFT_LABEL_KEYS[shift])}
        </option>
      ))}
    </select>
  );
}

export function shiftLabelKey(shift: AssignedShift): TranslationKey {
  return SHIFT_LABEL_KEYS[shift];
}
