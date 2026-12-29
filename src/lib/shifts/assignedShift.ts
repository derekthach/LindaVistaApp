import { DateTime } from 'luxon';
import type { CheckIn } from '@/types';
import {
  SHIFT_TIMEZONE,
  getShiftIdForTimeHHmm,
  type ShiftId,
} from '@/lib/shifts/definitions';

/** Stored Firestore / form values: 1 = 12am–8am, 2 = 8am–4pm, 3 = 4pm–12am. */
export type AssignedShift = 1 | 2 | 3;

export const ASSIGNED_SHIFTS: readonly AssignedShift[] = [1, 2, 3] as const;

const SHIFT_ID_BY_ASSIGNED: Record<AssignedShift, ShiftId> = {
  1: 'overnight',
  2: 'day',
  3: 'evening',
};

const ASSIGNED_BY_SHIFT_ID: Record<ShiftId, AssignedShift> = {
  overnight: 1,
  day: 2,
  evening: 3,
};

export function isAssignedShift(value: unknown): value is AssignedShift {
  return value === 1 || value === 2 || value === 3;
}

/** Accepts 1/2/3, "1"/"2"/"3", or overnight/day/evening. */
export function parseAssignedShift(raw: unknown): AssignedShift | null {
  if (isAssignedShift(raw)) return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '1' || trimmed === '2' || trimmed === '3') {
      return Number(trimmed) as AssignedShift;
    }
    if (trimmed === 'overnight' || trimmed === 'day' || trimmed === 'evening') {
      return ASSIGNED_BY_SHIFT_ID[trimmed];
    }
  }
  if (typeof raw === 'number' && Number.isInteger(raw) && isAssignedShift(raw)) {
    return raw;
  }
  return null;
}

export function assignedShiftToShiftId(shift: AssignedShift): ShiftId {
  return SHIFT_ID_BY_ASSIGNED[shift];
}

export function shiftIdToAssignedShift(shift: ShiftId): AssignedShift {
  return ASSIGNED_BY_SHIFT_ID[shift];
}

export function getAssignedShiftForTimeHHmm(timeHHmm: string): AssignedShift {
  return shiftIdToAssignedShift(getShiftIdForTimeHHmm(timeHHmm));
}

export function getCurrentAssignedShift(
  now: DateTime = DateTime.now().setZone(SHIFT_TIMEZONE)
): AssignedShift {
  const z = now.setZone(SHIFT_TIMEZONE);
  return getAssignedShiftForTimeHHmm(z.toFormat('HH:mm'));
}

export function getPuertoRicoBusinessDate(
  now: DateTime = DateTime.now().setZone(SHIFT_TIMEZONE)
): string {
  return now.setZone(SHIFT_TIMEZONE).toISODate() ?? '';
}

export function getPreviousPuertoRicoCalendarDate(
  now: DateTime = DateTime.now().setZone(SHIFT_TIMEZONE)
): string {
  return now.setZone(SHIFT_TIMEZONE).minus({ days: 1 }).toISODate() ?? '';
}

/**
 * Live receipts entered during Shift 1 may belong to the previous evening shift.
 * All other live selections stay on the current Puerto Rico calendar date.
 */
