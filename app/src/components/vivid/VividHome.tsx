import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { groupIN, isSameDay, rupee } from '../../lib/format';
import { useAuth } from '../../store/auth';
import { PRODUCTS } from '../../store/catalog';
import { isLow, producedToday, salesToday, saleTotal, stockOf } from '../../store/selectors';
import { useNow, useStore } from '../../store/store';
import { PermKey } from '../../store/types';
import { PhIconName } from '../../theme/phIcons';
import { colors } from '../../theme/tokens';
import { Icon } from '../Icon';
import { LineChart } from '../LineChart';
import { Screen } from '../Screen';
import { useSheets } from '../sheets/SheetHost';
import { Text } from '../Text';
import { FadeIn } from '../ui';
import { BrickMeter } from './BrickMeter';
import { BandButton, V, VBand } from './VBand';
import { BRAND } from '../../config/brand';

const DAYS_HI = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
const MONTHS_HI = ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'];

type QuickAction = 'production' | 'sale' | 'payment' | 'expense';
const QUICK: { icon: PhIconName; hi: string; en: string; action: QuickAction; perm: PermKey }[] = [
  { icon: 'factory', hi: 'उत्पादन जोड़ें', en: 'Add production', action: 'production', perm: 'production' },
  { icon: 'shopping-cart', hi: 'बिक्री जोड़ें', en: 'Add sale', action: 'sale', perm: 'sales' },
  { icon: 'currency-inr', hi: 'भुगतान जोड़ें', en: 'Add payment', action: 'payment', perm: 'payments' },
  { icon: 'receipt', hi: 'खर्च जोड़ें', en: 'Add expense', action: 'expense', perm: 'expenses' },
];

function Card({ children, style, onPress, label }: { children: React.ReactNode; style?: object; onPress?: () => void; label?: string }) {
  if (!onPress) return <View style={[styles.card, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.card, style, pressed && styles.pressed]}>
      {children}
    </Pressable>
  );
}

