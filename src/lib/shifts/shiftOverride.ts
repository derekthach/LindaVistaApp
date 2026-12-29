import { DateTime } from 'luxon';
import { SHIFT_TIMEZONE } from '@/lib/shifts/definitions';
import {
  getCurrentAssignedShift,
  getPuertoRicoBusinessDate,
  isAssignedShift,
  liveAllowedAssignedShifts,
  resolveLiveAssignedBusinessDate,
  type AssignedShift,
} from '@/lib/shifts/assignedShift';

export const SHIFT_OVERRIDE_TTL_MS = 4 * 60 * 60 * 1000;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export type ShiftOverrideState = {
  userKey: string;
  shift: AssignedShift;
  businessDate: string;
  activatedAt: number;
  expiresAt: number;
};

export type ShiftOverrideIdentity = {
  userId?: string;
  username: string;
};

/** Stable authenticated identity: Firestore user id when present, otherwise username. */
export function shiftOverrideUserKey(identity: ShiftOverrideIdentity): string {
  const userId = identity.userId?.trim();
  if (userId) return `uid:${userId}`;
  return `username:${identity.username.trim()}`;
}

export function readValidShiftOverride(
  raw: unknown,
  userKey: string,
  nowMs: number
): ShiftOverrideState | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (value.userKey !== userKey) return null;
  if (!isAssignedShift(value.shift)) return null;
  if (typeof value.businessDate !== 'string' || !ISO_DATE.test(value.businessDate)) return null;
  if (typeof value.activatedAt !== 'number' || !Number.isFinite(value.activatedAt)) return null;
  if (typeof value.expiresAt !== 'number' || !Number.isFinite(value.expiresAt)) return null;
  if (value.expiresAt <= nowMs) return null;
  return {
    userKey,
    shift: value.shift,
    businessDate: value.businessDate,
    activatedAt: value.activatedAt,
    expiresAt: value.expiresAt,
  };
}

export function isAutomaticLiveShiftSelection(
  assignedShift: AssignedShift,
  businessDate: string,
  now: DateTime = DateTime.now().setZone(SHIFT_TIMEZONE)
): boolean {
  return (
    assignedShift === getCurrentAssignedShift(now) &&
    businessDate === getPuertoRicoBusinessDate(now)
  );
}

/**
 * Next override after a successful live receipt.
 * Automatic/current-shift submissions clear the override.
 * Reusing the active override keeps the original expiration.
 * A different valid non-default shift replaces the override and restarts the timer.
 */
export function nextShiftOverrideAfterSubmit(input: {
  current: ShiftOverrideState | null;
  submittedShift: AssignedShift;
  submittedBusinessDate: string;
  userKey: string;
  nowMs: number;
  now?: DateTime;
}): ShiftOverrideState | null {
  const now = (input.now ?? DateTime.fromMillis(input.nowMs)).setZone(SHIFT_TIMEZONE);
  if (isAutomaticLiveShiftSelection(input.submittedShift, input.submittedBusinessDate, now)) {
    return null;
  }

  if (
    input.current &&
    input.current.userKey === input.userKey &&
    input.current.shift === input.submittedShift &&
    input.current.businessDate === input.submittedBusinessDate &&
    input.current.expiresAt > input.nowMs
  ) {
    return input.current;
  }

  return {
    userKey: input.userKey,
    shift: input.submittedShift,
    businessDate: input.submittedBusinessDate,
    activatedAt: input.nowMs,
    expiresAt: input.nowMs + SHIFT_OVERRIDE_TTL_MS,
  };
}

export type LiveReceiptDefaults = {
  assignedShift: AssignedShift;
  businessDate: string;
  formOpenedDate: string;
};

export function resolveLiveReceiptDefaults(input: {
  role: 'admin' | 'employee';
  override: ShiftOverrideState | null;
  now?: DateTime;
}): LiveReceiptDefaults {
  const now = (input.now ?? DateTime.now()).setZone(SHIFT_TIMEZONE);
  const formOpenedDate = getPuertoRicoBusinessDate(now);
  const currentShift = getCurrentAssignedShift(now);

  if (input.override && input.override.expiresAt > now.toMillis()) {
    const derivedDate = resolveLiveAssignedBusinessDate(input.override.shift, now);
    const allowed = liveAllowedAssignedShifts(input.role, now);
    if (
      allowed.includes(input.override.shift) &&
      derivedDate === input.override.businessDate
    ) {
      return {
        assignedShift: input.override.shift,
        businessDate: input.override.businessDate,
        formOpenedDate,
      };
    }
  }

  return {
    assignedShift: currentShift,
    businessDate: formOpenedDate,
    formOpenedDate,
  };
}