export function resolveLiveAssignedBusinessDate(
  assignedShift: AssignedShift,
  now: DateTime = DateTime.now().setZone(SHIFT_TIMEZONE)
): string {
  const z = now.setZone(SHIFT_TIMEZONE);
  if (assignedShift === 3 && getCurrentAssignedShift(z) === 1) {
    return getPreviousPuertoRicoCalendarDate(z);
  }
  return getPuertoRicoBusinessDate(z);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveStoredBusinessDate(data: {
  businessDate?: unknown;
  checkInAtDate?: string | null;
}): string {
  const stored = typeof data.businessDate === 'string' ? data.businessDate.trim() : '';
  if (ISO_DATE.test(stored)) return stored;
  return (data.checkInAtDate ?? '').trim();
}

export function filterCheckinsByBusinessDateRange<T extends { date: string }>(
  checkins: T[],
  startISO: string,
  endISO: string
): T[] {
  return checkins.filter((checkin) => checkin.date >= startISO && checkin.date <= endISO);
}

/** Hours after a business date during which a live receipt may still be attributed to that date. */
export const LIVE_OVERNIGHT_ATTRIBUTION_LOOKAHEAD_HOURS = 8;

/**
 * Effective operational shift:
 * 1. stored assignedShift when valid
 * 2. otherwise derive from the historical receipt timestamp (HH:mm)
 */
export function resolveEffectiveAssignedShift(checkin: {
  assigned_shift?: AssignedShift | number | null;
  time?: string | null;
}): AssignedShift {
  const stored = parseAssignedShift(checkin.assigned_shift);
  if (stored) return stored;
  return getAssignedShiftForTimeHHmm(checkin.time ?? '00:00');
}

export function resolveEffectiveShiftId(checkin: {
  assigned_shift?: AssignedShift | number | null;
  time?: string | null;
}): ShiftId {
  return assignedShiftToShiftId(resolveEffectiveAssignedShift(checkin));
}

export function assignedShiftBucketIndex(shift: AssignedShift): 0 | 1 | 2 {
  return (shift - 1) as 0 | 1 | 2;
}

/** Employee may select the current shift or an earlier shift on the same business date. */
export function employeeMayAssignShift(
  selected: AssignedShift,
  current: AssignedShift
): boolean {
  return selected <= current;
}

export function employeeAllowedAssignedShifts(current: AssignedShift): AssignedShift[] {
  return ASSIGNED_SHIFTS.filter((shift) => employeeMayAssignShift(shift, current));
}

/**
 * Live-entry shift choices. Employees may pick the current/earlier shift on the
 * current calendar date, plus previous-day Shift 3 while Shift 1 is in progress.
 * Admins keep the existing ability to select any shift on the current calendar date.
 */
export function liveAllowedAssignedShifts(
  role: 'admin' | 'employee',
  now: DateTime = DateTime.now().setZone(SHIFT_TIMEZONE)
): AssignedShift[] {
  if (role === 'admin') return [...ASSIGNED_SHIFTS];
  const current = getCurrentAssignedShift(now);
  const allowed = employeeAllowedAssignedShifts(current);
  if (current === 1 && !allowed.includes(3)) {
    allowed.push(3);
  }
  return allowed;
}

export type LiveShiftSubmissionInput = {
  role: 'admin' | 'employee';
  assignedShift: unknown;
  formOpenedDate?: string | null;
  businessDate?: string | null;
  now?: DateTime;
};

export type LiveShiftSubmissionResult =
  | {
      ok: true;
      assignedShift: AssignedShift;
      businessDate: string;
      submittedAt: Date;
    }
  | { ok: false; error: string };

/**
 * Server-side live receipt rules. Timestamp is always server now in Puerto Rico.
 * Employees cannot submit across midnight on a stale form, and cannot pick a future shift.
 * Shift 3 during Shift 1 is attributed to the previous business date.
 */
export function validateLiveShiftSubmission(
  input: LiveShiftSubmissionInput
): LiveShiftSubmissionResult {
  const now = (input.now ?? DateTime.now()).setZone(SHIFT_TIMEZONE);
  const calendarDate = now.toISODate() ?? '';
  const assignedShift = parseAssignedShift(input.assignedShift);
  if (!assignedShift) {
    return { ok: false, error: 'error_shift_invalid' };
  }

  const opened = (input.formOpenedDate ?? '').trim();
  if (opened && opened !== calendarDate) {
    return { ok: false, error: 'error_shift_date_refresh' };
  }

  if (!liveAllowedAssignedShifts(input.role, now).includes(assignedShift)) {
    return { ok: false, error: 'error_shift_future' };
  }

  const businessDate = resolveLiveAssignedBusinessDate(assignedShift, now);
  const requestedDate = (input.businessDate ?? '').trim();
  if (requestedDate && requestedDate !== businessDate) {
    return { ok: false, error: 'error_shift_invalid' };
  }

  return {
    ok: true,
    assignedShift,
    businessDate,
    submittedAt: now.toJSDate(),
  };
}

export type EmployeeShiftEditInput = {
  selected: unknown;
  receiptBusinessDate: string;
  now?: DateTime;
};

export function validateEmployeeShiftEdit(
  input: EmployeeShiftEditInput
): { ok: true; assignedShift: AssignedShift } | { ok: false; error: string } {
  const now = (input.now ?? DateTime.now()).setZone(SHIFT_TIMEZONE);
  const today = now.toISODate() ?? '';
  const assignedShift = parseAssignedShift(input.selected);
  if (!assignedShift) return { ok: false, error: 'error_shift_invalid' };

  if (input.receiptBusinessDate !== today) {
    return { ok: false, error: 'error_shift_edit_date' };
  }

  const currentShift = getCurrentAssignedShift(now);
  if (!employeeMayAssignShift(assignedShift, currentShift)) {
    return { ok: false, error: 'error_shift_future' };
  }

  return { ok: true, assignedShift };
}

export function formatAssignedShiftLabel(
  shift: AssignedShift,
  language: 'en' | 'es' = 'en'
): string {
  if (language === 'es') {
    if (shift === 1) return 'Turno 1: 12am–8am';
    if (shift === 2) return 'Turno 2: 8am–4pm';
    return 'Turno 3: 4pm–12am';
  }
  if (shift === 1) return 'Shift 1: 12am–8am';
  if (shift === 2) return 'Shift 2: 8am–4pm';
  return 'Shift 3: 4pm–12am';
}

export function checkinEffectiveShift(checkin: CheckIn): AssignedShift {
  return resolveEffectiveAssignedShift(checkin);
}
