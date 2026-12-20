// Customer ledger: pick a customer (search, dropdown, or recent ones), then a month (or all). Each sale
// and payment with a running balance; tap to open the bill or the payment proof; download as CSV.
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { SelectField, TextField } from '../components/Fields';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Card, Chip, EmptyNote, Label, SkeletonCard } from '../components/ui';
import { backend } from '../lib/backend';
import { rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { openProof } from '../lib/proof';
import { useAuth } from '../store/auth';
import { PAY_MODES, productById } from '../store/catalog';
import { useStore } from '../store/store';
import { Customer, Payment, Sale } from '../store/types';
import { colors, type } from '../theme/tokens';

const p2 = (n: number) => String(n).padStart(2, '0');
const monthKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`;
};
const monthName = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });

export default function LedgerScreen() {
  const bi = useBi();
  const router = useRouter();
  const { can } = useAuth();
  const { ledger } = useStore();
  const allowed = can('seeMoney') || can('sales') || can('payments');
  const params = useLocalSearchParams<{ c?: string }>();
  const [all, setAll] = useState<Customer[] | undefined>(undefined);
  const [cid, setCid] = useState(params.c ?? '');
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('all');
  const [got, setGot] = useState<{ cid: string; sales: Sale[]; payments: Payment[] } | undefined>(undefined);

  useEffect(() => {
    if (!allowed) return;
    backend
      .query('customers', [])
      .then((d) => setAll((d as unknown as Customer[]).sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''))))
      .catch(() => setAll([]));
  }, [allowed]);

  useEffect(() => {
    if (!cid) return;
    let alive = true;
    ledger(cid)
      .then((r) => alive && setGot({ cid, ...r }))
      .catch(() => alive && setGot({ cid, sales: [], payments: [] }));
    return () => {
      alive = false;
    };
  }, [cid, ledger]);
  const data = got?.cid === cid ? got : undefined;
  const cust = all?.find((c) => c.id === cid);

  const rows = useMemo(() => {
    if (!data) return undefined;
    const list = [
      ...data.sales.map((s) => ({ id: s.id, at: s.at, kind: 'sale' as const, amount: s.total, s })),
      ...data.payments.map((p) => ({ id: p.id, at: p.at, kind: 'pay' as const, amount: p.amount, p })),
    ].sort((a, b) => a.at.localeCompare(b.at));
    let bal = 0;
    return list.map((x) => ({ ...x, bal: (bal += x.kind === 'sale' ? x.amount : -x.amount) }));
  }, [data]);
  const months = useMemo(() => [...new Set((rows ?? []).map((r) => monthKey(r.at)))].sort().reverse(), [rows]);
  const shown = (rows ?? []).filter((r) => month === 'all' || monthKey(r.at) === month);
  const opening = month === 'all' ? 0 : (rows ?? []).filter((r) => monthKey(r.at) < month).reduce((s, r) => s + (r.kind === 'sale' ? r.amount : -r.amount), 0);
  const sold = shown.filter((r) => r.kind === 'sale').reduce((s, r) => s + r.amount, 0);
  const paid = shown.filter((r) => r.kind === 'pay').reduce((s, r) => s + r.amount, 0);

  const recent = (all ?? []).slice(0, 8);
  const matches = q.trim() ? (all ?? []).filter((c) => `${c.name} ${c.phone ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : [];

  const download = () => {
    if (Platform.OS !== 'web' || !cust) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Date', 'Type', 'Details', 'Sale (Rs)', 'Paid (Rs)', 'Balance (Rs)', 'Ref']].concat(
      shown.map((r) => [
        new Date(r.at).toLocaleString('en-IN'),
        r.kind === 'sale' ? 'Sale' : 'Payment',
        r.kind === 'sale' ? `${productById(r.s.productId).nameEn} x ${r.s.qty}` : `${r.p.mode}${r.p.bank ? ` ${r.p.bank}` : ''}`,
        r.kind === 'sale' ? String(r.amount) : '',
        r.kind === 'pay' ? String(r.amount) : '',
        String(r.bal),
        r.kind === 'pay' ? r.p.ref ?? '' : r.s.invoiceId ?? '',
      ]),
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.map((l) => l.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = `ledger_${cust.name.replace(/\W+/g, '_')}_${month}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const header = <ScreenHeader back eyebrow="खाता · Ledger" title={bi('ग्राहक खाता', 'Customer ledger')} subtitle={bi('ग्राहक चुनें, फिर महीना', 'Pick a customer, then a month')} />;
  if (!allowed) return <Screen header={header}><EmptyNote hi="आपको अनुमति नहीं" en="You don't have access" /></Screen>;

  return (
    <Screen header={header}>
      {!all ? (
        <SkeletonCard lines={3} style={styles.gap} />
      ) : (
        <Card style={styles.gap}>
          <SelectField label="ग्राहक / वेंडर · Customer" value={cid} onChange={(v) => { setCid(v); setMonth('all'); }} options={all.map((c) => ({ value: c.id, label: c.name, sub: [c.phone, (c.due ?? 0) > 0 ? `बकाया ${rupee(c.due ?? 0)}` : ''].filter(Boolean).join(' · ') || undefined }))} />
          <TextField label="खोजें · Search name or phone" value={q} onChangeText={setQ} />
          <View style={styles.chips}>
            {(q.trim() ? matches : recent).map((c) => (
              <Chip key={c.id} label={c.name} selected={c.id === cid} tone={c.id === cid ? 'ok' : 'neutral'} onPress={() => { setCid(c.id); setQ(''); setMonth('all'); }} />
            ))}
          </View>
          {!q.trim() && recent.length ? <Text style={type.small}>{bi('हाल के ग्राहक', 'Recent customers')}</Text> : null}
        </Card>
      )}

      {cid && !data ? <SkeletonCard lines={5} style={styles.gap} /> : null}
      {cid && data ? (
        <>
          <Card style={styles.gap}>
            <View style={styles.head}>
              <View style={styles.flex}>
                <Text style={type.bodySemi}>{cust?.name ?? cid}</Text>
                <Text style={type.small}>{[cust?.phone, cust?.address].filter(Boolean).join(' · ')}</Text>
              </View>
              <View style={styles.right}>
                <Text style={type.small}>{bi('अभी बकाया', 'Due now')}</Text>
                <Text style={[type.midNum, (cust?.due ?? 0) > 0 && { color: colors.destructive }]}>{rupee(cust?.due ?? 0)}</Text>
              </View>
            </View>
            <Label style={styles.gap}>{bi('महीना', 'Month')}</Label>
            <View style={styles.chips}>
              <Chip label={bi('सब', 'All')} selected={month === 'all'} tone={month === 'all' ? 'ok' : 'neutral'} onPress={() => setMonth('all')} />
              {months.map((m) => (
                <Chip key={m} label={monthName(m)} selected={month === m} tone={month === m ? 'ok' : 'neutral'} onPress={() => setMonth(m)} />
              ))}
            </View>
            <View style={styles.kpis}>
              {month !== 'all' ? <Kpi label={bi('पिछला बकाया', 'Opening')} value={rupee(opening)} /> : null}
              <Kpi label={bi('बिक्री', 'Sales')} value={rupee(sold)} />
              <Kpi label={bi('मिला', 'Paid')} value={rupee(paid)} />
              <Kpi label={bi('अंत में', 'Closing')} value={rupee(opening + sold - paid)} />
            </View>
            {Platform.OS === 'web' && shown.length ? <Chip label={bi('⬇ CSV डाउनलोड', '⬇ Download CSV')} onPress={download} /> : null}
          </Card>
          {!shown.length ? (
            <Card style={styles.gap}><EmptyNote hi="इस महीने कुछ नहीं" en="Nothing in this month" /></Card>
          ) : (
            <Card flush style={styles.gap}>
              {[...shown].reverse().map((r, i) => {
                const tap = r.kind === 'pay' ? (r.p.proofId ? () => void openProof(r.p.proofId!) : undefined) : r.s.invoiceId ? () => router.push(`/invoice?id=${r.s.invoiceId}`) : undefined;
                return (
                  <Pressable key={r.kind + r.id} onPress={tap} disabled={!tap} style={[styles.row, i > 0 && styles.rule]}>
                    <View style={styles.flex}>
                      <Text style={type.body} numberOfLines={1}>
                        {r.kind === 'sale' ? `${productById(r.s.productId).nameEn} × ${r.s.qty}` : `${bi('भुगतान', 'Payment')} · ${PAY_MODES.find((m) => m.id === r.p.mode)?.en ?? r.p.mode}`}
                      </Text>
                      <Text style={type.small} numberOfLines={2}>
                        {[new Date(r.at).toLocaleDateString('en-IN'), r.kind === 'pay' ? [r.p.bank, r.p.ref && `UTR ${r.p.ref}`, r.p.receivedByName && `by ${r.p.receivedByName}`].filter(Boolean).join(' · ') : r.s.byName, tap ? (r.kind === 'pay' ? bi('रसीद देखें', 'tap for proof') : bi('बिल देखें', 'tap for bill')) : ''].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <View style={styles.right}>
                      <Text style={[type.num, r.kind === 'pay' && { color: colors.primary }]}>{`${r.kind === 'sale' ? '+' : '−'}${rupee(r.amount)}`}</Text>
                      <Text style={type.small}>{bi(`बाकी ${rupee(r.bal)}`, `bal ${rupee(r.bal)}`)}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </Card>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.kpi}>
      <Text style={type.small}>{label}</Text>
      <Text style={type.midNum} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  right: { alignItems: 'flex-end' },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginVertical: 8 },
  kpi: { flexGrow: 1, flexBasis: 80 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10 },
  rule: { borderTopWidth: 1, borderTopColor: colors.border },
});
