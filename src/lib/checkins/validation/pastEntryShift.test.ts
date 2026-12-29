import { describe, expect, it } from 'vitest';
import { validatePastRoomCheckinAdmin } from './pastRoomCheckin';
import { validateAdminPastFoodBeerMulti } from './adminPastFoodBeerMulti';
import type { ItemOption } from '@/lib/checkins/items';

const STAFF = ['Derek Thach'];
const CATALOG: ItemOption[] = [{ id: 'soda', label: { en: 'Soda', es: 'Refresco' } }];

function roomRaw(assigned_shift: unknown, check_in_date = '2026-08-14') {
  return {
    room_id: 1,
    check_in_date,
    assigned_shift,
    staff_name: 'Derek Thach',
    receipt_number: '12345',
    payment_splits: JSON.stringify([{ method: 'cash', amount: 40 }]),
  };
}

function foodRaw(assigned_shift: unknown, date = '2026-08-14') {
  return {
    date,
    assigned_shift,
    staff_name: 'Derek Thach',
    lineItems: JSON.stringify([
      { itemId: 'soda', itemLabel: 'Soda', quantitySold: 1, amountCollected: 3 },
    ]),
    payment_splits: JSON.stringify([{ method: 'cash', amount: 3 }]),
  };
}

describe('Admin Past Entry shift validation', () => {
  it('accepts Shift 1, 2, and 3 for room, food, and beer past entries', () => {
    for (const shift of [1, 2, 3, '1', '2', '3'] as const) {
      expect(validatePastRoomCheckinAdmin(roomRaw(shift), STAFF).valid).toBe(true);
      expect(validateAdminPastFoodBeerMulti(foodRaw(shift), STAFF, CATALOG).valid).toBe(true);
    }
  });

  it('rejects a missing past-entry shift', () => {
    expect(validatePastRoomCheckinAdmin(roomRaw(''), STAFF).valid).toBe(false);
    expect(validateAdminPastFoodBeerMulti(foodRaw(''), STAFF, CATALOG).valid).toBe(false);
  });

  it('allows an admin past entry on today with a later shift', () => {
    expect(validatePastRoomCheckinAdmin(roomRaw(3, '2026-12-29'), STAFF).valid).toBe(true);
    expect(validateAdminPastFoodBeerMulti(foodRaw(3, '2026-12-29'), STAFF, CATALOG).valid).toBe(true);
  });
});
