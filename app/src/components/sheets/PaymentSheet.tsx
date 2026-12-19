import React, { useMemo, useState } from 'react';
import { groupIN, parseAmount, rupee } from '../../lib/format';
import { PAY_MODES } from '../../store/catalog';
import { customers } from '../../store/selectors';
import { useStore } from '../../store/store';
import { PayMode } from '../../store/types';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { useSubmit } from '../../lib/useSubmit';
import { Button, ErrorNote } from '../ui';

export function PaymentSheet({
  initialCustomer,
  initialAmount,
  onDone,
}: {
  initialCustomer?: string;
  initialAmount?: number;
  onDone: () => void;
}) {
  const { data, addPayment } = useStore();
  const list = useMemo(() => customers(data), [data]);
  const [customer, setCustomer] = useState(initialCustomer ?? '');
  const [amount, setAmount] = useState(initialAmount ? String(Math.round(initialAmount)) : '');
  const [mode, setMode] = useState<PayMode>('upi');
  const submit = useSubmit();
  const [errors, setErrors] = useState<{ customer?: string; amount?: string }>({});

  const save = async () => {
    const next: typeof errors = {};
    if (!customer.trim()) next.customer = 'ग्राहक चुनें · Pick a customer';
    const value = parseAmount(amount);
    if (value <= 0) next.amount = 'रकम लिखें · Enter an amount';
    setErrors(next);
    if (next.customer || next.amount) return;
    if (await submit.run(() => addPayment({ customer: customer.trim(), amount: value, mode }))) onDone();
  };

  return (
    <>
      <SelectField
        label="ग्राहक · Customer"
        value={customer}
        onChange={(v) => {
          setCustomer(v);
          setErrors((e) => ({ ...e, customer: undefined }));
        }}
        options={list.map((c) => ({
          value: c.name,
          label: c.name,
          sub: c.due > 0 ? `बकाया ${rupee(c.due)}` : undefined,
        }))}
        error={errors.customer}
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
        placeholder={groupIN(10000)}
      />
      <ChoiceRow
        label="माध्यम · Mode"
        value={mode}
        onChange={setMode}
        options={PAY_MODES.map((m) => ({ id: m.id, label: `${m.hi}` }))}
      />
      <ErrorNote message={submit.error} />
      <Button hi="भुगतान सेव करें" en="Save payment" onPress={save} disabled={submit.busy} />
    </>
  );
}
