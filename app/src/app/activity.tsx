import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { TextField } from '../components/Fields';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, Hairline, Label, SkeletonCard } from '../components/ui';
import { groupIN, hiDateShort, rupee, timeLabel } from '../lib/format';
import { useAuth } from '../store/auth';
import { categoryLabel, productById, REJECT_REASONS } from '../store/catalog';
import { useStore } from '../store/store';
import { colors, type } from '../theme/tokens';

type Range = 'today' | '7d' | 'month' | 'custom';
interface Row {
  id: string;
  at: string;
  title: string;
  sub: string;
  amount: string;
  tone: string;
  icon: 'factory' | 'arrow-up-right' | 'arrow-down-left' | 'currency-inr' | 'receipt' | 'cube';
}
const PAGE = 25;
const pad = (n: number) => String(n).padStart(2, '0');
const dayStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Everything recorded in a date range (only that range is fetched, 25 of each kind at a time). */
export default function ActivityScreen() {
  const { range, data } = useStore();
  const { can } = useAuth();
  const [mode, setMode] = useState<Range>('7d');
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return dayStr(d);
  });
  const [to, setTo] = useState(() => dayStr(new Date()));
  const [limit, setLimit] = useState(PAGE);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [more, setMore] = useState(false);

  const pick = (m: Range) => {
    setMode(m);
    setLimit(PAGE);
    const now = new Date();
    if (m === 'today') {
      setFrom(dayStr(now));
      setTo(dayStr(now));
    } else if (m === '7d') {
      const d = new Date(now);
      d.setDate(now.getDate() - 6);
      setFrom(dayStr(d));
      setTo(dayStr(now));
    } else if (m === 'month') {
      setFrom(dayStr(new Date(now.getFullYear(), now.getMonth(), 1)));
      setTo(dayStr(now));
    }
  };

  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
  const partner = useMemo(() => Object.fromEntries(data.partners.map((p) => [p.id, p.nameHi])), [data.partners]);

  useEffect(() => {
    if (!valid) return;
    let alive = true;
    setRows(null);
    const [fy, fm, fd] = from.split('-').map(Number);
    const [ty, tm, td] = to.split('-').map(Number);
    range(new Date(fy, fm - 1, fd).toISOString(), new Date(ty, tm - 1, td + 1).toISOString(), limit)
      .then((r) => {
        if (!alive) return;
        const out: Row[] = [];
        for (const m of r.movements) {
          const p = productById(m.productId);
          if (m.type === 'sale') continue; // shown via the sale itself
          const rej = m.type === 'rejection' || m.type === 'breakage';
          out.push({
            id: m.id,
            at: m.at,
            title: m.type === 'production' ? `उत्पादन · ${p.nameHi}` : rej ? `रिजेक्ट · ${p.nameHi}` : `स्टॉक जोड़ा · ${p.nameHi}`,
            sub: [m.forName ?? m.byName, rej ? REJECT_REASONS.find((x) => x.id === m.reason)?.label : null, m.note].filter(Boolean).join(' · '),
            amount: `${rej ? '−' : '+'}${groupIN(m.qty)}`,
            tone: rej ? colors.destructive : colors.success,
            icon: m.type === 'production' ? 'factory' : 'cube',
          });
        }
        for (const s of r.sales)
          out.push({ id: s.id, at: s.at, title: `बिक्री · ${s.customer}`, sub: `${groupIN(s.qty)} ${productById(s.productId).nameHi} · ${s.byName}`, amount: rupee(s.total), tone: colors.tileOrange, icon: 'arrow-up-right' });
        for (const p of r.payments)
          out.push({ id: p.id, at: p.at, title: `भुगतान · ${p.customer}`, sub: `${p.mode.toUpperCase()} · ${p.byName}`, amount: rupee(p.amount), tone: colors.tileBlue, icon: 'currency-inr' });
        for (const e of r.expenses)
          out.push({ id: e.id, at: e.at, title: `खर्च · ${categoryLabel(e.category).hi}`, sub: `${e.paidBy === 'other' ? `${e.paidByName ?? 'अन्य'} (बाहर से)` : partner[e.paidBy] ?? ''}${e.note ? ` · ${e.note}` : ''}`, amount: rupee(e.amount), tone: colors.tileViolet, icon: 'receipt' });
        out.sort((a, b) => b.at.localeCompare(a.at));
        setMore([r.movements, r.sales, r.payments, r.expenses].some((l) => l.length >= limit));
        setRows(out);
      })
      .catch(() => alive && setRows([]));
    return () => {
      alive = false;
    };
  }, [from, to, limit, valid, range, partner]);

  let lastDay = '';
  return (
    <Screen header={<ScreenHeader back eyebrow="गतिविधि · Activity" title="हाल की गतिविधि" subtitle="तारीख चुनें · pick a date range" />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip label="आज · Today" tone={mode === 'today' ? 'ok' : 'neutral'} onPress={() => pick('today')} />
        <Chip label="7 दिन · 7 days" tone={mode === '7d' ? 'ok' : 'neutral'} onPress={() => pick('7d')} />
        <Chip label="यह महीना · This month" tone={mode === 'month' ? 'ok' : 'neutral'} onPress={() => pick('month')} />
        <Chip label="अपनी तारीख · Custom" tone={mode === 'custom' ? 'ok' : 'neutral'} onPress={() => pick('custom')} />
      </ScrollView>
      {mode === 'custom' ? (
        <View style={styles.dates}>
          <View style={styles.flex}>
            <TextField label="से · From" value={from} onChangeText={(t) => { setFrom(t); setLimit(PAGE); }} placeholder="2026-12-01" />
          </View>
          <View style={styles.flex}>
            <TextField label="तक · To" value={to} onChangeText={(t) => { setTo(t); setLimit(PAGE); }} placeholder="2026-12-31" />
          </View>
        </View>
      ) : null}
      {!valid ? <Text style={[type.small, { color: colors.destructive }]}>तारीख YYYY-MM-DD में · Use YYYY-MM-DD, From ≤ To</Text> : null}
      {!can('seeMoney') ? <Label style={styles.gap}>पैसों वाली एंट्री आपको नहीं दिखती · Money entries are hidden for your role</Label> : null}
      {rows === null ? (
        <SkeletonCard lines={3} />
      ) : rows.length === 0 ? (
        <Card style={styles.gap}>
          <EmptyNote hi="इन तारीखों में कुछ नहीं" en="Nothing in these dates" />
        </Card>
      ) : (
        <Card flush style={styles.gap}>
          {rows.map((r, i) => {
            const day = hiDateShort(new Date(r.at));
            const header = day !== lastDay;
            lastDay = day;
            return (
              <View key={r.id}>
                {header ? (
                  <View style={styles.dayHead}>
                    <Label>{day}</Label>
                  </View>
                ) : i > 0 ? (
                  <Hairline inset />
                ) : null}
                <View style={styles.row}>
                  <View style={[styles.icon, { backgroundColor: `${r.tone}22` }]}>
                    <Icon name={r.icon} size={18} color={r.tone} />
                  </View>
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={1}>{r.title}</Text>
                    <Text style={type.small} numberOfLines={1}>{`${timeLabel(new Date(r.at))} · ${r.sub}`}</Text>
                  </View>
                  <Text style={[type.num, { color: r.tone }]}>{r.amount}</Text>
                </View>
              </View>
            );
          })}
        </Card>
      )}
      {more ? <Button variant="secondary" hi="और दिखाएँ" en="Load more" onPress={() => setLimit((l) => l + PAGE)} style={styles.gap} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  chips: { gap: 8 },
  gap: { marginTop: 12 },
  dates: { flexDirection: 'row', gap: 12, marginTop: 12 },
  dayHead: { backgroundColor: colors.muted, paddingHorizontal: 16, paddingVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  icon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
