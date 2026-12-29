import { DateTime } from 'luxon';
import { getSession } from '@/server/auth/session';
import { SHIFT_TIMEZONE } from '@/lib/shifts/definitions';
import type { AssignedShift } from '@/lib/shifts/assignedShift';
import {
  nextShiftOverrideAfterSubmit,
  readValidShiftOverride,
  shiftOverrideUserKey,
  type ShiftOverrideState,
} from '@/lib/shifts/shiftOverride';
import type { SessionData } from '@/types';

export function readSessionShiftOverride(
  session: Pick<SessionData, 'userId' | 'username' | 'shiftOverride'>,
  nowMs: number = Date.now()
): ShiftOverrideState | null {
  if (!session.username) return null;
  return readValidShiftOverride(
    session.shiftOverride,
    shiftOverrideUserKey(session),
    nowMs
  );
}

/** Persist override changes on the authenticated session after a successful live receipt. */
export async function persistShiftOverrideAfterLiveSubmit(input: {
  assignedShift: AssignedShift;
  businessDate: string;
}): Promise<void> {
  const session = await getSession();
  if (!session.isLoggedIn || !session.username) return;

  const nowMs = Date.now();
  const userKey = shiftOverrideUserKey(session);
  const current = readValidShiftOverride(session.shiftOverride, userKey, nowMs);
  const next = nextShiftOverrideAfterSubmit({
    current,
    submittedShift: input.assignedShift,
    submittedBusinessDate: input.businessDate,
    userKey,
    nowMs,
    now: DateTime.fromMillis(nowMs).setZone(SHIFT_TIMEZONE),
  });

  if (next) {
    session.shiftOverride = next;
  } else {
    delete session.shiftOverride;
  }
  await session.save();
}
