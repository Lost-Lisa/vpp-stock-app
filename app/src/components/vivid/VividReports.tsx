import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { groupIN, rupee, timeLabel } from '../../lib/format';
import { MoneyBucket, StockBucket, sumMap } from '../../store/aggregates';
import { useAuth } from '../../store/auth';
import { categoryLabel, productById } from '../../store/catalog';
import { totalDues } from '../../store/selectors';
import { Grain, useStore } from '../../store/store';
import { type } from '../../theme/tokens';
import { Icon } from '../Icon';
import { LineChart, LinePoint } from '../LineChart';
import { Screen } from '../Screen';
import { Text } from '../Text';
import { FadeIn, Skeleton } from '../ui';
import { BandButton, V, VBand } from './VBand';

type Period = '7' | '30' | 'month' | 'year';
const PERIODS: { id: Period; label: string; grain: Grain }[] = [
  { id: '7', label: '7 दिन', grain: 'daily' },
  { id: '30', label: '30 दिन', grain: 'last30' },
  { id: 'month', label: 'माह', grain: 'monthly' },
  { id: 'year', label: 'वर्ष', grain: 'yearly' },
];
const MON = ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];
const pad = (n: number) => String(n).padStart(2, '0');
const dkey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function VividReports() {
  const router = useRouter();
  const { data, series } = useStore();
  const { can } = useAuth();
  const money = can('seeMoney');
  const [period, setPeriod] = useState<Period>('7');
  const [docs, setDocs] = useState<Record<string, StockBucket> | null>(null);
  const grain = PERIODS.find((p) => p.id === period)!.grain;

  useEffect(() => {
    let alive = true;
    setDocs(null);
    series('stock', grain)
      .then((l) => alive && setDocs(Object.fromEntries(l.map((b) => [b.day, b as StockBucket]))))
      .catch(() => alive && setDocs({}));
    return () => {
      alive = false;
    };
  }, [grain, series]);

  const points: LinePoint[] = useMemo(() => {
    if (!docs) return [];
    const now = new Date();
    const pick = (k: string) => ({ a: sumMap(docs[k]?.sold), b: sumMap(docs[k]?.produced) });
    if (period === '7' || period === '30') {
      const n = period === '7' ? 7 : 30;
      return Array.from({ length: n }, (_, i) => {
        const d = new Date(now);
        d.setDate(now.getDate() - (n - 1 - i));
        return { label: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, ...pick(dkey(d)) };
      });
    }
    if (period === 'month')
      return Array.from({ length: 12 }, (_, i) => {
        const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
        return { label: MON[d.getMonth()], ...pick(`${d.getFullYear()}-${pad(d.getMonth() + 1)}`) };
      });
    return Array.from({ length: 5 }, (_, i) => {
      const y = now.getFullYear() - (4 - i);
      let a = 0;
      let b = 0;
      for (let m = 1; m <= 12; m++) {
        const v = pick(`${y}-${pad(m)}`);
        a += v.a;
        b += v.b;
      }
      return { label: String(y), a, b };
    });
  }, [docs, period]);

  const dues = totalDues(data);
  const tx = useMemo(() => {
    const out: { id: string; at: string; title: string; amount: number; kind: 'sale' | 'pay' | 'exp' }[] = [];
    for (const s of data.sales) out.push({ id: s.id, at: s.at, title: `बिक्री - ${productById(s.productId).nameEn}`, amount: s.total, kind: 'sale' });
    for (const p of data.payments) out.push({ id: p.id, at: p.at, title: `प्राप्ति - ${p.mode === 'cash' ? 'Cash' : p.mode.toUpperCase()}`, amount: p.amount, kind: 'pay' });
    for (const e of data.expenses) out.push({ id: e.id, at: e.at, title: `खर्च - ${categoryLabel(e.category).en}`, amount: e.amount, kind: 'exp' });
    return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  }, [data.sales, data.payments, data.expenses]);

  const look = { sale: { icon: 'shopping-cart' as const }, pay: { icon: 'money' as const }, exp: { icon: 'receipt' as const } };

  return (
    <Screen
      header={
        <VBand
          title="रिपोर्ट्स और खाता"
          right={<BandButton icon="calendar-blank" label="Detailed reports" onPress={() => router.push({ pathname: '/reports', params: { detail: '1' } })} />}
        />
      }
    >
      <View style={styles.periods}>
        {PERIODS.map((p) => (
          <Pressable key={p.id} onPress={() => setPeriod(p.id)} accessibilityRole="button" accessibilityState={{ selected: p.id === period }} style={[styles.period, p.id === period && styles.periodOn]}>
            <Text style={[styles.periodText, p.id === period && { color: V.ink }]}>{p.label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.chartHead}>
          <Text style={[styles.cardTitle, styles.flex]}>बिक्री और उत्पादन</Text>
          <View style={[styles.dot, { backgroundColor: V.green }]} />
          <Text style={type.small}>बिक्री</Text>
          <View style={[styles.dot, { backgroundColor: V.gold }]} />
          <Text style={type.small}>उत्पादन</Text>
        </View>
        {docs === null ? (
          <Skeleton height={190} radius={8} />
        ) : (
          <FadeIn>
            <LineChart points={points} height={190} labelsEvery={period === '30' ? 5 : 1} />
            <Text style={[type.small, styles.totals]}>{`बिक्री ${groupIN(points.reduce((s, p) => s + p.a, 0))} pcs, उत्पादन ${groupIN(points.reduce((s, p) => s + (p.b ?? 0), 0))} pcs`}</Text>
          </FadeIn>
        )}
      </View>

      {money ? (
        <Pressable onPress={() => router.push('/customers')} accessibilityRole="button" accessibilityLabel="Pending dues" style={({ pressed }) => [styles.card, styles.dues, pressed && { backgroundColor: V.bg }]}>
          <View style={styles.flex}>
            <Text style={styles.label}>बकाया राशि</Text>
            <Text style={styles.duesAmt} numberOfLines={1} adjustsFontSizeToFit>{rupee(dues.amount)}</Text>
            <Text style={type.small}>ग्राहकों से लेना बाकी</Text>
          </View>
          <Icon name="caret-right" size={18} color={V.ink3} />
        </Pressable>
      ) : null}

      {money ? (
        <>
          <View style={styles.txHead}>
            <Text style={[styles.cardTitle, styles.flex]}>हाल के लेन-देन</Text>
            <Pressable onPress={() => router.push('/activity')} accessibilityRole="link" style={styles.seeAll}>
              <Text style={styles.seeAllText}>सभी देखें</Text>
              <Icon name="arrow-right" size={14} color={V.green} />
            </Pressable>
          </View>
          <View style={[styles.card, styles.txCard]}>
            {tx.length === 0 ? (
              <Text style={[type.small, { paddingVertical: 12 }]}>अभी कोई लेन-देन नहीं · No transactions yet</Text>
            ) : (
              tx.map((t, i) => (
                <View key={t.id} style={[styles.txRow, i > 0 && styles.txBorder]}>
                  <View style={styles.txIcon}>
                    <Icon name={look[t.kind].icon} size={16} color={V.ink2} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={1}>{t.title}</Text>
                    <Text style={type.small}>{`${new Date(t.at).getDate()} ${MON[new Date(t.at).getMonth()]} ${new Date(t.at).getFullYear()}, ${timeLabel(new Date(t.at))}`}</Text>
                  </View>
                  <Text style={[type.num, t.kind === 'exp' && { color: V.ink2 }]}>{`${t.kind === 'exp' ? '−' : ''}${rupee(t.amount)}`}</Text>
                </View>
              ))
            )}
          </View>
        </>
      ) : null}

      <Pressable onPress={() => router.push({ pathname: '/reports', params: { detail: '1' } })} accessibilityRole="link" style={styles.more}>
        <Text style={styles.seeAllText}>विस्तृत रिपोर्ट: उत्पादन, बिक्री, भुगतान, खर्च</Text>
        <Icon name="arrow-right" size={14} color={V.green} />
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  periods: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 10, backgroundColor: V.line, marginBottom: 12 },
  period: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 32, borderRadius: 6 },
  periodOn: { backgroundColor: V.card, boxShadow: '0 1px 2px rgba(31,36,33,0.08)' },
  periodText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: V.ink2 },
  card: { backgroundColor: V.card, borderRadius: 14, borderWidth: 1, borderColor: V.line, padding: 16 },
  cardTitle: { color: V.ink, fontSize: 16, lineHeight: 24, fontWeight: '600' },
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  dot: { width: 8, height: 8, borderRadius: 4, marginLeft: 8 },
  totals: { marginTop: 8 },
  label: { color: V.ink2, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  dues: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  duesAmt: { color: V.ink, fontSize: 28, lineHeight: 38, fontWeight: '600', fontVariant: ['tabular-nums'], marginVertical: 2 },
  txHead: { flexDirection: 'row', alignItems: 'center', marginTop: 24, marginBottom: 8 },
  txCard: { paddingVertical: 0 },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  seeAllText: { color: V.green, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  txBorder: { borderTopWidth: 1, borderTopColor: V.line },
  txIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: V.bg, alignItems: 'center', justifyContent: 'center' },
  more: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center', marginTop: 16, minHeight: 44 },
});
