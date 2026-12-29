'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useLanguage } from '@/components/LanguageToggle';
import StaffDropdown from '@/components/checkins/StaffDropdown';
import ManualStaffNameField from '@/components/checkins/ManualStaffNameField';
import ShiftSelect from '@/components/checkins/ShiftSelect';
import {
  getPuertoRicoBusinessDate,
  liveAllowedAssignedShifts,
  resolveLiveAssignedBusinessDate,
  type AssignedShift,
} from '@/lib/shifts/assignedShift';
import {
  resolveLiveReceiptDefaults,
  type ShiftOverrideState,
} from '@/lib/shifts/shiftOverride';
import { FOOD_ITEMS, BEER_ITEMS } from '@/lib/checkins/items';
import type { ItemOption } from '@/lib/checkins/items';
import type { LineItem } from '@/types';
import { getDraft, setDraft } from '@/lib/checkins/draft';
import { validateSimpleCheckin } from '@/lib/checkins/validation';
import type { TranslationKey } from '@/components/LanguageToggle';
import { QuantitySoldInput } from '@/components/checkins/QuantitySoldInput';
import FoodBeerItemRow from '@/components/checkins/FoodBeerItemRow';
import { PAYMENT_METHODS, getPaymentMethodTranslationKey } from '@/lib/checkins/paymentMethods';
import PaymentSplitsEditor from '@/components/checkins/PaymentSplitsEditor';
import {
  defaultPaymentSplitFormRow,
  FOOD_BEER_PAYMENT_SPLIT_OPTIONS,
  paymentFormRowsToRaw,
  paymentStateToFormRows,
  type PaymentSplitFormRow,
  validatePaymentSplitsForExpectedTotal,
} from '@/lib/checkins/roomPaymentSplits';

const SIMPLE_TYPES: ('food' | 'beer')[] = ['food', 'beer'];
const QUANTITY_MAX = 50;

const initialRow = (): LineItem => ({
  itemId: '',
  itemLabel: '',
  quantitySold: 1,
  amountCollected: 0,
});

