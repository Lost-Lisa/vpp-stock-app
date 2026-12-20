import React, { useState } from 'react';
import { parseAmount } from '../../lib/format';
import { EXPENSE_CATEGORIES } from '../../store/catalog';
import { useStore } from '../../store/store';
import { ExpenseCategory } from '../../store/types';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { useSubmit } from '../../lib/useSubmit';
import { Button, ErrorNote } from '../ui';

export function ExpenseSheet({ onDone }: { onDone: () => void }) {
  const { data, addExpense } = useStore();
  const [category, setCategory] = useState<ExpenseCategory>('electricity');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(data.partners[0]?.id ?? '');
  const [note, setNote] = useState('');
  const [otherName, setOtherName] = useState('');
  const submit = useSubmit();
  const [errors, setErrors] = useState<{ amount?: string; paidBy?: string }>({});

  const save = async () => {
    const next: typeof errors = {};
    const value = parseAmount(amount);
    if (value <= 0) next.amount = 'रकम लिखें · Enter an amount';
    if (!paidBy) next.paidBy = 'किसने दिए · Pick who paid';
    if (paidBy === 'other' && !otherName.trim()) next.paidBy = 'किसने दिए, नाम लिखें · Write who paid';
    setErrors(next);
    if (next.amount || next.paidBy) return;
    if (await submit.run(() => addExpense({ category, amount: value, paidBy, paidByName: otherName, note }))) onDone();
  };

  return (
    <>
      <ChoiceRow
        label="श्रेणी · Category"
        value={category}
        onChange={setCategory}
        options={EXPENSE_CATEGORIES.map((c) => ({ id: c.id, label: c.hi }))}
      />
      <TextField
        label="रकम · Amount (₹)"
        value={amount}
        onChangeText={(t) => {
          setAmount(t);
          setErrors((e) => ({ ...e, amount: undefined }));
        }}
        numeric
        error={errors.amount}
        placeholder="3200"
      />
      <SelectField
        label="पैसे दिए · Paid by"
        value={paidBy}
        onChange={setPaidBy}
        options={[
          ...data.partners.map((p) => ({
            value: p.id,
            label: `${p.nameHi} · ${p.roleHi}`,
          })),
          { value: 'other', label: 'कोई और (पार्टनर नहीं) · Someone else' },
        ]}
        error={errors.paidBy}
      />
      {paidBy === 'other' ? (
        <TextField label="किसने दिए · Who paid (on the firm's behalf)" value={otherName} onChangeText={setOtherName} placeholder="Munim ji / driver / customer" maxLength={60} />
      ) : null}
      <TextField label="टिप्पणी · Note (optional)" value={note} onChangeText={setNote} />
      <ErrorNote message={submit.error} />
      <Button hi="खर्च सेव करें" en="Save expense" onPress={save} disabled={submit.busy} />
    </>
  );
}
