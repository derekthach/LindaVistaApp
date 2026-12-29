import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import {
  employeeMayAssignShift,
  filterCheckinsByBusinessDateRange,
  getAssignedShiftForTimeHHmm,
  getCurrentAssignedShift,
  liveAllowedAssignedShifts,
  parseAssignedShift,
  resolveEffectiveAssignedShift,
  resolveLiveAssignedBusinessDate,
  resolveStoredBusinessDate,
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

  it('at 12:15 AM allows shift 1 of the new date and shift 3 of the previous date', () => {
    const now = at(0, 15, 30);
    expect(getCurrentAssignedShift(now)).toBe(1);
    expect(liveAllowedAssignedShifts('employee', now)).toEqual([1, 3]);

    const shift1 = validateLiveShiftSubmission({
      role: 'employee',
      assignedShift: 1,
      formOpenedDate: '2026-12-30',
      businessDate: '2026-12-30',
      now,
    });
    expect(shift1.ok).toBe(true);
    if (shift1.ok) {
      expect(shift1.businessDate).toBe('2026-12-30');
      expect(shift1.submittedAt.toISOString()).toBe(now.toJSDate().toISOString());
    }

    const shift3 = validateLiveShiftSubmission({
      role: 'employee',
      assignedShift: 3,
      formOpenedDate: '2026-12-30',
      businessDate: '2026-12-29',
      now,
    });
    expect(shift3.ok).toBe(true);
    if (shift3.ok) {
      expect(shift3.assignedShift).toBe(3);
      expect(shift3.businessDate).toBe('2026-12-29');
    }

    expect(
      validateLiveShiftSubmission({
        role: 'employee',
        assignedShift: 2,
        formOpenedDate: '2026-12-30',
        now,
      }).ok
    ).toBe(false);
  });

  it('at 8:30 AM rejects a future shift 3 and keeps earlier shifts on the same date', () => {
    const now = at(8, 30, 29);
    expect(
      validateLiveShiftSubmission({
        role: 'employee',
        assignedShift: 1,
        formOpenedDate: '2026-12-29',
        now,
      }).ok
    ).toBe(true);
    expect(
      validateLiveShiftSubmission({
        role: 'employee',
        assignedShift: 2,
        formOpenedDate: '2026-12-29',
        now,
      }).ok
    ).toBe(true);
    const future = validateLiveShiftSubmission({
      role: 'employee',
      assignedShift: 3,
      formOpenedDate: '2026-12-29',
      now,
    });
    expect(future.ok).toBe(false);
    if (!future.ok) expect(future.error).toBe('error_shift_future');
  });

  it('does not silently reassign a mismatched business date', () => {
    const result = validateLiveShiftSubmission({
      role: 'employee',
      assignedShift: 3,
      formOpenedDate: '2026-12-30',
      businessDate: '2026-12-30',
      now: at(0, 15, 30),
    });
    expect(result.ok).toBe(false);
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

describe('business date attribution', () => {
  it('maps shift 3 during shift 1 to the previous calendar date', () => {
    expect(resolveLiveAssignedBusinessDate(3, at(0, 15, 30))).toBe('2026-12-29');
    expect(resolveLiveAssignedBusinessDate(1, at(0, 15, 30))).toBe('2026-12-30');
    expect(resolveLiveAssignedBusinessDate(3, at(16, 0, 29))).toBe('2026-12-29');
  });

  it('prefers a stored business date and otherwise falls back to the timestamp date', () => {
    expect(
      resolveStoredBusinessDate({ businessDate: '2026-12-29', checkInAtDate: '2026-12-30' })
    ).toBe('2026-12-29');
    expect(resolveStoredBusinessDate({ checkInAtDate: '2026-12-30' })).toBe('2026-12-30');
  });

  it('filters reporting rows by assigned business date', () => {
    const rows = [
      { date: '2026-12-29', id: 'overnight' },
      { date: '2026-12-30', id: 'next-day' },
    ];
    expect(filterCheckinsByBusinessDateRange(rows, '2026-12-29', '2026-12-29')).toEqual([
      { date: '2026-12-29', id: 'overnight' },
    ]);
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
