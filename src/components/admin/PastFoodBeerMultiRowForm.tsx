'use client';

import { useActionState, useCallback, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { TranslationKey } from '@/lib/i18n/translations';
import { useTranslation } from '@/lib/i18n/useTranslation';
import ShiftSelect from '@/components/checkins/ShiftSelect';
import type { AssignedShift } from '@/lib/shifts/assignedShift';
import Button from '@/components/Button';
import type { ItemOption } from '@/lib/checkins/items';
import { validateSimpleCheckin } from '@/lib/checkins/validation';
import type { LineItem } from '@/types';
import { QuantitySoldInput } from '@/components/checkins/QuantitySoldInput';
import FoodBeerItemRow from '@/components/checkins/FoodBeerItemRow';
import PaymentSplitsEditor from '@/components/checkins/PaymentSplitsEditor';
import {
  defaultPaymentSplitFormRow,
  ADMIN_PAST_ENTRY_PAYMENT_MAX,
  ADMIN_PAST_ENTRY_PAYMENT_SPLIT_OPTIONS,
  paymentFormRowsToRaw,
  type PaymentSplitFormRow,
  validatePaymentSplitsForExpectedTotal,
} from '@/lib/checkins/roomPaymentSplits';

const QUANTITY_MAX = 50;

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '8px 10px',
  borderRadius: 8,
  border: '1px solid #e5e7eb',
  fontSize: 14,
};

const initialRow = (): LineItem => ({
  itemId: '',
  itemLabel: '',
  quantitySold: 1,
  amountCollected: 0,
});

type ActionState = { error?: string; ok?: boolean; id?: string };

