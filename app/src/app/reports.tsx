import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { BarChart, Bar } from '../components/BarChart';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Card, Chip, FadeIn, Hairline, Label, Skeleton } from '../components/ui';
import { groupIN, rupee } from '../lib/format';
import { MoneyBucket, StockBucket, sumMap } from '../store/aggregates';
import { useAuth } from '../store/auth';
import { Performance, PerfKind } from '../components/Performance';
import { colourById, groupOf, productById, productGroupById, visibleGroups } from '../store/catalog';
import { Grain, useStore } from '../store/store';
import { ProductId } from '../store/types';
import { colors, type } from '../theme/tokens';
import { VIVID } from '../theme/design';
import { VividReports } from '../components/vivid/VividReports';

type Kind = 'production' | 'sales' | 'payments' | 'expenses' | PerfKind;
const KINDS: { id: Kind; hi: string; en: string; money: boolean }[] = [
  { id: 'production', hi: 'उत्पादन', en: 'Production', money: false },
  { id: 'sales', hi: 'बिक्री', en: 'Sales', money: true },
  { id: 'payments', hi: 'भुगतान', en: 'Payments', money: true },
  { id: 'expenses', hi: 'खर्च', en: 'Expenses', money: true },
  { id: 'prodPerf', hi: 'उत्पादन: मशीन और लोग', en: 'Production performance', money: false },
  { id: 'salesPerf', hi: 'बिक्री प्रदर्शन', en: 'Sales performance', money: true },
  { id: 'vendors', hi: 'ग्राहक: भुगतान और बकाया', en: 'Vendor payments & dues', money: true },
];
const isPerf = (k: Kind): k is PerfKind => k === 'prodPerf' || k === 'salesPerf' || k === 'vendors';
const GRAINS: { id: Grain; label: string }[] = [
  { id: 'daily', label: 'दैनिक · Daily' },
  { id: 'weekly', label: 'साप्ताहिक · Weekly' },
  { id: 'monthly', label: 'मासिक · Monthly' },
  { id: 'yearly', label: 'वार्षिक · Yearly' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Turns day/month total docs into evenly spaced buckets (empty periods show as 0). */
function bucketize(grain: Grain, docs: Record<string, StockBucket | MoneyBucket>, pick: (b: StockBucket & MoneyBucket) => [number, number | undefined]): Bar[] {
  const now = new Date();
  const get = (k: string) => pick((docs[k] ?? {}) as StockBucket & MoneyBucket);
  const bars: Bar[] = [];
  if (grain === 'daily') {
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const [a, b] = get(key(d));
      bars.push({ label: `${d.getDate()}/${d.getMonth() + 1}`, a, b });
    }
  } else if (grain === 'weekly') {
    const end = new Date(now);
    for (let w = 11; w >= 0; w--) {
      let a = 0;
      let b: number | undefined;
      let first = '';
      for (let i = 6; i >= 0; i--) {
        const d = new Date(end);
        d.setDate(end.getDate() - w * 7 - i);
        if (!first) first = `${d.getDate()}/${d.getMonth() + 1}`;
        const [x, y] = get(key(d));
        a += x;
        if (y !== undefined) b = (b ?? 0) + y;
      }
      bars.push({ label: first, a, b });
    }
  } else if (grain === 'monthly') {
    for (let i = 11; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const [a, b] = get(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`);
      bars.push({ label: MONTHS[d.getMonth()], a, b });
    }
  } else {
    for (let y = now.getFullYear() - 4; y <= now.getFullYear(); y++) {
      let a = 0;
      let b: number | undefined;
      for (let m = 1; m <= 12; m++) {
        const [x, z] = get(`${y}-${pad(m)}`);
        a += x;
        if (z !== undefined) b = (b ?? 0) + z;
      }
      bars.push({ label: String(y), a, b });
    }
  }
  return bars;
}

export default function Reports() {
  const { detail } = useLocalSearchParams<{ detail?: string }>();
  return VIVID && detail !== '1' ? <VividReports /> : <ReportsScreen />;
}

function ReportsScreen() {
  const params = useLocalSearchParams<{ kind?: string; detail?: string }>();
  const router = useRouter();
  const { can } = useAuth();
  const { series } = useStore();
  const money = can('seeMoney') || can('sales') || can('payments') || can('expenses');
  const allowed = KINDS.filter((k) => !k.money || money);
  const initial = (allowed.find((k) => k.id === params.kind)?.id ?? 'production') as Kind;
  const [kind, setKind] = useState<Kind>(initial);
  const [grain, setGrain] = useState<Grain>('daily');
  const [product, setProduct] = useState<ProductId | 'all'>('all'); // 'all', a product id, or g:<groupId>
  const [docs, setDocs] = useState<Record<string, StockBucket | MoneyBucket> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (params.kind && params.kind !== kind && allowed.some((k) => k.id === params.kind)) setKind(params.kind as Kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.kind, money]);

  useEffect(() => {
    if (isPerf(kind)) return;
    let alive = true;
    setDocs(null);
    setError('');
    series(kind === 'production' ? 'stock' : 'money', grain)
      .then((list) => alive && setDocs(Object.fromEntries(list.map((b) => [b.day, b]))))
      .catch((e) => alive && (setError(String(e?.message ?? e)), setDocs({})));
    return () => {
      alive = false;
    };
  }, [kind, grain, series]);

  const bars = useMemo(() => {
    if (!docs) return [];
    const one = (m?: Partial<Record<string, number>>) =>
      product === 'all' ? sumMap(m) : product.startsWith('g:') ? Object.entries(m ?? {}).reduce((x, [pid, v]) => x + (groupOf(pid).id === product.slice(2) ? (v ?? 0) : 0), 0) : (m?.[product] ?? 0);
    return bucketize(grain, docs, (b) => {
      if (kind === 'production') return [one(b.produced), one(b.sold)];
      if (kind === 'sales') return [b.sales ?? 0, b.received ?? 0];
      if (kind === 'payments') return [b.received ?? 0, undefined];
      return [b.expense ?? 0, undefined];
    });
  }, [docs, grain, kind, product]);

  const total = bars.reduce((s, b) => s + b.a, 0);
  const totalB = bars.reduce((s, b) => s + (b.b ?? 0), 0);
  const best = bars.reduce<Bar | null>((m, b) => (!m || b.a > m.a ? b : m), null);
  const isMoney = kind !== 'production';
  const fmt = (n: number) => (isMoney ? rupee(n) : `${groupIN(n)}`);
  const legend = kind === 'production' ? ['उत्पादन · Produced', 'बिक्री · Sold'] : kind === 'sales' ? ['बिक्री · Sales', 'मिला · Received'] : null;
  const k = KINDS.find((x) => x.id === kind)!;

  return (
    <Screen header={<ScreenHeader back eyebrow="रिपोर्ट · Reports" title={`${k.hi} · ${k.en}`} subtitle="ग्राफ़ · charts by day, week, month and year" />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {allowed.map((x) => (
          <Chip key={x.id} label={`${x.hi} · ${x.en}`} tone={x.id === kind ? 'ok' : 'neutral'} selected={x.id === kind} onPress={() => { setKind(x.id); router.setParams({ kind: x.id, ...(params.detail ? { detail: params.detail } : {}) }); }} />
        ))}
      </ScrollView>
      {isPerf(kind) ? <Performance kind={kind} /> : null}
      {!isPerf(kind) ? (
      <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, styles.gap]}>
        {GRAINS.map((g) => (
          <Chip key={g.id} label={g.label} tone={g.id === grain ? 'ok' : 'neutral'} selected={g.id === grain} onPress={() => setGrain(g.id)} />
        ))}
      </ScrollView>
      {kind === 'production' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, styles.gap]}>
          <Chip label="सभी · All" tone={product === 'all' ? 'ok' : 'neutral'} onPress={() => setProduct('all')} />
          {visibleGroups().map(({ group: g }) => (
            <Chip key={g.id} label={g.nameHi} tone={product === `g:${g.id}` || (product !== 'all' && !product.startsWith('g:') && groupOf(product).id === g.id) ? 'ok' : 'neutral'} onPress={() => setProduct(`g:${g.id}`)} />
          ))}
        </ScrollView>
      ) : null}
      {kind === 'production' && product !== 'all' ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.chips, styles.gap]}>
          {(() => {
            const gid = product.startsWith('g:') ? product.slice(2) : groupOf(product).id;
            const ps = visibleGroups().find((x) => x.group.id === gid)?.products ?? [];
            return [
              <Chip key="all" label="सभी रंग · All colours" tone={product === `g:${gid}` ? 'ok' : 'neutral'} onPress={() => setProduct(`g:${gid}`)} />,
              ...ps.map((p) => <Chip key={p.id} label={colourById(p.colour)?.hi ?? p.nameHi} tone={product === p.id ? 'ok' : 'neutral'} onPress={() => setProduct(p.id)} />),
            ];
          })()}
        </ScrollView>
      ) : null}

      <Card style={styles.gapLg}>
        {docs === null ? (
          <>
            <Skeleton width={140} height={22} />
            <Skeleton height={200} radius={12} style={styles.gap} />
          </>
        ) : (
          <FadeIn>
            <View style={styles.row}>
              <View style={styles.flex}>
                <Label>कुल · Total</Label>
                <Text style={type.midNum}>{fmt(total)}</Text>
              </View>
              {legend ? (
                <View style={styles.flex}>
                  <Label>{legend[1]}</Label>
                  <Text style={[type.midNum, { color: colors.warning }]}>{fmt(totalB)}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.gap}>
              <BarChart bars={bars} colorA={kind === 'expenses' ? colors.tileViolet : kind === 'payments' ? colors.tileBlue : colors.success} />
            </View>
            {legend ? (
              <View style={styles.legend}>
                <View style={[styles.dot, { backgroundColor: colors.success }]} />
                <Text style={type.small}>{legend[0]}</Text>
                <View style={[styles.dot, { backgroundColor: colors.warning }]} />
                <Text style={type.small}>{legend[1]}</Text>
              </View>
            ) : null}
            {error ? <Text style={[type.small, { color: colors.destructive }]}>{error}</Text> : null}
          </FadeIn>
        )}
      </Card>

      {docs !== null ? (
        <Card flush style={styles.gapLg}>
          {best && best.a > 0 ? (
            <View style={styles.insight}>
              <Text style={[type.bodySemi, { color: colors.primary }]}>{`सबसे ज़्यादा · Best: ${best.label} · ${fmt(best.a)}`}</Text>
            </View>
          ) : null}
          {bars
            .slice()
            .reverse()
            .map((b, i) => (
              <View key={`${b.label}-${i}`}>
                {i > 0 ? <Hairline inset /> : null}
                <View style={styles.listRow}>
                  <Text style={[type.body, styles.flex]}>{b.label}</Text>
                  {b.b !== undefined ? <Text style={[type.small, styles.bCol]}>{fmt(b.b)}</Text> : null}
                  <Text style={type.num}>{fmt(b.a)}</Text>
                </View>
              </View>
            ))}
        </Card>
      ) : null}
      {kind === 'production' && product !== 'all' ? <Text style={[type.small, styles.gap]}>{product.startsWith('g:') ? productGroupById(product.slice(2))?.nameEn : productById(product).nameEn}</Text> : null}
      {kind === 'production' && product === 'all' && docs ? <GroupTotals docs={docs} /> : null}
      </>
      ) : null}
    </Screen>
  );
}

/** Produced and sold per product group over the loaded period. */
function GroupTotals({ docs }: { docs: Record<string, StockBucket | MoneyBucket> }) {
  const rows = new Map<string, { made: number; sold: number }>();
  for (const b of Object.values(docs) as StockBucket[]) {
    for (const [pid, v] of Object.entries(b.produced ?? {})) {
      const g = groupOf(pid).id;
      rows.set(g, { made: (rows.get(g)?.made ?? 0) + (v ?? 0), sold: rows.get(g)?.sold ?? 0 });
    }
    for (const [pid, v] of Object.entries(b.sold ?? {})) {
      const g = groupOf(pid).id;
      rows.set(g, { made: rows.get(g)?.made ?? 0, sold: (rows.get(g)?.sold ?? 0) + (v ?? 0) });
    }
  }
  if (!rows.size) return null;
  return (
    <Card flush style={styles.gapLg}>
      <View style={styles.insight}>
        <Text style={[type.bodySemi, { color: colors.primary }]}>ग्रुप के हिसाब से · By group</Text>
      </View>
      <View style={styles.listRow}>
        <Text style={[type.small, styles.flex]}>ग्रुप · Group</Text>
        <Text style={[type.small, styles.bCol]}>बिक्री · Sold</Text>
        <Text style={[type.small, styles.bCol]}>बना · Made</Text>
      </View>
      {[...rows.entries()]
        .sort((a, b) => b[1].made - a[1].made)
        .map(([g, v]) => (
          <View key={g}>
            <Hairline inset />
            <View style={styles.listRow}>
              <Text style={[type.body, styles.flex]}>{productGroupById(g)?.nameEn ?? g}</Text>
              <Text style={[type.small, styles.bCol]}>{groupIN(v.sold)}</Text>
              <Text style={[type.num, styles.bCol]}>{groupIN(v.made)}</Text>
            </View>
          </View>
        ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  chips: { gap: 8 },
  gap: { marginTop: 10 },
  gapLg: { marginTop: 16 },
  row: { flexDirection: 'row', gap: 16 },
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, marginLeft: 6 },
  insight: { backgroundColor: colors.sage, padding: 14 },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11 },
  bCol: { width: 90, textAlign: 'right' },
});
