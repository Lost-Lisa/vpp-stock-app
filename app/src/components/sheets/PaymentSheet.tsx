import React, { useState } from 'react';
import { ProofPicker } from '../ProofPicker';
import { groupIN, parseAmount } from '../../lib/format';
import { PAY_MODES } from '../../store/catalog';
import { useStore } from '../../store/store';
import { useAuth } from '../../store/auth';
import { PayMode } from '../../store/types';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { useSubmit } from '../../lib/useSubmit';
import { Button, Chip, ErrorNote } from '../ui';
import { CustomerPicker } from '../CustomerPicker';

const nowLocal = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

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
  const { info, member } = useAuth();
  const [receivedBy, setReceivedBy] = useState(info?.uid ?? '');
  const [customer, setCustomer] = useState(initialCustomer ?? '');
  const [amount, setAmount] = useState(initialAmount ? String(Math.round(initialAmount)) : '');
  const [mode, setMode] = useState<PayMode>('upi');
  const [paidOn, setPaidOn] = useState(nowLocal);
  const [ref, setRef] = useState('');
  const [bank, setBank] = useState('');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<string | null>(null);
  const [slip, setSlip] = useState<{ amount?: number; ref?: string; payer?: string } | undefined>(undefined);
  const [more, setMore] = useState(false);
  const submit = useSubmit();
  const [errors, setErrors] = useState<{ customer?: string; amount?: string }>({});

  const save = async () => {
    const next: typeof errors = {};
    if (!customer.trim()) next.customer = 'ग्राहक चुनें · Pick a customer';
    const value = parseAmount(amount);
    if (value <= 0) next.amount = 'रकम लिखें · Enter an amount';
    if (mode !== 'cash' && !proof) next.amount = 'UPI / बैंक भुगतान का स्क्रीनशॉट डालें · Add the payment screenshot (needed for UPI / bank)';
    setErrors(next);
    if (next.customer || next.amount) return;
    if (await submit.run(() => addPayment({ customer: customer.trim(), amount: value, mode, details: { paidOn, ref, bank, note, slip: mode !== 'cash' && proof ? slip : undefined, proof: mode !== 'cash' ? proof ?? undefined : undefined, receivedBy, receivedByName: data.members.find((m) => m.id === receivedBy)?.name ?? member?.name } }))) onDone();
  };

  return (
    <>
      <CustomerPicker
        value={customer}
        onPick={(c) => {
          setCustomer(c.name);
          setErrors((e) => ({ ...e, customer: undefined }));
          if (c.due && !amount) setAmount(String(Math.round(c.due)));
        }}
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
      {mode === 'cash' ? (
        <SelectField
          label="नकद किसने लिया · Cash received by"
          value={receivedBy}
          onChange={setReceivedBy}
          options={(data.members.length ? data.members : member && info ? [{ id: info.uid, name: member.name }] : []).map((m) => ({ value: m.id, label: m.name }))}
        />
      ) : null}
      {mode !== 'cash' ? (
        <ProofPicker
          value={proof}
          onChange={(p) => {
            setProof(p);
            if (p) setMore(true);
          }}
          required
          onRead={(f) => {
            setSlip({ amount: f.amount, ref: f.ref, payer: f.payer });
            if (f.amount && !parseAmount(amount)) setAmount(String(f.amount));
            if (f.ref) setRef((r) => r.trim() || f.ref || "");
            if (f.paidOn) setPaidOn(f.paidOn);
            if (f.bank) setBank(f.bank);
          }}
        />
      ) : null}
      {!more ? <Chip label="+ तारीख, UTR, बैंक · Date, UTR, bank" onPress={() => setMore(true)} /> : null}
      {more ? (
        <>
          <TextField label="कब मिला · Paid on (date & time)" value={paidOn} onChangeText={setPaidOn} placeholder="2026-12-20 14:30" maxLength={20} />
          <TextField label="UTR / रेफ़रेंस नंबर · UTR / reference no." value={ref} onChangeText={setRef} maxLength={40} />
          <TextField label="बैंक / UPI ऐप · Bank / UPI app" value={bank} onChangeText={setBank} placeholder="SBI · PhonePe" maxLength={40} />
          <TextField label="टिप्पणी · Note" value={note} onChangeText={setNote} maxLength={200} />
        </>
      ) : null}
      <ErrorNote message={submit.error} />
      <Button hi="भुगतान सेव करें" en="Save payment" onPress={save} disabled={submit.busy} />
    </>
  );
}