export default function PastFoodBeerMultiRowForm({
  staffNames,
  itemOptions,
  checkInType,
  submitAction,
  introKey,
  savedKey,
  submitLabelKey,
  reloadTabQuery,
}: {
  staffNames: string[];
  itemOptions: ItemOption[];
  checkInType: 'food' | 'beer';
  submitAction: (prev: unknown, formData: FormData) => Promise<ActionState>;
  introKey: TranslationKey;
  savedKey: TranslationKey;
  submitLabelKey: TranslationKey;
  reloadTabQuery: 'food' | 'beer';
}) {
  const { t, language } = useTranslation();
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(submitAction, {});

  const [date, setDate] = useState('');
  const [assignedShift, setAssignedShift] = useState<AssignedShift>(1);
  const [staffName, setStaffName] = useState('');
  const [notes, setNotes] = useState('');
  const [receiptsCaptured, setReceiptsCaptured] = useState('');
  const [paymentRows, setPaymentRows] = useState<PaymentSplitFormRow[]>([defaultPaymentSplitFormRow()]);
  const [lineRows, setLineRows] = useState<LineItem[]>([initialRow()]);
  const [submitAttempted, setSubmitAttempted] = useState(false);

  const getItemLabel = useCallback(
    (item: ItemOption) => (language === 'es' ? item.label.es : item.label.en),
    [language]
  );

  const handleItemSelect = useCallback(
    (rowIndex: number, selectedItemId: string) => {
      if (!selectedItemId) {
        setLineRows((prev) => {
          const next = [...prev];
          next[rowIndex] = { ...next[rowIndex], itemId: '', itemLabel: '' };
          return next;
        });
        return;
      }
      const option = itemOptions.find((o) => o.id === selectedItemId);
      if (!option) return;
      const label = getItemLabel(option);
      setLineRows((prev) => {
        const next = [...prev];
        next[rowIndex] = {
          itemId: selectedItemId,
          itemLabel: label,
          quantitySold: next[rowIndex].quantitySold || 1,
          amountCollected: next[rowIndex].amountCollected ?? 0,
        };
        return next;
      });
    },
    [itemOptions, getItemLabel]
  );

  const addRow = () => {
    setLineRows((prev) => [...prev, initialRow()]);
  };

  const removeRow = (index: number) => {
    setLineRows((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== index);
    });
  };

  const updateRow = (index: number, field: 'quantitySold' | 'amountCollected', value: number) => {
    setLineRows((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  const lineItemsForValidation: LineItem[] = useMemo(
    () =>
      lineRows.map((r) => ({
        itemId: r.itemId ?? '',
        itemLabel: r.itemLabel ?? '',
        quantitySold: Number(r.quantitySold) || 0,
        amountCollected: Number(r.amountCollected) ?? 0,
      })),
    [lineRows]
  );

  const totalAmountCollected = useMemo(
    () => lineRows.reduce((sum, r) => sum + (Number(r.amountCollected) || 0), 0),
    [lineRows]
  );

  const splitValidation = useMemo(
    () =>
      validatePaymentSplitsForExpectedTotal(
        paymentFormRowsToRaw(paymentRows),
        totalAmountCollected,
        ADMIN_PAST_ENTRY_PAYMENT_SPLIT_OPTIONS
      ),
    [paymentRows, totalAmountCollected]
  );

  const paymentSplitsJson = useMemo(() => {
    if (!splitValidation.valid || !splitValidation.splits?.length) return '';
    return JSON.stringify(splitValidation.splits);
  }, [splitValidation]);

  const validation = useMemo(() => {
    const base = validateSimpleCheckin({
      date,
      assigned_shift: assignedShift,
      staff_name: staffName,
      checkInType,
      lineItems: lineItemsForValidation,
      notes: notes || undefined,
      payment_method: splitValidation.splits?.[0]?.method,
      lineItemAmountLimits: {
        maxAmountPerRow: ADMIN_PAST_ENTRY_PAYMENT_MAX,
        maxTotal: ADMIN_PAST_ENTRY_PAYMENT_MAX,
      },
    });
    const errors = { ...base.errors };
    if (!splitValidation.valid) {
      errors.payment_splits = splitValidation.error ?? 'err_payment_invalid_data';
      delete errors.payment_method;
    } else {
      delete errors.payment_method;
    }
    const valid =
      Object.keys(errors).length === 0 &&
      Object.keys(base.lineItemErrors ?? {}).length === 0 &&
      splitValidation.valid;
    return { ...base, errors, valid };
  }, [date, assignedShift, staffName, checkInType, lineItemsForValidation, notes, splitValidation]);

  const displayErrors = validation.errors;
  const displayLineItemErrors = validation.lineItemErrors ?? {};

  const formOk = validation.valid;

  const msg = (code: string) => {
    if (
      code === 'err_payment_total_mismatch' &&
      splitValidation.expectedTotal != null &&
      splitValidation.assignedTotal != null
    ) {
      return t('err_payment_total_mismatch', {
        expected: splitValidation.expectedTotal.toFixed(2),
        assigned: splitValidation.assignedTotal.toFixed(2),
      });
    }
    if (code === 'amountMax') return t('past_entry_amount_max');
    if (code === 'totalMax') return t('past_entry_total_max');
    if (code === 'err_payment_row_max') return t('err_payment_row_max', { max: ADMIN_PAST_ENTRY_PAYMENT_MAX });
    if (code === 'err_payment_total_max') return t('err_payment_total_max', { max: ADMIN_PAST_ENTRY_PAYMENT_MAX });
    return t(code as TranslationKey);
  };

  const cardStyle: React.CSSProperties = {
    width: '100%',
    padding: 24,
    display: 'grid',
    gap: 16,
  };

  const fieldGridStyle: React.CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: 14,
    alignItems: 'start',
  };

  if (state?.ok) {
    return (
      <div className="card" style={cardStyle}>
        <p style={{ margin: '0 0 12px', color: '#166534', fontWeight: 600 }}>{t(savedKey)}</p>
        <Button variant="primary" onClick={() => router.push('/checkins')}>
          {t('past_room_view_checkins')}
        </Button>
        <div style={{ marginTop: 12 }}>
          <Button
            variant="ghost"
            onClick={() => {
              window.location.assign(`/admin/add-past-entry?tab=${reloadTabQuery}`);
            }}
          >
            {t('past_room_add_another')}
          </Button>
        </div>
      </div>
    );
  }

  const linePayload: LineItem[] = lineRows
    .filter((r) => r.itemId?.trim())
    .map((r) => ({
      itemId: r.itemId,
      itemLabel: r.itemLabel,
      quantitySold: Math.min(QUANTITY_MAX, Math.max(1, Math.floor(Number(r.quantitySold) || 1))),
      amountCollected: Number(r.amountCollected) ?? 0,
    }));

  return (
    <div className="card" style={cardStyle}>
      <p style={{ margin: 0, fontSize: 14, color: '#374151', lineHeight: 1.5, textAlign: 'center' }}>
        {t(introKey)}
      </p>

      {(state?.error || (submitAttempted && !formOk)) && (
        <div style={{ padding: 12, backgroundColor: '#fef2f2', color: '#991b1b', borderRadius: 8, fontSize: 14 }}>
          {state?.error ??
            (submitAttempted && !formOk ? t('form_errors_below' as TranslationKey) : '')}
        </div>
      )}

      <form
        action={formAction}
        onSubmit={() => setSubmitAttempted(true)}
        style={{ display: 'grid', gap: 14 }}
      >
        <input type="hidden" name="lineItems" value={JSON.stringify(linePayload)} />
        <input type="hidden" name="payment_splits" value={paymentSplitsJson} />

        <div style={fieldGridStyle}>
          <label style={{ margin: 0, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>{t('date')}</div>
            <input
              type="date"
              name="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              style={inputStyle}
              required
            />
            {submitAttempted && displayErrors.date && (
              <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.date)}</div>
            )}
          </label>
          <label style={{ margin: 0, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>{t('shift')}</div>
            <ShiftSelect
              name="assigned_shift"
              value={assignedShift}
              onChange={setAssignedShift}
              t={t}
              style={inputStyle}
            />
            {submitAttempted && displayErrors.assigned_shift && (
              <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.assigned_shift)}</div>
            )}
          </label>
        </div>

        <label style={{ margin: 0, minWidth: 0 }}>
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>
            {t('past_room_field_staff_attribution')}
          </div>
          <select
            name="staff_name"
            value={staffName}
            onChange={(e) => setStaffName(e.target.value)}
            style={inputStyle}
            required
          >
            <option value="">{t('staff_select_placeholder')}</option>
            {staffNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
          {submitAttempted && displayErrors.staff_name && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
              {msg(displayErrors.staff_name)}
            </div>
          )}
        </label>

        <label style={{ margin: 0, minWidth: 0, maxWidth: 280 }}>
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>
            {t('receipts_captured_label')}
          </div>
          <input
            name="receipts_captured"
            value={receiptsCaptured}
            onChange={(e) => setReceiptsCaptured(e.target.value.replace(/[^\d]/g, '').slice(0, 3))}
            style={inputStyle}
            inputMode="numeric"
            min={1}
            max={100}
            placeholder="1"
          />
          <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4, lineHeight: 1.35 }}>
            {t('receipts_captured_hint')}
          </div>
        </label>

        <div className="food-beer-items food-beer-items--compact">
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 8, fontWeight: 600 }}>{t('items')}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            {lineRows.map((row, index) => (
              <FoodBeerItemRow
                key={index}
                item={
                  <label>
                    <div
                      className="food-beer-item-label"
                      style={{ fontSize: 12, color: '#6b7280' }}
                    >
                      {t('item')}
                    </div>
                    <select
                      value={row.itemId}
                      onChange={(e) => handleItemSelect(index, e.target.value)}
                      style={inputStyle}
                    >
                      <option value="">{t('item_select_placeholder')}</option>
                      {itemOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {getItemLabel(opt)}
                        </option>
                      ))}
                    </select>
                    {submitAttempted && displayLineItemErrors[index]?.itemId && (
                      <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
                        {msg(displayLineItemErrors[index].itemId!)}
                      </div>
                    )}
                  </label>
                }
                quantity={
                  <label>
                    <div
                      className="food-beer-item-label"
                      style={{ fontSize: 12, color: '#6b7280' }}
                    >
                      {t('quantity_sold')}
                    </div>
                    <QuantitySoldInput
                      value={row.quantitySold}
                      onChange={(n) => updateRow(index, 'quantitySold', n)}
                      min={1}
                      max={QUANTITY_MAX}
                      style={inputStyle}
                    />
                    {submitAttempted && displayLineItemErrors[index]?.quantitySold && (
                      <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
                        {msg(displayLineItemErrors[index].quantitySold!)}
                      </div>
                    )}
                  </label>
                }
                amount={
                  <label>
                    <div
                      className="food-beer-item-label"
                      style={{ fontSize: 12, color: '#6b7280' }}
                    >
                      {t('amount_collected')}
                    </div>
                    <input
                      type="number"
                      min={0.01}
                      step={0.01}
                      max={ADMIN_PAST_ENTRY_PAYMENT_MAX}
                      value={row.amountCollected === 0 ? '' : row.amountCollected}
                      onChange={(e) =>
                        updateRow(index, 'amountCollected', parseFloat(e.target.value) || 0)
                      }
                      style={inputStyle}
                    />
                    {submitAttempted && displayLineItemErrors[index]?.amountCollected && (
                      <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
                        {msg(displayLineItemErrors[index].amountCollected!)}
                      </div>
                    )}
                  </label>
                }
                remove={
                  <>
                    <div className="food-beer-item-remove-spacer" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => removeRow(index)}
                      disabled={lineRows.length <= 1}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #e5e7eb',
                        fontSize: 13,
                        background: lineRows.length <= 1 ? '#f3f4f6' : '#fff',
                      }}
                    >
                      {t('remove')}
                    </button>
                  </>
                }
              />
            ))}
          </div>
          <button
            type="button"
            onClick={addRow}
            style={{
              marginTop: 10,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid #166534',
              background: '#fff',
              color: '#166534',
              fontSize: 13,
            }}
          >
            {t('add_another_item')}
          </button>
          <div style={{ marginTop: 10, fontWeight: 600 }}>
            {t('total')}:{' '}
            {new Intl.NumberFormat('en-US', {
              style: 'currency',
              currency: 'USD',
              minimumFractionDigits: 2,
            }).format(totalAmountCollected)}
          </div>
          {submitAttempted && displayErrors.lineItems && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.lineItems)}</div>
          )}
          {submitAttempted && displayErrors.itemsTotal && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.itemsTotal)}</div>
          )}
        </div>

        <PaymentSplitsEditor
          value={paymentRows}
          onChange={setPaymentRows}
          validation={splitValidation}
          validateOptions={ADMIN_PAST_ENTRY_PAYMENT_SPLIT_OPTIONS}
          showError={submitAttempted && !splitValidation.valid}
          inputStyle={inputStyle}
          totalLabelKey="label_total_collected"
          amountInputMax={ADMIN_PAST_ENTRY_PAYMENT_MAX}
          expectedTotal={totalAmountCollected}
        />

        <label style={{ margin: 0 }}>
          <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 4 }}>{t('notes')}</div>
          <textarea
            name="notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            style={{ ...inputStyle, resize: 'vertical', minHeight: 56 }}
            maxLength={250}
          />
          {submitAttempted && displayErrors.notes && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.notes)}</div>
          )}
        </label>

        <Button type="submit" variant="primary" disabled={isPending || !formOk || !paymentSplitsJson}>
          {isPending ? t('saving_confirm') : t(submitLabelKey)}
        </Button>
      </form>
    </div>
  );
}