function SimpleCheckinFormContent({
  type,
  isAdmin = false,
  employeeDisplayName,
  isGuestEmployee = false,
  initialShiftOverride = null,
}: {
  type: 'food' | 'beer';
  isAdmin?: boolean;
  employeeDisplayName?: string;
  /** Shared Guest login: manual staff name each time; do not restore from draft for display. */
  isGuestEmployee?: boolean;
  initialShiftOverride?: ShiftOverrideState | null;
}) {
  const router = useRouter();
  const { t, language } = useLanguage();
  const itemOptions: ItemOption[] = type === 'food' ? FOOD_ITEMS : BEER_ITEMS;

  const [date, setDate] = useState('');
  const [assignedShift, setAssignedShift] = useState<AssignedShift | ''>('');
  const [formOpenedDate, setFormOpenedDate] = useState('');
  const [staffName, setStaffName] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [paymentRows, setPaymentRows] = useState<PaymentSplitFormRow[]>([defaultPaymentSplitFormRow()]);
  const [lineRows, setLineRows] = useState<LineItem[]>([initialRow()]);
  const [submitting, setSubmitting] = useState(false);
  const [hasAttemptedReview, setHasAttemptedReview] = useState(false);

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
        FOOD_BEER_PAYMENT_SPLIT_OPTIONS
      ),
    [paymentRows, totalAmountCollected]
  );

  const validation = useMemo(() => {
    if (isAdmin) {
      return validateSimpleCheckin({
        date,
        assigned_shift: assignedShift,
        staff_name: staffName,
        checkInType: type,
        lineItems: lineItemsForValidation,
        notes: notes || undefined,
        payment_splits: splitValidation.splits ?? paymentFormRowsToRaw(paymentRows),
      });
    }
    return validateSimpleCheckin({
      date,
      assigned_shift: assignedShift,
      staff_name: staffName,
      checkInType: type,
      lineItems: lineItemsForValidation,
      notes: notes || undefined,
      payment_method: paymentMethod,
    });
  }, [
    isAdmin,
    date,
    assignedShift,
    staffName,
    type,
    lineItemsForValidation,
    notes,
    paymentMethod,
    paymentRows,
    splitValidation.splits,
  ]);

  const displayErrors = validation.errors;
  const displayLineItemErrors = validation.lineItemErrors ?? {};
  const formValid =
    validation.valid && (!formOpenedDate || formOpenedDate === getPuertoRicoBusinessDate());

  useEffect(() => {
    const defaults = resolveLiveReceiptDefaults({
      role: isAdmin ? 'admin' : 'employee',
      override: initialShiftOverride,
    });
    setDate(defaults.businessDate);
    setFormOpenedDate(defaults.formOpenedDate);
    setAssignedShift(defaults.assignedShift);
  }, [isAdmin, initialShiftOverride]);

  useEffect(() => {
    const draft = getDraft(type);
    if (draft) {
      setDate(draft.date);
      setFormOpenedDate(draft.form_opened_date ?? getPuertoRicoBusinessDate());
      if (draft.assigned_shift) setAssignedShift(draft.assigned_shift);
      setStaffName(
        isGuestEmployee
          ? ''
          : !isAdmin && employeeDisplayName
            ? employeeDisplayName
            : draft.staff_name
      );
      setNotes(draft.notes ?? '');
      setPaymentMethod(draft.payment_method ?? '');
      const lineTotal = (draft.lineItems ?? []).reduce(
        (sum, item) => sum + (Number(item.amountCollected) || 0),
        0
      );
      setPaymentRows(
        paymentStateToFormRows(draft.payment_splits, draft.payment_method, lineTotal)
      );
      setLineRows(
        draft.lineItems.length > 0
          ? draft.lineItems.map((item) => ({
              itemId: item.itemId,
              itemLabel: item.itemLabel,
              quantitySold: item.quantitySold,
              amountCollected: item.amountCollected,
            }))
          : [initialRow()]
      );
    }
  }, [type, isAdmin, employeeDisplayName, isGuestEmployee]);

  useEffect(() => {
    if (!isAdmin && employeeDisplayName && !isGuestEmployee) {
      setStaffName(employeeDisplayName);
    }
  }, [isAdmin, employeeDisplayName, isGuestEmployee]);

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

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setHasAttemptedReview(true);
    if (!formValid) return;
    const staff_name = staffName?.trim() ?? '';
    const lineItems: LineItem[] = lineRows
      .filter((r) => r.itemId?.trim())
      .map((r) => ({
        itemId: r.itemId,
        itemLabel: r.itemLabel,
        quantitySold: Math.min(QUANTITY_MAX, Math.max(1, Math.floor(Number(r.quantitySold) || 1))),
        amountCollected: Number(r.amountCollected) ?? 0,
      }));

    setDraft({
      checkInType: type,
      date,
      assigned_shift: assignedShift as AssignedShift,
      form_opened_date: formOpenedDate,
      staff_name,
      lineItems,
      notes: notes?.trim() ? notes.trim().slice(0, 250) : undefined,
      ...(isAdmin && validation.payment_splits?.length
        ? {
            payment_splits: validation.payment_splits,
            payment_method: validation.payment_splits[0].method,
          }
        : { payment_method: paymentMethod }),
    });
    router.push(`/checkins/new/${type}/validate`);
  };

  const msg = (code: string) => {
    if (
      code === 'err_payment_total_mismatch' &&
      splitValidation.expectedTotal != null &&
      splitValidation.assignedTotal != null
    ) {
      const remaining = Math.max(
        0,
        Math.round((splitValidation.expectedTotal - splitValidation.assignedTotal) * 100) / 100
      );
      return t('err_payment_total_mismatch' as TranslationKey, {
        expected: splitValidation.expectedTotal.toFixed(2),
        assigned: splitValidation.assignedTotal.toFixed(2),
        remaining: remaining.toFixed(2),
      });
    }
    return t(code as TranslationKey);
  };

  return (
    <div className="card">
      <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }} noValidate>
        <input type="hidden" name="checkInType" value={type} />

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 16,
          }}
        >
          <label>
            <div>{t('date')}</div>
            <input
              name="date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              readOnly
              disabled
              required
              aria-readonly
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #d1d5db',
                ...(!isAdmin && { backgroundColor: '#f9fafb' }),
              }}
            />
            {hasAttemptedReview && displayErrors.date && (
              <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.date)}</div>
            )}
          </label>

          <label>
            <div>{t('shift')}</div>
            <ShiftSelect
              value={assignedShift}
              onChange={(shift) => {
                setAssignedShift(shift);
                setDate(resolveLiveAssignedBusinessDate(shift));
              }}
              disabledShifts={
                isAdmin
                  ? []
                  : ([1, 2, 3] as AssignedShift[]).filter(
                      (shift) => !liveAllowedAssignedShifts('employee').includes(shift)
                    )
              }
              t={t}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #d1d5db',
              }}
            />
            {hasAttemptedReview && displayErrors.assigned_shift && (
              <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.assigned_shift)}</div>
            )}
          </label>
          {formOpenedDate && formOpenedDate !== getPuertoRicoBusinessDate() ? (
            <div style={{ color: '#b91c1c', fontSize: 13 }}>
              {t('error_shift_date_refresh')}
              <button
                type="button"
                className="btn btn-ghost"
                style={{ marginLeft: 8 }}
                onClick={() => {
                  const defaults = resolveLiveReceiptDefaults({
                    role: isAdmin ? 'admin' : 'employee',
                    override: initialShiftOverride,
                  });
                  setDate(defaults.businessDate);
                  setFormOpenedDate(defaults.formOpenedDate);
                  setAssignedShift(defaults.assignedShift);
                }}
              >
                {t('shift_refresh_prompt')}
              </button>
            </div>
          ) : null}

          {!isAdmin && employeeDisplayName && !isGuestEmployee ? (
            <label>
              <div>{t('staff_name')}</div>
              <div
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: 8,
                  border: '1px solid #d1d5db',
                  backgroundColor: '#f9fafb',
                }}
              >
                {employeeDisplayName}
              </div>
            </label>
          ) : isGuestEmployee && !isAdmin ? (
            <ManualStaffNameField
              value={staffName}
              onChange={setStaffName}
              showGuestHint
              errorText={hasAttemptedReview && displayErrors.staff_name ? displayErrors.staff_name : null}
            />
          ) : (
            <StaffDropdown value={staffName} onChange={setStaffName} isAdmin={isAdmin} />
          )}
          {!(isGuestEmployee && !isAdmin) && hasAttemptedReview && displayErrors.staff_name && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.staff_name)}</div>
          )}
        </div>

        <section className="food-beer-items" style={{ marginTop: 8 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 600 }}>{t('items')}</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            {lineRows.map((row, index) => (
              <FoodBeerItemRow
                key={index}
                item={
                  <label>
                    <div className="food-beer-item-label">{t('item')}</div>
                    <select
                      value={row.itemId}
                      onChange={(e) => handleItemSelect(index, e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid #d1d5db',
                      }}
                    >
                      <option value="">{t('item_select_placeholder')}</option>
                      {itemOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {getItemLabel(opt)}
                        </option>
                      ))}
                    </select>
                    {hasAttemptedReview && displayLineItemErrors[index]?.itemId && (
                      <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
                        {msg(displayLineItemErrors[index].itemId!)}
                      </div>
                    )}
                  </label>
                }
                quantity={
                  <label>
                    <div className="food-beer-item-label">{t('quantity_sold')}</div>
                    <QuantitySoldInput
                      value={row.quantitySold}
                      onChange={(n) => updateRow(index, 'quantitySold', n)}
                      min={1}
                      max={QUANTITY_MAX}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid #d1d5db',
                      }}
                    />
                    {hasAttemptedReview && displayLineItemErrors[index]?.quantitySold && (
                      <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
                        {msg(displayLineItemErrors[index].quantitySold!)}
                      </div>
                    )}
                  </label>
                }
                amount={
                  <label>
                    <div className="food-beer-item-label">{t('amount_collected')}</div>
                    <input
                      type="number"
                      min={0.01}
                      max={1000}
                      step={0.01}
                      value={row.amountCollected === 0 ? '' : row.amountCollected}
                      onChange={(e) =>
                        updateRow(index, 'amountCollected', parseFloat(e.target.value) || 0)
                      }
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid #d1d5db',
                      }}
                    />
                    {hasAttemptedReview && displayLineItemErrors[index]?.amountCollected && (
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
                      aria-label={t('remove')}
                      title={t('remove')}
                      style={{
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid #e5e7eb',
                        background: '#fff',
                        cursor: lineRows.length <= 1 ? 'not-allowed' : 'pointer',
                        opacity: lineRows.length <= 1 ? 0.5 : 1,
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
              marginTop: 8,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px dashed #d1d5db',
              background: '#f9fafb',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            {t('add_another_item')}
          </button>
          <div style={{ marginTop: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <span style={{ fontWeight: 600 }}>{t('total')}</span>
            <span>{new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2 }).format(totalAmountCollected)}</span>
          </div>
          {hasAttemptedReview && displayErrors.lineItems && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.lineItems)}</div>
          )}
          {hasAttemptedReview && displayErrors.itemsTotal && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.itemsTotal)}</div>
          )}
        </section>

        {isAdmin ? (
          <PaymentSplitsEditor
            value={paymentRows}
            onChange={setPaymentRows}
            validation={splitValidation}
            validateOptions={FOOD_BEER_PAYMENT_SPLIT_OPTIONS}
            showError={hasAttemptedReview && !splitValidation.valid}
            expectedTotal={totalAmountCollected}
            amountInputMax={FOOD_BEER_PAYMENT_SPLIT_OPTIONS.maxRowAmount}
            inputStyle={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid #d1d5db',
              fontSize: 14,
            }}
          />
        ) : (
          <label>
            <div>{t('payment_method')}</div>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              style={{
                width: '100%',
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #d1d5db',
              }}
              required
            >
              <option value="">{t('payment_method_select_placeholder')}</option>
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {t(getPaymentMethodTranslationKey(method) as TranslationKey)}
                </option>
              ))}
            </select>
            {hasAttemptedReview && displayErrors.payment_method && (
              <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>
                {msg(displayErrors.payment_method)}
              </div>
            )}
          </label>
        )}

        <label>
          <div>
            {t('notes')} ({t('optional')})
          </div>
          <textarea
            name="notes"
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={250}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid #d1d5db',
            }}
          />
          {hasAttemptedReview && displayErrors.notes && (
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>{msg(displayErrors.notes)}</div>
          )}
        </label>

        <button
          type="submit"
          disabled={submitting}
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            border: 'none',
            background: '#166534',
            color: '#fff',
            fontWeight: 600,
            cursor: submitting ? 'not-allowed' : 'pointer',
            opacity: submitting ? 0.7 : 1,
          }}
        >
          {submitting ? '...' : t('review')}
        </button>
      </form>
    </div>
  );
}

export default function SimpleCheckinForm({
  type,
  isAdmin = false,
  employeeDisplayName,
  isGuestEmployee = false,
  initialShiftOverride = null,
}: {
  type: 'food' | 'beer';
  isAdmin?: boolean;
  employeeDisplayName?: string;
  isGuestEmployee?: boolean;
  initialShiftOverride?: ShiftOverrideState | null;
}) {
  if (!SIMPLE_TYPES.includes(type)) {
    return null;
  }
  return (
    <SimpleCheckinFormContent
      type={type}
      isAdmin={isAdmin}
      employeeDisplayName={employeeDisplayName}
      isGuestEmployee={isGuestEmployee}
      initialShiftOverride={initialShiftOverride}
    />
  );
}