export function VividHome() {
  const { data } = useStore();
  const { can, member } = useAuth();
  const router = useRouter();
  const sheets = useSheets();
  const now = useNow();
  const money = can('seeMoney');
  const today = salesToday(data, now);
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const yesterday = data.sales.filter((s) => isSameDay(new Date(s.at), y)).reduce((s, x) => s + saleTotal(x), 0);
  const change = yesterday > 0 ? Math.round(((today.total - yesterday) / yesterday) * 100) : null;
  const produced = producedToday(data, now);
  const producedTotal = produced.reduce((s, p) => s + p.flow.produced, 0);
  const half1 = produced.reduce((s, p) => s + p.flow.byHalf[1], 0);
  const totalStock = PRODUCTS.reduce((s, p) => s + Math.max(0, stockOf(data, p.id)), 0);
  const low = PRODUCTS.filter((p) => isLow(data, p.id)).length;
  const quick = QUICK.filter((q) => can(q.perm));

  // last 7 days: pieces sold vs produced (from the recent entries already on the phone)
  const points = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (6 - i));
    let sold = 0;
    let made = 0;
    for (const m of data.movements) {
      if (!isSameDay(new Date(m.at), d)) continue;
      if (m.type === 'sale') sold += m.qty;
      else if (m.type === 'production') made += m.qty;
    }
    return { label: `${d.getDate()}/${d.getMonth() + 1}`, a: sold, b: made };
  });

  const onQuick = (a: QuickAction) => {
    if (a === 'sale') router.navigate('/sales');
    else if (a === 'production') sheets.open({ kind: 'production', mode: 'production' });
    else sheets.open({ kind: a });
  };

  const dateLine = `${DAYS_HI[now.getDay()]}, ${now.getDate()} ${MONTHS_HI[now.getMonth()]} ${now.getFullYear()}`;

  return (
    <Screen
      header={
        <VBand
          title={data.meta?.firmName || BRAND.name}
          sub={member?.name ? `${dateLine} · ${member.name}` : dateLine}
          right={<BandButton icon="bell" label="Activity" onPress={() => router.push('/activity')} />}
        />
      }
    >
      <FadeIn>
        {money ? (
          <>
            <Card style={styles.hero} label="Today's sales" onPress={() => router.push({ pathname: '/reports', params: { kind: 'sales', detail: '1' } })}>
              <Text style={styles.label}>आज की बिक्री</Text>
              <Text style={styles.bigNum} numberOfLines={1} adjustsFontSizeToFit>{rupee(today.total)}</Text>
              <Text style={styles.meta}>
                {change !== null ? (
                  <Text style={{ color: change >= 0 ? V.green : V.red }}>{`${change >= 0 ? '+' : ''}${change}% `}</Text>
                ) : null}
                {change !== null ? 'कल से तुलना में' : `${today.orders.length} ऑर्डर आज`}
              </Text>
            </Card>
            <View style={styles.twoRow}>
              <Card style={styles.mini} label="Received today" onPress={() => router.push({ pathname: '/reports', params: { kind: 'payments', detail: '1' } })}>
                <Text style={styles.label}>आज प्राप्त</Text>
                <Text style={styles.midNum} numberOfLines={1} adjustsFontSizeToFit>{rupee(today.received)}</Text>
              </Card>
              <Card style={styles.mini} label="Orders today" onPress={() => router.navigate('/sales')}>
                <Text style={styles.label}>आज के ऑर्डर</Text>
                <Text style={styles.midNum}>{String(today.orders.length)}</Text>
              </Card>
            </View>
          </>
        ) : (
          <Card style={styles.hero} label="Today's production" onPress={() => router.push({ pathname: '/reports', params: { kind: 'production', detail: '1' } })}>
            <Text style={styles.label}>आज का उत्पादन</Text>
            <Text style={styles.bigNum}>{`${groupIN(producedTotal)} pcs`}</Text>
            <Text style={styles.meta}>{`पहला हाफ़ ${groupIN(half1)} · दूसरा हाफ़ ${groupIN(producedTotal - half1)}`}</Text>
          </Card>
        )}

        <Card style={styles.chartCard} label="Sales and production, 7 days" onPress={() => router.push({ pathname: '/reports', params: { kind: 'production', detail: '1' } })}>
          <View style={styles.chartHead}>
            <Text style={[styles.cardTitle, styles.flex]}>बिक्री और उत्पादन, 7 दिन</Text>
            <View style={[styles.dot, { backgroundColor: V.green }]} />
            <Text style={styles.legend}>बिक्री</Text>
            <View style={[styles.dot, { backgroundColor: V.gold }]} />
            <Text style={styles.legend}>उत्पादन</Text>
          </View>
          <LineChart points={points} height={160} />
        </Card>

        {quick.length ? (
          <View style={styles.grid}>
            {quick.map((q) => {
              const main = q.action === 'sale';
              return (
                <Pressable
                  key={q.action}
                  onPress={() => onQuick(q.action)}
                  accessibilityRole="button"
                  accessibilityLabel={`${q.hi} ${q.en}`}
                  style={({ pressed }) => [styles.action, main && styles.actionMain, pressed && (main ? styles.actionMainPressed : styles.pressed)]}
                >
                  <Icon name={q.icon} size={18} color={main ? colors.cream : V.ink2} />
                  <Text style={[styles.actionText, main && { color: colors.cream }]} numberOfLines={1}>{q.hi}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <View style={styles.stockHead}>
          <Text style={[styles.cardTitle, styles.flex]}>स्टॉक</Text>
          <Text style={styles.legend}>{low > 0 ? `${low} आइटम कम` : `कुल ${groupIN(totalStock)} pcs`}</Text>
        </View>
        <Card style={styles.stockCard} label="Open stock" onPress={() => router.navigate('/stock')}>
          {PRODUCTS.map((p, i) => {
            const qty = stockOf(data, p.id);
            return (
              <View key={p.id} style={[styles.stockRow, i > 0 && styles.rowLine]}>
                <Text style={[styles.stockName, styles.flex]} numberOfLines={1}>{p.nameEn}</Text>
                <BrickMeter qty={qty} lowAt={p.lowStockAt} />
                <Text style={styles.stockQty} numberOfLines={1}>{groupIN(qty)}</Text>
              </View>
            );
          })}
        </Card>
      </FadeIn>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { backgroundColor: V.bg },
  card: { backgroundColor: V.card, borderRadius: 14, borderWidth: 1, borderColor: V.line, padding: 16 },
  hero: { paddingVertical: 20 },
  label: { color: V.ink2, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  bigNum: { color: V.ink, fontSize: 36, lineHeight: 46, fontWeight: '600', fontVariant: ['tabular-nums'], marginTop: 4 },
  meta: { color: V.ink2, fontSize: 13, lineHeight: 18, marginTop: 4 },
  twoRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
  mini: { flex: 1 },
  midNum: { color: V.ink, fontSize: 22, lineHeight: 30, fontWeight: '600', fontVariant: ['tabular-nums'], marginTop: 4 },
  chartCard: { marginTop: 12 },
  chartHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  cardTitle: { color: V.ink, fontSize: 16, lineHeight: 24, fontWeight: '600' },
  legend: { color: V.ink2, fontSize: 12, lineHeight: 16 },
  dot: { width: 8, height: 8, borderRadius: 4, marginLeft: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 24 },
  action: { width: '48%', flexGrow: 1, height: 48, borderRadius: 10, borderWidth: 1, borderColor: V.line, backgroundColor: V.card, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  actionMain: { backgroundColor: V.green, borderColor: V.green },
  actionMainPressed: { backgroundColor: V.greenDark },
  actionText: { color: V.ink, fontSize: 15, lineHeight: 22, fontWeight: '500', flexShrink: 1 },
  stockHead: { flexDirection: 'row', alignItems: 'center', marginTop: 24, marginBottom: 8 },
  stockCard: { paddingVertical: 4 },
  stockRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  rowLine: { borderTopWidth: 1, borderTopColor: V.line },
  stockName: { color: V.ink, fontSize: 14, lineHeight: 20 },
  stockQty: { width: 64, textAlign: 'right', color: V.ink, fontSize: 14, lineHeight: 20, fontWeight: '500', fontVariant: ['tabular-nums'] },
});
