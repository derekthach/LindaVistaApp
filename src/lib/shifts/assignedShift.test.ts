import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import {
  employeeMayAssignShift,
  getAssignedShiftForTimeHHmm,
  getCurrentAssignedShift,
  parseAssignedShift,
  resolveEffectiveAssignedShift,
  validateEmployeeShiftEdit,
  validateLiveShiftSubmission,
} from './assignedShift';

const ZONE = 'America/Puerto_Rico';

function at(hour: number, minute: number, day = 24): DateTime {
  return DateTime.fromObject(
    { year: 2026, month: 12, day, hour, minute, second: 0 },
    { zone: ZONE }
  );
}

describe('shift boundaries', () => {
  it('assigns exact 8:00 AM to shift 2, 4:00 PM to shift 3, and midnight to shift 1', () => {
    expect(getAssignedShiftForTimeHHmm('07:59')).toBe(1);
    expect(getAssignedShiftForTimeHHmm('08:00')).toBe(2);
    expect(getAssignedShiftForTimeHHmm('15:59')).toBe(2);
    expect(getAssignedShiftForTimeHHmm('16:00')).toBe(3);
    expect(getAssignedShiftForTimeHHmm('23:59')).toBe(3);
    expect(getAssignedShiftForTimeHHmm('00:00')).toBe(1);
  });
});

describe('resolveEffectiveAssignedShift', () => {
  it('prefers a stored assigned shift over the timestamp', () => {
    expect(resolveEffectiveAssignedShift({ assigned_shift: 2, time: '16:10' })).toBe(2);
  });

  it('falls back to the historical timestamp when no shift is stored', () => {
    expect(resolveEffectiveAssignedShift({ time: '16:10' })).toBe(3);
    expect(resolveEffectiveAssignedShift({ time: '08:00' })).toBe(2);
  });
});

describe('employee shift permissions', () => {
  it('allows current and earlier shifts only', () => {
    expect(employeeMayAssignShift(1, 2)).toBe(true);
    expect(employeeMayAssignShift(2, 2)).toBe(true);
    expect(employeeMayAssignShift(3, 2)).toBe(false);
  });

  it('at 9:00 AM rejects shift 3 on live submit', () => {
    const result = validateLiveShiftSubmission({
      role: 'employee',
      assignedShift: 3,
      formOpenedDate: '2026-12-24',
      now: at(9, 0),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('error_shift_future');
  });

  it('at 12:15 AM allows only shift 1 of the new business date', () => {
    const now = at(0, 15);
    expect(getCurrentAssignedShift(now)).toBe(1);
    expect(
      validateLiveShiftSubmission({
        role: 'employee',
        assignedShift: 1,
        formOpenedDate: '2026-12-24',
        now,
      }).ok
    ).toBe(true);
    expect(
      validateLiveShiftSubmission({
        role: 'employee',
        assignedShift: 3,
        formOpenedDate: '2026-12-24',
        now,
      }).ok
    ).toBe(false);
  });

  it('rejects a form that stayed open across midnight', () => {
    const result = validateLiveShiftSubmission({
      role: 'employee',
      assignedShift: 1,
      formOpenedDate: '2026-12-23',
      now: at(0, 15),
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toBe('error_shift_date_refresh');
  });

  it('keeps the originally selected shift even if submit happens after a boundary', () => {
    const result = validateLiveShiftSubmission({
      role: 'employee',
      assignedShift: 2,
      formOpenedDate: '2026-12-24',
      now: at(16, 5),
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.assignedShift).toBe(2);
      expect(result.businessDate).toBe('2026-12-24');
    }
  });

  it('blocks employee edits that would assign a future shift', () => {
    const result = validateEmployeeShiftEdit({
      selected: 3,
      receiptBusinessDate: '2026-12-24',
      now: at(9, 0),
    });
    expect(result.ok).toBe(false);
  });
});

describe('parseAssignedShift', () => {
  it('accepts numeric and shift-id representations', () => {
    expect(parseAssignedShift(2)).toBe(2);
    expect(parseAssignedShift('3')).toBe(3);
    expect(parseAssignedShift('day')).toBe(2);
    expect(parseAssignedShift('nope')).toBeNull();
  });
});
