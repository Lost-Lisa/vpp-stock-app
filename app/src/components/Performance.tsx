// Reports → performance: production by machine and by person, sales performance, and vendor (customer)
// payment behaviour: on time / late / overdue against the credit days in Billing & GST, and the dues trend.
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { backend } from '../lib/backend';
import { groupIN, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { useBilling } from '../store/billing';
import { groupOf } from '../store/catalog';
import { Customer, Movement, Payment, Sale } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { Text } from './Text';
import { Card, Chip, EmptyNote, Hairline, Label, SkeletonCard } from './ui';

export type PerfKind = 'prodPerf' | 'salesPerf' | 'vendors';
const PERIODS = [
  { id: 30, hi: '30 दिन', en: '30 days' },
  { id: 90, hi: '3 महीने', en: '3 months' },
  { id: 180, hi: '6 महीने', en: '6 months' },
  { id: 365, hi: '1 साल', en: '1 year' },
];
const DAY = 86400000;
const startOf = (days: number) => new Date(Date.now() - days * DAY).toISOString();
/** Local month, e.g. 2026-12 (a UTC slice would move month starts into the previous month in India) */
const monthKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthLabel = (k: string) => new Date(`${k}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short' });

function useRange<T>(col: string, since: string) {
  const [got, setGot] = useState<{ since: string; docs: T[] } | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    backend
      .query(col, [{ field: 'at', op: '>=', value: since }])
      .then((d) => alive && setGot({ since, docs: d as unknown as T[] }))
      .catch(() => alive && setGot({ since, docs: [] }));
    return () => {
      alive = false;
    };
  }, [col, since]);
  return got?.since === since ? got.docs : undefined;
}

/** Horizontal bars: label, value text, bar length by value. */
function Bars({ rows, money }: { rows: { label: string; value: number; sub?: string; tone?: string }[]; money?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={styles.bars}>
      {rows.map((r) => (
        <View key={r.label} style={styles.barRow}>
          <View style={styles.barHead}>
            <Text style={[type.body, styles.flex]} numberOfLines={1}>{r.label}</Text>
            <Text style={type.num}>{money ? rupee(r.value) : groupIN(Math.round(r.value))}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(2, (r.value / max) * 100)}%`, backgroundColor: r.tone ?? colors.primary }]} />
          </View>
          {r.sub ? <Text style={type.small}>{r.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}

const tally = <T,>(list: T[], key: (x: T) => string, val: (x: T) => number) => {
  const m = new Map<string, number>();
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + val(x));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

export function Performance({ kind }: { kind: PerfKind }) {
  const bi = useBi();
  const [days, setDays] = useState(30);
  const since = useMemo(() => startOf(days), [days]);
  return (
    <>
      <View style={[styles.chips, styles.gap]}>
        {PERIODS.map((p) => (
          <Chip key={p.id} label={bi(p.hi, p.en)} tone={days === p.id ? 'ok' : 'neutral'} selected={days === p.id} onPress={() => setDays(p.id)} />
        ))}
      </View>
      {kind === 'prodPerf' ? <ProductionPerf since={since} days={days} /> : kind === 'salesPerf' ? <SalesPerf since={since} /> : <VendorPerf since={since} />}
    </>
  );
}

function ProductionPerf({ since, days }: { since: string; days: number }) {
  const bi = useBi();
  const moves = useRange<Movement & { machineName?: string; forName?: string }>('movements', since);
  if (!moves) return <SkeletonCard lines={5} style={styles.gapLg} />;
  const made = moves.filter((m) => m.type === 'production' && m.approval !== 'rejected');
  const rejected = moves.filter((m) => m.type === 'rejection');
  if (!made.length) return <Card style={styles.gapLg}><EmptyNote hi="इस समय में कोई उत्पादन नहीं" en="No production in this period" /></Card>;
  const total = made.reduce((s, m) => s + m.qty, 0);
  const activeDays = (list: typeof made) => new Set(list.map((m) => m.at.slice(0, 10))).size;
  const person = (m: (typeof made)[number]) => m.forName || m.byName || '—';
  const machine = (m: (typeof made)[number]) => m.machineName || bi('मशीन नहीं चुनी', 'No machine picked');
  const rejBy = new Map(tally(rejected, (m) => m.byName || '—', (m) => m.qty));
  const topProducts = (list: typeof made) =>
    tally(list, (m) => groupOf(m.productId).nameEn, (m) => m.qty)
      .slice(0, 2)
      .map(([g, q]) => `${g} ${groupIN(q)}`)
      .join(' · ');
  const rows = (key: (m: (typeof made)[number]) => string, withRej: boolean) =>
    tally(made, key, (m) => m.qty).map(([label, value]) => {
      const mine = made.filter((m) => key(m) === label);
      const d = activeDays(mine);
      const rej = withRej ? rejBy.get(label) ?? 0 : 0;
      return {
        label,
        value,
        sub: [bi(`${d} दिन · ${groupIN(Math.round(value / Math.max(1, d)))}/दिन`, `${d} days · ${groupIN(Math.round(value / Math.max(1, d)))}/day`), `${Math.round((value / total) * 100)}%`, rej ? bi(`रिजेक्ट ${groupIN(rej)}`, `rejected ${groupIN(rej)}`) : '', topProducts(mine)]
          .filter(Boolean)
          .join(' · '),
      };
    });
  return (
    <>
      <Card style={styles.gapLg}>
        <View style={styles.kpis}>
          <Kpi label={bi('कुल उत्पादन', 'Produced')} value={groupIN(total)} />
          <Kpi label={bi('रोज़ औसत', 'Per working day')} value={groupIN(Math.round(total / Math.max(1, activeDays(made))))} />
          <Kpi label={bi('रिजेक्ट', 'Rejected')} value={`${groupIN(rejected.reduce((s, m) => s + m.qty, 0))}`} />
        </View>
        <Text style={type.small}>{bi(`${days} दिन में ${activeDays(made)} दिन काम`, `${activeDays(made)} working days in the last ${days}`)}</Text>
      </Card>
      <Card style={styles.gapLg}>
        <Label>{bi('मशीन के हिसाब से', 'By machine')}</Label>
        <Bars rows={rows(machine, false)} />
      </Card>
      <Card style={styles.gapLg}>
        <Label>{bi('किसने बनाया (यूज़र)', 'By person')}</Label>
        <Bars rows={rows(person, true)} />
      </Card>
    </>
  );
}

function SalesPerf({ since }: { since: string }) {
  const bi = useBi();
  const sales = useRange<Sale>('sales', since);
  if (!sales) return <SkeletonCard lines={5} style={styles.gapLg} />;
  if (!sales.length) return <Card style={styles.gapLg}><EmptyNote hi="इस समय में कोई बिक्री नहीं" en="No sales in this period" /></Card>;
  const total = sales.reduce((s, x) => s + x.total, 0);
  const bills = new Set(sales.map((s) => s.invoiceId ?? s.id)).size;
  const pcs = sales.reduce((s, x) => s + x.qty, 0);
  const months = tally(sales, (s) => monthKey(s.at), (s) => s.total).sort((a, b) => a[0].localeCompare(b[0]));
  const b2b = sales.filter((s) => s.type === 'b2b').reduce((s, x) => s + x.total, 0);
  const b2c = sales.filter((s) => s.type === 'b2c').reduce((s, x) => s + x.total, 0);
  return (
    <>
      <Card style={styles.gapLg}>
        <View style={styles.kpis}>
          <Kpi label={bi('बिक्री', 'Sales')} value={rupee(total)} />
          <Kpi label={bi('बिल', 'Bills')} value={String(bills)} />
          <Kpi label={bi('औसत बिल', 'Avg bill')} value={rupee(Math.round(total / Math.max(1, bills)))} />
        </View>
        <Text style={type.small}>{bi(`${groupIN(pcs)} पीस · B2B ${rupee(b2b)} · B2C ${rupee(b2c)} · पुरानी ${rupee(total - b2b - b2c)}`, `${groupIN(pcs)} pcs · B2B ${rupee(b2b)} · B2C ${rupee(b2c)} · older ${rupee(total - b2b - b2c)}`)}</Text>
      </Card>
      <Card style={styles.gapLg}>
        <Label>{bi('महीने के हिसाब से', 'By month')}</Label>
        <Bars money rows={months.map(([k, v]) => ({ label: monthLabel(k) + ' ' + k.slice(0, 4), value: v }))} />
      </Card>
      <Card style={styles.gapLg}>
        <Label>{bi('माल के ग्रुप के हिसाब से', 'By product group')}</Label>
        <Bars
          money
          rows={tally(sales, (s) => groupOf(s.productId).nameEn, (s) => s.total).map(([label, value]) => ({
            label,
            value,
            sub: `${groupIN(sales.filter((s) => groupOf(s.productId).nameEn === label).reduce((x, s) => x + s.qty, 0))} pcs`,
          }))}
        />
      </Card>
      <Card style={styles.gapLg}>
        <Label>{bi('किसने बेचा', 'By salesperson')}</Label>
        <Bars money rows={tally(sales, (s) => s.byName || '—', (s) => s.total).map(([label, value]) => ({ label, value, sub: `${new Set(sales.filter((s) => (s.byName || '—') === label).map((s) => s.invoiceId ?? s.id)).size} bills` }))} />
      </Card>
    </>
  );
}

interface VendorRow {
  id: string;
  name: string;
  sold: number;
  paid: number;
  due: number;
  onTime: number;
  late: number;
  overdue: number;
  overdueAmt: number;
  avgDays: number | null;
  trend: { k: string; due: number }[];
}

function VendorPerf({ since }: { since: string }) {
  const bi = useBi();
  const { settings } = useBilling();
  const sales = useRange<Sale>('sales', since);
  const pays = useRange<Payment>('payments', since);
  const [customers, setCustomers] = useState<Customer[] | undefined>(undefined);
  useEffect(() => {
    backend
      .query('customers', [])
      .then((d) => setCustomers(d as unknown as Customer[]))
      .catch(() => setCustomers([]));
  }, []);
  const credit = settings?.creditDays ?? 30;
  const [now] = useState(() => Date.now());
  const rows = useMemo(() => {
    if (!sales || !pays || !customers) return undefined;
    const months: string[] = [];
    for (let d = new Date(since); d.getTime() <= now; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push(monthKey(d.toISOString()));
    const out: VendorRow[] = [];
    for (const c of customers) {
      const mySales = sales.filter((s) => s.customerId === c.id).sort((a, b) => a.at.localeCompare(b.at));
      const myPays = pays.filter((p) => p.customerId === c.id).sort((a, b) => a.at.localeCompare(b.at));
      if (!mySales.length && !myPays.length && !(c.due ?? 0)) continue;
      const sold = mySales.reduce((s, x) => s + x.total, 0);
      const paid = myPays.reduce((s, x) => s + x.amount, 0);
      const due = Math.max(0, c.due ?? 0);
      // dues before the period are paid first (oldest first)
      const opening = Math.max(0, due - sold + paid);
      const bills = [...(opening > 0 ? [{ at: since, left: opening, total: opening, paidAt: '' }] : []), ...mySales.map((s) => ({ at: s.at, left: s.total, total: s.total, paidAt: '' }))];
      let bi_ = 0;
      for (const p of myPays) {
        let amt = p.amount;
        while (amt > 0 && bi_ < bills.length) {
          const b = bills[bi_];
          const take = Math.min(amt, b.left);
          b.left -= take;
          amt -= take;
          if (b.left <= 0.5) {
            b.paidAt = p.at;
            bi_++;
          }
        }
      }
      let onTime = 0;
      let late = 0;
      let overdue = 0;
      let overdueAmt = 0;
      const daysToPay: number[] = [];
      for (const b of bills) {
        const age = (t: number) => (t - new Date(b.at).getTime()) / DAY;
        if (b.paidAt) {
          const d = age(new Date(b.paidAt).getTime());
          daysToPay.push(d);
          if (d <= credit) onTime++;
          else late++;
        } else if (age(now) > credit) {
          overdue++;
          overdueAmt += b.left;
        }
      }
      // month-end dues, walking back from today's due
      const trend = months.map((k) => {
        const end = new Date(new Date(`${k}-01T00:00:00`).getFullYear(), new Date(`${k}-01T00:00:00`).getMonth() + 1, 1).toISOString();
        const after = (list: { at: string }[], val: (x: never) => number) => list.filter((x) => x.at >= end).reduce((s, x) => s + val(x as never), 0);
        return { k, due: Math.max(0, due - after(mySales, (x: Sale) => x.total) + after(myPays, (x: Payment) => x.amount)) };
      });
      out.push({ id: c.id, name: c.name, sold, paid, due, onTime, late, overdue, overdueAmt, avgDays: daysToPay.length ? daysToPay.reduce((s, d) => s + d, 0) / daysToPay.length : null, trend });
    }
    return out.sort((a, b) => b.due - a.due || b.sold - a.sold);
  }, [sales, pays, customers, since, credit, now]);

  if (!rows) return <SkeletonCard lines={5} style={styles.gapLg} />;
  if (!rows.length) return <Card style={styles.gapLg}><EmptyNote hi="इस समय में कोई ग्राहक हिसाब नहीं" en="No customer activity in this period" /></Card>;
  const allTrend = rows[0].trend.map((t, i) => ({ k: t.k, due: rows.reduce((s, r) => s + (r.trend[i]?.due ?? 0), 0) }));
  const on = rows.reduce((s, r) => s + r.onTime, 0);
  const late = rows.reduce((s, r) => s + r.late, 0);
  return (
    <>
      <Card style={styles.gapLg}>
        <View style={styles.kpis}>
          <Kpi label={bi('कुल बकाया', 'Total dues')} value={rupee(rows.reduce((s, r) => s + r.due, 0))} tone={colors.destructive} />
          <Kpi label={bi('समय पर', 'Paid on time')} value={on + late ? `${Math.round((on / (on + late)) * 100)}%` : '—'} />
          <Kpi label={bi('समय से बाहर', 'Overdue')} value={rupee(rows.reduce((s, r) => s + r.overdueAmt, 0))} tone={colors.warning} />
        </View>
        <Text style={type.small}>{bi(`उधार ${credit} दिन (बिल और GST सेटिंग में बदलें)`, `Credit ${credit} days (change in Billing & GST)`)}</Text>
        <Label style={styles.gap}>{bi('कुल बकाया का रुझान (महीने के अंत में)', 'Total dues trend (month end)')}</Label>
        <Spark trend={allTrend} big />
      </Card>
      {rows.map((r) => (
        <Card key={r.id} style={styles.gapLg}>
          <View style={styles.barHead}>
            <Text style={[type.bodySemi, styles.flex]} numberOfLines={1}>{r.name}</Text>
            <Text style={[type.num, r.due > 0 ? { color: colors.destructive } : null]}>{rupee(r.due)}</Text>
          </View>
          <Text style={type.small}>
            {[
              bi(`बिक्री ${rupee(r.sold)}`, `sold ${rupee(r.sold)}`),
              bi(`मिला ${rupee(r.paid)}`, `paid ${rupee(r.paid)}`),
              r.avgDays !== null ? bi(`औसत ${Math.round(r.avgDays)} दिन में`, `pays in ${Math.round(r.avgDays)} days avg`) : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <View style={[styles.chips, styles.gapS]}>
            <Chip tone="ok" label={bi(`समय पर ${r.onTime}`, `On time ${r.onTime}`)} />
            <Chip tone={r.late ? 'pending' : 'neutral'} label={bi(`देर से ${r.late}`, `Late ${r.late}`)} />
            <Chip tone={r.overdue ? 'due' : 'neutral'} label={bi(`बाकी, समय निकला ${r.overdue}${r.overdueAmt ? ` · ${rupee(r.overdueAmt)}` : ''}`, `Overdue ${r.overdue}${r.overdueAmt ? ` · ${rupee(r.overdueAmt)}` : ''}`)} />
          </View>
          <Hairline />
          <Spark trend={r.trend} />
        </Card>
      ))}
    </>
  );
}

function Spark({ trend, big }: { trend: { k: string; due: number }[]; big?: boolean }) {
  const max = Math.max(1, ...trend.map((t) => t.due));
  const h = big ? 70 : 36;
  return (
    <View style={[styles.spark, { height: h + 18 }]}>
      {trend.map((t) => (
        <View key={t.k} style={styles.sparkCol}>
          <View style={[styles.sparkBar, { height: Math.max(2, (t.due / max) * h), backgroundColor: t.due > 0 ? colors.destructive : colors.border }]} />
          <Text style={styles.sparkLabel}>{monthLabel(t.k)}</Text>
        </View>
      ))}
    </View>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={styles.kpi}>
      <Text style={type.small}>{label}</Text>
      <Text style={[type.midNum, tone ? { color: tone } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 10 },
  gapS: { marginTop: 6 },
  gapLg: { marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 6 },
  kpi: { flexGrow: 1, flexBasis: 90 },
  bars: { gap: 12, marginTop: 8 },
  barRow: { gap: 4 },
  barHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { height: 8, borderRadius: radius.md, backgroundColor: colors.muted, overflow: 'hidden' },
  fill: { height: 8, borderRadius: radius.md },
  spark: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, marginTop: 8 },
  sparkCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 2 },
  sparkBar: { width: '70%', borderRadius: 3 },
  sparkLabel: { fontSize: 9, color: colors.mutedForeground },
});
