// Cash in hand: who holds how much cash, what they deposited to the firm and what they spent (manager-approved).
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChoiceRow, TextField } from '../components/Fields';
import { ProofPicker } from '../components/ProofPicker';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { parseAmount, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { openProof } from '../lib/proof';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { CASH_PURPOSES, CashUse, useCash } from '../store/cash';
import { colors, type } from '../theme/tokens';
import { DepositForm } from './statement';

const dt = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' });

export default function CashScreen() {
  const bi = useBi();
  const { info, isAdmin, can } = useAuth();
  const cash = useCash();
  const manager = isAdmin || can('approve') || can('apAmount');
  const me = info?.uid ?? '';
  const [who, setWho] = useState('');
  const [form, setForm] = useState<'' | 'deposit' | 'use'>('');
  const pick = manager ? who || me : me;
  const holder = cash.holders.find((h) => h.uid === pick) ?? { uid: pick, name: bi('आप', 'You'), received: 0, deposited: 0, spent: 0, pending: 0, inHand: 0 };
  const pending = cash.uses.filter((u) => u.status === 'pending').sort((a, b) => a.at.localeCompare(b.at));

  // one person's money movements, newest first
  const rows = [
    ...cash.pays.filter((p) => (p.receivedBy || p.byUid) === pick).map((p) => ({ id: p.id, at: p.at, text: bi(`${p.customer} से नकद`, `Cash from ${p.customer}`), amt: p.amount, sign: '+', tag: '', proof: undefined as string | undefined })),
    ...cash.deps.filter((d) => (d.fromUid || d.byUid) === pick).map((d) => ({ id: d.id, at: d.at, text: bi(`फ़र्म में जमा${d.bank ? ` · ${d.bank}` : ''}`, `Deposited to firm${d.bank ? ` · ${d.bank}` : ''}`), amt: d.amount, sign: '−', tag: '', proof: d.proofId })),
    ...cash.uses.filter((u) => u.holderUid === pick).map((u) => ({ id: u.id, at: u.at, text: `${purposeText(u, bi)}${u.note ? ` · ${u.note}` : ''}`, amt: u.amount, sign: u.status === 'approved' ? '−' : '', tag: u.status, proof: u.proofId })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <Screen header={<ScreenHeader back eyebrow="नकद · Cash" title={bi('हाथ में नकद', 'Cash in hand')} subtitle={bi('कितना नकद मिला, कितना जमा किया, कितना ख़र्च हुआ', 'Cash received, deposited and spent, per person')} />}>
      {!cash.loaded ? (
        <SkeletonCard lines={5} style={styles.gap} />
      ) : (
        <>
          {manager && cash.holders.length ? (
            <Card style={styles.gap}>
              <Label>{bi('किसके पास कितना', 'Who holds how much')}</Label>
              {cash.holders.map((h) => (
                <Pressable key={h.uid} onPress={() => setWho(h.uid)} accessibilityRole="button" style={[styles.row, h.uid === pick && styles.rowOn]}>
                  <Text style={[type.bodySemi, styles.flex]} numberOfLines={1}>{h.name || '—'}</Text>
                  {h.pending ? <Chip tone="pending" label={bi(`मंज़ूरी बाकी ${rupee(h.pending)}`, `${rupee(h.pending)} to approve`)} /> : null}
                  <Text style={[type.num, h.inHand > 0 ? { color: colors.destructive } : null]}>{rupee(h.inHand)}</Text>
                </Pressable>
              ))}
            </Card>
          ) : null}

          <Card style={styles.gap}>
            <Text style={type.eyebrow}>{holder.name}</Text>
            <Text style={type.midNum}>{rupee(holder.inHand)}</Text>
            <Text style={type.small}>{bi('अभी हाथ में', 'In hand now')}</Text>
            <View style={styles.kpis}>
              <Kpi label={bi('नकद मिला', 'Received')} value={rupee(holder.received)} />
              <Kpi label={bi('फ़र्म में जमा', 'Deposited')} value={rupee(holder.deposited)} />
              <Kpi label={bi('ख़र्च (मंज़ूर)', 'Spent (approved)')} value={rupee(holder.spent)} />
              <Kpi label={bi('मंज़ूरी बाकी', 'Waiting approval')} value={rupee(holder.pending)} />
            </View>
            <View style={styles.chips}>
              <Chip tone={form === 'deposit' ? 'ok' : 'neutral'} selected={form === 'deposit'} label={bi('फ़र्म में जमा करें', 'Deposit to firm')} onPress={() => setForm(form === 'deposit' ? '' : 'deposit')} />
              <Chip tone={form === 'use' ? 'ok' : 'neutral'} selected={form === 'use'} label={bi('नकद ख़र्च किया', 'Spent cash on something')} onPress={() => setForm(form === 'use' ? '' : 'use')} />
            </View>
          </Card>
          {form === 'deposit' ? <DepositForm onDone={() => setForm('')} /> : null}
          {form === 'use' ? <UseForm holderUid={pick} holderName={holder.name} max={holder.inHand} onDone={() => setForm('')} /> : null}

          {manager ? (
            <Card style={styles.gap}>
              <Label>{bi(`मंज़ूरी के लिए (${pending.length})`, `To approve (${pending.length})`)}</Label>
              {pending.length ? pending.map((u) => <Approve key={u.id} u={u} />) : <Text style={type.small}>{bi('कुछ बाकी नहीं', 'Nothing waiting')}</Text>}
            </Card>
          ) : null}

          <Card style={styles.gap}>
            <Label>{bi('हिसाब', 'History')}</Label>
            {rows.length ? (
              rows.map((r) => (
                <Pressable key={`${r.id}${r.sign}`} disabled={!r.proof} onPress={() => r.proof && openProof(r.proof)} accessibilityRole="button" style={styles.row}>
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={2}>{r.text}</Text>
                    <Text style={type.small}>{`${dt(r.at)}${r.proof ? ' · 🧾 proof' : ''}`}</Text>
                  </View>
                  {r.tag === 'pending' ? <Chip tone="pending" label={bi('मंज़ूरी बाकी', 'Pending')} /> : r.tag === 'rejected' ? <Chip tone="due" label={bi('नामंज़ूर', 'Rejected')} /> : null}
                  <Text style={[type.num, r.sign === '+' ? { color: colors.primary } : null]}>{`${r.sign}${rupee(r.amt)}`}</Text>
                </Pressable>
              ))
            ) : (
              <EmptyNote hi="अभी कोई नकद नहीं" en="No cash yet" />
            )}
          </Card>
        </>
      )}
    </Screen>
  );
}

const purposeText = (u: CashUse, bi: (hi: string, en: string) => string) => {
  const p = CASH_PURPOSES.find((x) => x.id === u.purpose);
  return p ? bi(p.hi, p.en) : u.purpose;
};

function UseForm({ holderUid, holderName, max, onDone }: { holderUid: string; holderName: string; max: number; onDone: () => void }) {
  const bi = useBi();
  const { askUse } = useCash();
  const submit = useSubmit();
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState<string>('expense');
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<string | null>(null);
  const n = parseAmount(amount);
  return (
    <Card style={styles.gap}>
      <Label>{bi('नकद किसी और काम में लगा', 'Cash used for something else')}</Label>
      <Text style={type.small}>{bi('मैनेजर मंज़ूर करेगा, तब हाथ के नकद से घटेगा।', 'A manager approves it; then it comes off the cash in hand.')}</Text>
      <TextField label="रकम · Amount (₹)" value={amount} onChangeText={setAmount} numeric error={n > max && max >= 0 ? bi(`हाथ में सिर्फ़ ${rupee(max)}`, `Only ${rupee(max)} in hand`) : undefined} />
      <ChoiceRow label="किस काम में · Used for" value={purpose} onChange={setPurpose} options={CASH_PURPOSES.map((p) => ({ id: p.id, label: bi(p.hi, p.en) }))} />
      <TextField label="क्या / किसे · Details" value={note} onChangeText={setNote} maxLength={200} placeholder="Diesel 20 L, Rakesh advance…" />
      <ProofPicker value={proof} onChange={setProof} label={bi('बिल / पर्ची', 'Bill / receipt')} />
      <ErrorNote message={submit.error} />
      <Button
        hi="मंज़ूरी के लिए भेजें"
        en="Send for approval"
        disabled={submit.busy || n <= 0 || !note.trim()}
        onPress={async () => {
          if (await submit.run(() => askUse({ holderUid, holderName, amount: n, purpose, note, proof: proof ?? undefined }))) onDone();
        }}
      />
    </Card>
  );
}

function Approve({ u }: { u: CashUse }) {
  const bi = useBi();
  const { decide } = useCash();
  const submit = useSubmit();
  return (
    <View style={styles.approve}>
      <View style={styles.flex}>
        <Text style={type.bodySemi}>{`${u.holderName} · ${rupee(u.amount)}`}</Text>
        <Text style={type.small} numberOfLines={3}>{`${purposeText(u, bi)} · ${u.note ?? ''} · ${dt(u.at)}`}</Text>
        {u.proofId ? <Chip label="🧾 बिल देखें · View bill" onPress={() => openProof(u.proofId!)} /> : null}
      </View>
      <Chip tone="ok" selected label={bi('मंज़ूर', 'Approve')} onPress={() => void submit.run(() => decide(u, 'approved'))} />
      <Chip tone="due" label={bi('नामंज़ूर', 'Reject')} onPress={() => void submit.run(() => decide(u, 'rejected'))} />
      <ErrorNote message={submit.error} />
    </View>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.kpi}>
      <Text style={type.small}>{label}</Text>
      <Text style={type.bodySemi}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 14 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowOn: { backgroundColor: colors.muted },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  kpi: { minWidth: 130, flexGrow: 1, padding: 10, borderRadius: 10, backgroundColor: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  approve: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
