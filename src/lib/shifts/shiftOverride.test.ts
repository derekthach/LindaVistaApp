import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import {
  nextShiftOverrideAfterSubmit,
  readValidShiftOverride,
  resolveLiveReceiptDefaults,
  SHIFT_OVERRIDE_TTL_MS,
  shiftOverrideUserKey,
  type ShiftOverrideState,
} from './shiftOverride';

const ZONE = 'America/Puerto_Rico';

function at(hour: number, minute: number, day = 29): DateTime {
  return DateTime.fromObject(
    { year: 2026, month: 12, day, hour, minute, second: 0 },
    { zone: ZONE }
  );
}

function override(partial: Partial<ShiftOverrideState> = {}): ShiftOverrideState {
  const activatedAt = partial.activatedAt ?? at(21, 0).toMillis();
  return {
    userKey: 'uid:employee-1',
    shift: 2,
    businessDate: '2026-12-29',
    activatedAt,
    expiresAt: activatedAt + SHIFT_OVERRIDE_TTL_MS,
    ...partial,
  };
}

describe('shiftOverrideUserKey', () => {
  it('prefers the stable user id over username', () => {
    expect(shiftOverrideUserKey({ userId: 'abc', username: 'employee' })).toBe('uid:abc');
    expect(shiftOverrideUserKey({ username: 'legacy' })).toBe('username:legacy');
  });
});

describe('readValidShiftOverride', () => {
  it('rejects another user, expired overrides, and malformed state', () => {
    const nowMs = at(22, 0).toMillis();
    expect(readValidShiftOverride(override(), 'uid:employee-1', nowMs)?.shift).toBe(2);
    expect(readValidShiftOverride(override(), 'uid:other', nowMs)).toBeNull();
    expect(
      readValidShiftOverride(override({ expiresAt: nowMs }), 'uid:employee-1', nowMs)
    ).toBeNull();
    expect(readValidShiftOverride({ shift: 2 }, 'uid:employee-1', nowMs)).toBeNull();
  });
});

describe('nextShiftOverrideAfterSubmit', () => {
  it('activates a four-hour override for a valid non-default shift', () => {
    const now = at(21, 10);
    const next = nextShiftOverrideAfterSubmit({
      current: null,
      submittedShift: 2,
      submittedBusinessDate: '2026-12-29',
      userKey: 'uid:employee-1',
      nowMs: now.toMillis(),
      now,
    });
    expect(next?.shift).toBe(2);
    expect(next?.expiresAt).toBe(now.toMillis() + SHIFT_OVERRIDE_TTL_MS);
  });

  it('does not extend expiration when the same override is reused', () => {
    const current = override();
    const now = at(22, 0);
    const next = nextShiftOverrideAfterSubmit({
      current,
      submittedShift: 2,
      submittedBusinessDate: '2026-12-29',
      userKey: 'uid:employee-1',
      nowMs: now.toMillis(),
      now,
    });
    expect(next).toEqual(current);
  });

  it('restarts the timer when a different valid non-default shift is submitted', () => {
    const current = override();
    const now = at(22, 5);
    const next = nextShiftOverrideAfterSubmit({
      current,
      submittedShift: 1,
      submittedBusinessDate: '2026-12-29',
      userKey: 'uid:employee-1',
      nowMs: now.toMillis(),
      now,
    });
    expect(next?.shift).toBe(1);
    expect(next?.activatedAt).toBe(now.toMillis());
    expect(next?.expiresAt).toBe(now.toMillis() + SHIFT_OVERRIDE_TTL_MS);
  });

  it('clears the override when the current automatic shift is submitted', () => {
    const now = at(21, 30);
    expect(
      nextShiftOverrideAfterSubmit({
        current: override(),
        submittedShift: 3,
        submittedBusinessDate: '2026-12-29',
        userKey: 'uid:employee-1',
        nowMs: now.toMillis(),
        now,
      })
    ).toBeNull();
  });
});

describe('resolveLiveReceiptDefaults', () => {
  it('uses the current automatic shift when no valid override exists', () => {
    const defaults = resolveLiveReceiptDefaults({
      role: 'employee',
      override: null,
      now: at(9, 0),
    });
    expect(defaults.assignedShift).toBe(2);
    expect(defaults.businessDate).toBe('2026-12-29');
  });

  it('applies an eligible override and ignores an expired or ineligible one', () => {
    const active = override();
    expect(
      resolveLiveReceiptDefaults({
        role: 'employee',
        override: active,
        now: at(21, 30),
      }).assignedShift
    ).toBe(2);

    expect(
      resolveLiveReceiptDefaults({
        role: 'employee',
        override: override({ expiresAt: at(21, 0).toMillis() }),
        now: at(21, 30),
      }).assignedShift
    ).toBe(3);

    expect(
      resolveLiveReceiptDefaults({
        role: 'employee',
        override: override({
          shift: 3,
          businessDate: '2026-12-29',
          expiresAt: at(9, 0, 30).toMillis() + SHIFT_OVERRIDE_TTL_MS,
        }),
        now: at(9, 0, 30),
      }).assignedShift
    ).toBe(2);
  });

  it('keeps previous-day shift 3 as the default during an overnight override', () => {
    const defaults = resolveLiveReceiptDefaults({
      role: 'employee',
      override: override({
        shift: 3,
        businessDate: '2026-12-29',
        activatedAt: at(0, 20, 30).toMillis(),
        expiresAt: at(0, 20, 30).toMillis() + SHIFT_OVERRIDE_TTL_MS,
      }),
      now: at(0, 40, 30),
    });
    expect(defaults.assignedShift).toBe(3);
    expect(defaults.businessDate).toBe('2026-12-29');
    expect(defaults.formOpenedDate).toBe('2026-12-30');
  });
});
