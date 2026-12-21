// Raw material screen: what we owe each supplier (delivered − paid), pay them (company account or a person),
// attach the slip now or later ("proof pending"), and open saved proofs.
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { parseAmount, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { pickProof } from '../lib/photo';
import { ProofPicker } from './ProofPicker';
import { openProof } from '../lib/proof';
import { useSubmit } from '../lib/useSubmit';
import { SupplierPayment, useSupplierPayments } from '../store/supplierPay';
import { colors, type } from '../theme/tokens';
import { ChoiceRow, TextField } from './Fields';
import { Text } from './Text';
import { Button, Card, Chip, ErrorNote, SectionHeader, SkeletonCard } from './ui';

const p2 = (n: number) => String(n).padStart(2, '0');
const nowLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
const shrink = () => pickProof(false);

export function SupplierPayments({ canPay }: { canPay: boolean }) {
  const bi = useBi();
  const { pays, balances, add, attachProof } = useSupplierPayments(true);
  const submit = useSubmit();
  const [payTo, setPayTo] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  if (!balances || !pays) return <SkeletonCard lines={3} />;
  const owed = balances.reduce((s, b) => s + Math.max(0, b.balance), 0);
  const pending = pays.filter((p) => p.proofStatus === 'pending');
  return (
    <>
      <SectionHeader hi={`सप्लायर का बकाया · ${rupee(owed)}`} en={`Owed to suppliers · ${rupee(owed)}`} />
      <Card flush>
        {!balances.length ? <Text style={[type.small, styles.pad]}>{bi('अभी कोई खरीद नहीं', 'No purchases yet')}</Text> : null}
        {(showAll ? balances : balances.slice(0, 6)).map((b, i) => (
          <View key={b.supplier} style={[styles.row, i > 0 && styles.rule]}>
            <Pressable style={styles.flex} disabled={!canPay} onPress={() => setPayTo(payTo === b.supplier ? null : b.supplier)} accessibilityRole={canPay ? 'button' : undefined}>
              <Text style={type.bodySemi} numberOfLines={1}>{b.supplier}</Text>
              <Text style={type.small}>
                {[bi(`आया ${rupee(b.delivered)}`, `delivered ${rupee(b.delivered)}`), bi(`दिया ${rupee(b.paid)}`, `paid ${rupee(b.paid)}`), b.onOrder ? bi(`ऑर्डर पर ${rupee(b.onOrder)}`, `on order ${rupee(b.onOrder)}`) : '', b.pending ? bi(`${b.pending} रसीद बाकी`, `${b.pending} proof pending`) : ''].filter(Boolean).join(' · ')}
              </Text>
            </Pressable>
            <View style={styles.right}>
              <Text style={[type.num, b.balance > 0 ? { color: colors.destructive } : null]}>{b.balance < 0 ? bi(`एडवांस ${rupee(-b.balance)}`, `advance ${rupee(-b.balance)}`) : rupee(b.balance)}</Text>
              {canPay ? <Chip label={bi('भुगतान', 'Pay')} onPress={() => setPayTo(payTo === b.supplier ? null : b.supplier)} /> : null}
            </View>
            {payTo === b.supplier ? <PayForm supplier={b.supplier} suggest={Math.max(0, b.balance)} onDone={() => setPayTo(null)} add={add} /> : null}
          </View>
        ))}
        {balances.length > 6 ? <Chip label={showAll ? bi('कम दिखाएँ', 'Show less') : bi(`सब ${balances.length}`, `All ${balances.length}`)} onPress={() => setShowAll((x) => !x)} /> : null}
      </Card>
      {pays.length ? (
        <Card flush style={styles.gap}>
          <Text style={[type.small, styles.pad]}>{bi(`हाल के भुगतान${pending.length ? ` · ${pending.length} की रसीद बाकी` : ''}`, `Recent payments${pending.length ? ` · ${pending.length} proof pending` : ''}`)}</Text>
          {pays.slice(0, 12).map((p) => (
            <PayRow key={p.id} p={p} canPay={canPay} attach={() => submit.run(async () => { const img = await shrink(); if (img) await attachProof(p, img); })} />
          ))}
          <ErrorNote message={submit.error} />
        </Card>
      ) : null}
    </>
  );
}

function PayRow({ p, canPay, attach }: { p: SupplierPayment; canPay: boolean; attach: () => void }) {
  const bi = useBi();
  return (
    <View style={[styles.row, styles.rule]}>
      <View style={styles.flex}>
        <Text style={type.body} numberOfLines={1}>{`${p.supplier} · ${rupee(p.amount)}`}</Text>
        <Text style={type.small}>{[new Date(p.at).toLocaleDateString('en-IN'), p.mode.toUpperCase(), p.paidFrom === 'company' ? bi('कंपनी खाते से', 'from company') : bi(`${p.paidFrom} ने दिया`, `paid by ${p.paidFrom}`), p.bank, p.ref && `UTR ${p.ref}`].filter(Boolean).join(' · ')}</Text>
      </View>
      {p.proofId ? (
        <Chip tone="ok" label={bi('रसीद', 'Proof')} onPress={() => void openProof(p.proofId!)} />
      ) : (
        <Chip tone="pending" label={canPay ? bi('रसीद बाकी · जोड़ें', 'Proof pending · add') : bi('रसीद बाकी', 'Proof pending')} onPress={canPay ? attach : undefined} />
      )}
    </View>
  );
}

function PayForm({ supplier, suggest, onDone, add }: { supplier: string; suggest: number; onDone: () => void; add: ReturnType<typeof useSupplierPayments>['add'] }) {
  const bi = useBi();
  const submit = useSubmit();
  const [amount, setAmount] = useState(suggest ? String(Math.round(suggest)) : '');
  const [mode, setMode] = useState<SupplierPayment['mode']>('bank');
  const [from, setFrom] = useState<'company' | 'person'>('company');
  const [who, setWho] = useState('');
  const [ref, setRef] = useState('');
  const [bank, setBank] = useState('');
  const [paidOn, setPaidOn] = useState(nowLocal);
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<string | null>(null);
  return (
    <View style={styles.form}>
      <TextField label="रकम · Amount (₹)" value={amount} onChangeText={setAmount} numeric />
      <ChoiceRow label="माध्यम · Mode" value={mode} onChange={setMode} options={[{ id: 'bank', label: 'Bank' }, { id: 'upi', label: 'UPI' }, { id: 'cash', label: 'Cash' }, { id: 'cheque', label: 'Cheque' }]} />
      <ChoiceRow label="किसके पैसे · Paid from" value={from} onChange={setFrom} options={[{ id: 'company', label: bi('कंपनी खाता', 'Company account') }, { id: 'person', label: bi('किसी ने दिए', 'A person paid') }]} />
      {from === 'person' ? <TextField label="किसने दिए · Who paid" value={who} onChangeText={setWho} maxLength={60} /> : null}
      <TextField label="UTR / चेक नंबर · Ref no." value={ref} onChangeText={setRef} maxLength={40} />
      <TextField label="बैंक / UPI ऐप · Bank / app" value={bank} onChangeText={setBank} maxLength={40} />
      <TextField label="कब · When" value={paidOn} onChangeText={setPaidOn} maxLength={20} />
      <TextField label="टिप्पणी · Note" value={note} onChangeText={setNote} maxLength={200} />
      <ProofPicker
        value={proof}
        onChange={setProof}
        label={bi('रसीद / स्क्रीनशॉट (बाद में भी जोड़ सकते हैं)', 'Slip / screenshot (can be added later: shows "proof pending")')}
        onRead={(f) => {
          if (f.amount) setAmount(String(f.amount));
          if (f.ref) setRef((r) => r.trim() || f.ref || "");
          if (f.paidOn) setPaidOn(f.paidOn);
          if (f.bank) setBank(f.bank);
        }}
      />
      <ErrorNote message={submit.error} />
      <Button
        hi="भुगतान सेव करें"
        en="Save payment"
        disabled={submit.busy || parseAmount(amount) <= 0 || (from === 'person' && !who.trim())}
        onPress={async () => {
          if (await submit.run(() => add({ supplier, amount: parseAmount(amount), mode, paidFrom: from === 'company' ? 'company' : who.trim(), ref, bank, paidOn, note, proof: proof ?? undefined }))) onDone();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 10 },
  pad: { paddingHorizontal: 16, paddingTop: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  rule: { borderTopWidth: 1, borderTopColor: colors.border },
  right: { alignItems: 'flex-end', gap: 4 },
  form: { flexBasis: '100%', gap: 2, paddingTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 6 },
  proof: { width: 44, height: 64, borderRadius: 6, backgroundColor: colors.muted },
});
