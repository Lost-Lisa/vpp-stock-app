// Statement: every sale, payment received (cash with who took it, UPI/bank with UTR) and cash deposit,
// for a chosen period. Tap a line to see its proof (or the bill); download the period as a CSV file.
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { SelectField, TextField } from '../components/Fields';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { backend } from '../lib/backend';
import { parseAmount, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { ProofPicker } from '../components/ProofPicker';
import { openProof } from '../lib/proof';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { PAY_MODES, productById } from '../store/catalog';
import { useStore } from '../store/store';
import { CashDeposit, Payment, Sale } from '../store/types';
import { SupplierPayment } from '../store/supplierPay';
import { colors, type } from '../theme/tokens';
import { usePaymentDecisions } from '../store/paycheck';

type Period = 'month' | 'last' | 'fy' | 'all' | 'custom';
const PERIODS: { id: Period; hi: string; en: string }[] = [
  { id: 'month', hi: 'यह महीना', en: 'This month' },
  { id: 'last', hi: 'पिछला महीना', en: 'Last month' },
  { id: 'fy', hi: 'यह वित्त वर्ष', en: 'This FY' },
  { id: 'all', hi: 'सब', en: 'All' },
  { id: 'custom', hi: 'तारीख चुनें', en: 'Pick dates' },
];
const p2 = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const localStamp = (iso: string) => {
  const d = new Date(iso);
  return `${ymd(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

function rangeOf(p: Period, from: string, to: string): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (p === 'month') return { from: ymd(new Date(y, m, 1)), to: ymd(new Date(y, m + 1, 0)) };
  if (p === 'last') return { from: ymd(new Date(y, m - 1, 1)), to: ymd(new Date(y, m, 0)) };
  if (p === 'fy') {
    const fy = m >= 3 ? y : y - 1;
    return { from: `${fy}-04-01`, to: `${fy + 1}-03-31` };
  }
  if (p === 'all') return { from: '2000-01-01', to: ymd(now) };
  return { from, to };
}

interface Line {
  id: string;
  at: string;
  kind: 'sale' | 'payment' | 'deposit' | 'supplier' | 'reversal';
  /** the payment itself, for reversal */
  pay?: Payment;
  /** status shown under the line (waiting for Finance, reversed) */
  status?: string;
  title: string;
  sub: string;
  /** money in (+), cash moved to bank, or a sale (bill value, not money) */
  amount: number;
  mode?: string;
  ref?: string;
  bank?: string;
  by?: string;
  proofId?: string;
  invoiceId?: string;
}

export default function StatementScreen() {
  const bi = useBi();
  const router = useRouter();
  const { can } = useAuth();
  const submit = useSubmit();
  const { askReversal } = usePaymentDecisions();
  const [rev, setRev] = useState<{ id: string; reason: string } | null>(null);
  const allowed = can('payments') || can('seeMoney');
  const [period, setPeriod] = useState<Period>('month');
  const [from, setFrom] = useState(ymd(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  const [to, setTo] = useState(ymd(new Date()));
  const [showSales, setShowSales] = useState(true);
  const [deposit, setDeposit] = useState(false);
  const [tick, setTick] = useState(0);
  const r = rangeOf(period, from, to);
  const key = `${r.from}|${r.to}|${tick}`;
  const [got, setGot] = useState<{ key: string; sales: Sale[]; pays: Payment[]; deps: CashDeposit[]; out: SupplierPayment[] } | undefined>(undefined);

  useEffect(() => {
    if (!allowed || !/^\d{4}-\d{2}-\d{2}$/.test(r.from) || !/^\d{4}-\d{2}-\d{2}$/.test(r.to)) return;
    let alive = true;
    const [fy, fm, fd] = r.from.split('-').map(Number);
    const [ty, tm, td] = r.to.split('-').map(Number);
    const w = [
      { field: 'at', op: '>=' as const, value: new Date(fy, fm - 1, fd).toISOString() },
      { field: 'at', op: '<' as const, value: new Date(ty, tm - 1, td + 1).toISOString() },
    ];
    Promise.all([backend.query('sales', w), backend.query('payments', w), backend.query('cashDeposits', w).catch(() => []), backend.query('supplierPayments', w).catch(() => [])])
      .then(([s, p, d, o]) => alive && setGot({ key, sales: s as unknown as Sale[], pays: p as unknown as Payment[], deps: d as unknown as CashDeposit[], out: o as unknown as SupplierPayment[] }))
      .catch(() => alive && setGot({ key, sales: [], pays: [], deps: [], out: [] }));
    return () => {
      alive = false;
    };
  }, [key, allowed, r.from, r.to]);
  const data = got?.key === key ? got : undefined;

  const lines = useMemo<Line[] | undefined>(() => {
    if (!data) return undefined;
    const modeText = (m: string) => PAY_MODES.find((x) => x.id === m)?.en ?? m;
    const out: Line[] = [
      ...data.pays.map((p) => ({
        id: p.id,
        at: p.at,
        kind: 'payment' as const,
        title: `${p.customer}`,
        sub: [modeText(p.mode), p.mode === 'cash' ? `received by ${p.receivedByName ?? p.byName ?? '—'}` : '', p.bank, p.ref && `UTR ${p.ref}`, p.paidOn && `on ${p.paidOn}`, p.saleId ? 'at sale' : '', p.note].filter(Boolean).join(' · '),
        amount: p.amount,
        mode: modeText(p.mode),
        ref: p.ref,
        bank: p.bank,
        by: p.mode === 'cash' ? p.receivedByName ?? p.byName : p.byName,
        proofId: p.proofId,
        pay: p,
        status: p.reversed
          ? `Reversed ${p.reversedAt ? localStamp(p.reversedAt) : ''} by ${p.reversedBy ?? ''}`
          : p.approval === 'pending'
            ? `⏳ Waiting for Finance: ${p.reversalRequest ? `reversal asked by ${p.reversalRequest.by} (${p.reversalRequest.reason})` : (p.issues ?? []).join('; ')}`
            : undefined,
      })),
      // a reversed payment shows twice: the money in, and the money taken back
      ...data.pays
        .filter((p) => p.reversed)
        .map((p) => ({
          id: `${p.id}-r`,
          at: p.reversedAt ?? p.at,
          kind: 'reversal' as const,
          title: `Reversal · ${p.customer}`,
          sub: [p.reversalReason, p.ref && `UTR ${p.ref}`, p.reversedBy && `by ${p.reversedBy}`].filter(Boolean).join(' · '),
          amount: p.amount,
          mode: PAY_MODES.find((x) => x.id === p.mode)?.en ?? p.mode,
          ref: p.ref,
          by: p.reversedBy,
        })),
      ...data.deps.map((d) => ({
        id: d.id,
        at: d.at,
        kind: 'deposit' as const,
        title: `Cash deposit · ${d.fromName}`,
        sub: [d.bank, d.ref && `UTR ${d.ref}`, d.paidOn && `on ${d.paidOn}`, d.note].filter(Boolean).join(' · '),
        amount: d.amount,
        mode: 'Cash → bank',
        ref: d.ref,
        bank: d.bank,
        by: d.fromName,
        proofId: d.proofId,
      })),
      ...data.out.map((o) => ({
        id: o.id,
        at: o.at,
        kind: 'supplier' as const,
        title: `Paid supplier · ${o.supplier}`,
        sub: [o.mode.toUpperCase(), o.paidFrom === 'company' ? 'from company' : `paid by ${o.paidFrom}`, o.bank, o.ref && `UTR ${o.ref}`, o.paidOn && `on ${o.paidOn}`, o.proofStatus === 'pending' ? 'PROOF PENDING' : '', o.note].filter(Boolean).join(' · '),
        amount: o.amount,
        mode: o.mode,
        ref: o.ref,
        bank: o.bank,
        by: o.paidFrom === 'company' ? o.byName : o.paidFrom,
        proofId: o.proofId,
      })),
      ...(showSales
        ? data.sales.map((s) => ({
            id: s.id,
            at: s.at,
            kind: 'sale' as const,
            title: `Sale · ${s.customer}`,
            sub: `${productById(s.productId).nameEn} × ${s.qty}${s.byName ? ` · by ${s.byName}` : ''}`,
            amount: s.total,
            by: s.byName,
            invoiceId: s.invoiceId,
          }))
        : []),
    ];
    return out.sort((a, b) => b.at.localeCompare(a.at));
  }, [data, showSales]);

  const sums = useMemo(() => {
    if (!data) return undefined;
    const sumMode = (m: string) => data.pays.filter((p) => p.mode === m && !p.reversed).reduce((s, p) => s + p.amount, 0);
    const hand = new Map<string, number>();
    for (const p of data.pays) if (p.mode === 'cash' && !p.reversed) hand.set(p.receivedByName ?? p.byName ?? '—', (hand.get(p.receivedByName ?? p.byName ?? '—') ?? 0) + p.amount);
    for (const d of data.deps) hand.set(d.fromName, (hand.get(d.fromName) ?? 0) - d.amount);
    return {
      sales: data.sales.reduce((s, x) => s + x.total, 0),
      cash: sumMode('cash'),
      upi: sumMode('upi'),
      bank: sumMode('bank'),
      deposited: data.deps.reduce((s, d) => s + d.amount, 0),
      suppliers: data.out.reduce((s, o) => s + o.amount, 0),
      hand: [...hand.entries()].filter(([, v]) => Math.abs(v) >= 1).sort((a, b) => b[1] - a[1]),
    };
  }, [data]);

  const download = () => {
    if (!lines || Platform.OS !== 'web') return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Date & time', 'Type', 'Party', 'Mode', 'Money in (Rs)', 'Money out (Rs)', 'Bill value (Rs)', 'Cash to bank (Rs)', 'UTR / Ref', 'Bank / app', 'Received / handled by', 'Details', 'Has proof'];
    const rows = lines.map((l) => [
      localStamp(l.at),
      l.kind === 'payment' ? 'Payment received' : l.kind === 'deposit' ? 'Cash deposit' : l.kind === 'supplier' ? 'Paid to supplier' : 'Sale',
      l.kind === 'deposit' ? '' : l.title.replace(/^(Sale|Paid supplier) · /, ''),
      l.mode ?? '',
      l.kind === 'payment' ? l.amount : '',
      l.kind === 'supplier' ? l.amount : '',
      l.kind === 'sale' ? l.amount : '',
      l.kind === 'deposit' ? l.amount : '',
      l.ref ?? '',
      l.bank ?? '',
      l.by ?? '',
      l.sub,
      l.proofId ? 'yes' : '',
    ]);
    const csv = '\ufeff' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `statement_${r.from}_to_${r.to}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  if (!allowed)
    return (
      <Screen header={<ScreenHeader back eyebrow="स्टेटमेंट · Statement" title={bi('स्टेटमेंट', 'Statement')} />}>
        <EmptyNote hi="आपको पैसों का हिसाब देखने की अनुमति नहीं" en="You don't have access to money records" />
      </Screen>
    );

  return (
    <Screen header={<ScreenHeader back eyebrow="स्टेटमेंट · Statement" title={bi('बैंक और नकद स्टेटमेंट', 'Bank & cash statement')} subtitle={bi('बिक्री, मिला पैसा, नकद किसके पास, बैंक में जमा', 'Sales, money received, who holds cash, deposits to bank')} />}>
      <View style={[styles.chips, styles.gap]}>
        {PERIODS.map((p) => (
          <Chip key={p.id} label={bi(p.hi, p.en)} selected={period === p.id} tone={period === p.id ? 'ok' : 'neutral'} onPress={() => setPeriod(p.id)} />
        ))}
      </View>
      {period === 'custom' ? (
        <View style={styles.two}>
          <View style={styles.flex}>
            <TextField label="से · From (YYYY-MM-DD)" value={from} onChangeText={setFrom} maxLength={10} />
          </View>
          <View style={styles.flex}>
            <TextField label="तक · To (YYYY-MM-DD)" value={to} onChangeText={setTo} maxLength={10} />
          </View>
        </View>
      ) : (
        <Text style={[type.small, styles.gapS]}>{`${r.from} → ${r.to}`}</Text>
      )}

      {sums ? (
        <Card style={styles.gap}>
          <View style={styles.kpis}>
            <Kpi label={bi('बिक्री (बिल)', 'Sales (bills)')} value={rupee(sums.sales)} />
            <Kpi label={bi('नकद मिला', 'Cash in')} value={rupee(sums.cash)} />
            <Kpi label={bi('UPI मिला', 'UPI in')} value={rupee(sums.upi)} />
            <Kpi label={bi('बैंक में मिला', 'Bank in')} value={rupee(sums.bank)} />
            <Kpi label={bi('नकद बैंक में जमा', 'Cash deposited')} value={rupee(sums.deposited)} />
            <Kpi label={bi('सप्लायर को दिया', 'Paid to suppliers')} value={rupee(sums.suppliers)} />
          </View>
          {sums.hand.length ? (
            <>
              <Label style={styles.gapS}>{bi('नकद किसके पास (इस समय में)', 'Cash held, this period')}</Label>
              {sums.hand.map(([who, v]) => (
                <View key={who} style={styles.handRow}>
                  <Text style={[type.body, styles.flex]}>{who}</Text>
                  <Text style={[type.num, v < 0 && { color: colors.mutedForeground }]}>{rupee(v)}</Text>
                </View>
              ))}
            </>
          ) : null}
        </Card>
      ) : null}

      <View style={[styles.chips, styles.gap]}>
        {can('payments') || can('sales') ? <Chip label={bi('+ नकद बैंक में जमा', '+ Cash deposit')} tone="ok" onPress={() => setDeposit((x) => !x)} /> : null}
        <Chip label={showSales ? bi('बिक्री दिख रही', 'Sales shown') : bi('बिक्री छिपी', 'Sales hidden')} selected={showSales} onPress={() => setShowSales((x) => !x)} />
        {Platform.OS === 'web' ? <Chip label={bi('⬇ CSV डाउनलोड', '⬇ Download CSV')} onPress={download} /> : null}
      </View>
      {deposit ? (
        <DepositForm
          onDone={() => {
            setDeposit(false);
            setTick((t) => t + 1);
          }}
        />
      ) : null}

      {!lines ? (
        <SkeletonCard lines={6} style={styles.gap} />
      ) : !lines.length ? (
        <Card style={styles.gap}>
          <EmptyNote hi="इस समय में कुछ नहीं" en="Nothing in this period" />
        </Card>
      ) : (
        <Card flush style={styles.gap}>
          {lines.map((l, i) => (
            <View key={`${l.kind}-${l.id}`} style={i > 0 && styles.lineRule}>
            <Pressable
              onPress={() => (l.proofId ? void openProof(l.proofId) : l.invoiceId ? router.push(`/invoice?id=${l.invoiceId}`) : undefined)}
              disabled={!l.proofId && !l.invoiceId}
              accessibilityRole={l.proofId || l.invoiceId ? 'button' : undefined}
              style={styles.line}
            >
              <View style={[styles.dot, { backgroundColor: l.kind === 'payment' ? colors.primary : l.kind === 'deposit' ? colors.warning : l.kind === 'supplier' ? colors.destructive : colors.border }]}>
                <Icon name={l.kind === 'payment' ? 'arrow-down-left' : l.kind === 'deposit' ? 'currency-inr' : l.kind === 'supplier' ? 'arrow-up-right' : 'receipt'} size={16} color={l.kind === 'sale' ? colors.foreground : '#fff'} />
              </View>
              <View style={styles.flex}>
                <Text style={type.bodySemi} numberOfLines={1}>{l.title}</Text>
                <Text style={type.small} numberOfLines={2}>{`${localStamp(l.at)}${l.sub ? ` · ${l.sub}` : ''}`}</Text>
                {l.status ? <Text style={[type.small, { color: colors.warning }]}>{l.status}</Text> : null}
                {l.proofId ? <Text style={[type.small, { color: colors.primary }]}>{bi('रसीद देखने के लिए दबाएँ', 'Tap to see the proof')}</Text> : l.invoiceId ? <Text style={[type.small, { color: colors.primary }]}>{bi('बिल देखें', 'Tap to see the bill')}</Text> : null}
              </View>
              <Text style={[type.num, l.kind === 'sale' && { color: colors.mutedForeground }, (l.kind === 'reversal' || l.pay?.reversed) && { color: colors.destructive }]}>{`${l.kind === 'payment' ? '+' : l.kind === 'supplier' || l.kind === 'reversal' ? '−' : ''}${rupee(l.amount)}`}</Text>
            </Pressable>
            {/* outside the row's button: a button can't sit inside a button, and typing must not open the proof */}
            <View style={styles.revOuter}>
            {l.pay && !l.pay.reversed && l.pay.approval !== 'pending' && (can('payments') || can('sales')) ? (
                  rev?.id === l.pay.id ? (
                    <View style={styles.revRow}>
                      <TextField label={bi('वापसी का कारण', 'Why reverse (bounced, failed, wrong entry)')} value={rev.reason} onChangeText={(v) => setRev({ id: rev.id, reason: v })} maxLength={200} />
                      <Chip tone="due" label={bi('Finance को भेजें', 'Send to Finance')} onPress={() => rev.reason.trim().length >= 3 && void submit.run(async () => { await askReversal(l.pay!, rev.reason); setRev(null); setTick((t) => t + 1); })} />
                      <Chip label={bi('रहने दें', 'Cancel')} onPress={() => setRev(null)} />
                    </View>
                  ) : (
                    <Chip label={bi('रिवर्स करें', 'Reverse…')} onPress={() => setRev({ id: l.pay!.id, reason: '' })} />
                  )
                ) : null}
            </View>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

export function DepositForm({ onDone }: { onDone: () => void }) {
  const { data, addCashDeposit } = useStore();
  const { info, member } = useAuth();
  const submit = useSubmit();
  const now = new Date();
  const [amount, setAmount] = useState('');
  const [fromUid, setFromUid] = useState(info?.uid ?? '');
  const [bank, setBank] = useState('');
  const [ref, setRef] = useState('');
  const [paidOn, setPaidOn] = useState(`${ymd(now)} ${p2(now.getHours())}:${p2(now.getMinutes())}`);
  const [note, setNote] = useState('');
  const [proof, setProof] = useState<string | null>(null);
  const people = data.members.length ? data.members : member && info ? [{ id: info.uid, name: member.name }] : [];
  return (
    <Card style={styles.gap}>
      <Label>{'नकद बैंक में जमा · Cash deposit to the firm'}</Label>
      <TextField label="रकम · Amount (₹)" value={amount} onChangeText={setAmount} numeric />
      <SelectField label="किसका नकद · Cash from (who held it)" value={fromUid} onChange={setFromUid} options={people.map((m) => ({ value: m.id, label: m.name }))} />
      <TextField label="बैंक · Bank" value={bank} onChangeText={setBank} placeholder="SBI" maxLength={40} />
      <TextField label="UTR / जमा पर्ची नंबर · Ref no." value={ref} onChangeText={setRef} maxLength={40} />
      <TextField label="कब · When (date & time)" value={paidOn} onChangeText={setPaidOn} maxLength={20} />
      <TextField label="टिप्पणी · Note" value={note} onChangeText={setNote} maxLength={200} />
      <ProofPicker
        value={proof}
        onChange={setProof}
        required
        label="जमा पर्ची · Deposit slip"
        onRead={(f) => {
          if (f.amount && !parseAmount(amount)) setAmount(String(f.amount));
          if (f.ref) setRef((r) => r.trim() || f.ref || "");
          if (f.paidOn) setPaidOn(f.paidOn);
          if (f.bank) setBank(f.bank);
        }}
      />
      <ErrorNote message={submit.error} />
      <Button
        hi="जमा सेव करें"
        en="Save deposit"
        disabled={submit.busy || parseAmount(amount) <= 0 || !fromUid || !proof}
        onPress={async () => {
          const who = people.find((m) => m.id === fromUid);
          if (await submit.run(() => addCashDeposit({ amount: parseAmount(amount), fromUid, fromName: who?.name ?? '', bank, ref, paidOn, note, proof: proof ?? undefined }))) onDone();
        }}
      />
    </Card>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.kpi}>
      <Text style={type.small}>{label}</Text>
      <Text style={type.midNum} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  revRow: { gap: 6, marginTop: 6 },
  revOuter: { paddingHorizontal: 16, paddingBottom: 4 },
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  gapS: { marginTop: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  two: { flexDirection: 'row', gap: 10, marginTop: 8 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kpi: { flexGrow: 1, flexBasis: 100 },
  handRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  lineRule: { borderTopWidth: 1, borderTopColor: colors.border },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  proof: { width: 44, height: 64, borderRadius: 6, backgroundColor: colors.muted },
});
