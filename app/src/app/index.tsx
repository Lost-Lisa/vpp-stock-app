import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { StatusPill, stockState } from '../components/StockMeter';
import { Text } from '../components/Text';
import { HomeTrials, TodayCarousel } from '../components/TodayCarousel';
import { mouldTag, roundLabel, useModules, useTrials } from '../store/trials';
import { useMachines } from '../store/machines';
import { useHomeTargets } from '../store/targets';
import { VisitCount } from '../components/VisitCount';
import { Card, EmptyNote, FadeIn, Hairline, Label, Pair, SectionHeader } from '../components/ui';
import { groupIN, hiDateLong, rupee, timeLabel } from '../lib/format';
import { useAuth } from '../store/auth';
import { useWeather } from '../store/weather';
import { usePeriodTotals } from '../store/period';
import { useMood } from '../store/mood';
import { FestiveHat } from '../components/FestiveLayer';
import { useBi } from '../lib/lang';
import { colourById, PRODUCTS, visibleGroups } from '../store/catalog';
import { customers, isLow, producedToday, recentActivity, salesToday, stockOf, totalDues } from '../store/selectors';
import { useNow, useStore } from '../store/store';
import { PermKey } from '../store/types';
import { PhIconName } from '../theme/phIcons';
import { VIVID } from '../theme/design';
import { ColourArt, ProductArt, tint } from '../components/ProductArt';
import { ProductPhoto } from '../components/ProductPhoto';
import { VividHome } from '../components/vivid/VividHome';
import { colors, radius, shadow, type } from '../theme/tokens';
import { BRAND } from '../config/brand';

type QuickAction = 'production' | 'sale' | 'quicksale' | 'order' | 'payment' | 'expense';
const QUICK: { icon: PhIconName; hi: string; en: string; action: QuickAction; perm: PermKey; tint: string }[] = [
  { icon: 'factory', hi: 'उत्पादन जोड़ें', en: 'Add production', action: 'production', perm: 'production', tint: colors.tileGreen },
  { icon: 'shopping-cart', hi: 'बिक्री जोड़ें', en: 'Add sale', action: 'sale', perm: 'sales', tint: colors.tileOrange },
  { icon: 'basket', hi: 'तुरंत बिक्री', en: 'Quick sale', action: 'quicksale', perm: 'billing', tint: colors.tileOrange },
  { icon: 'clipboard-text', hi: 'ऑर्डर बुक करें', en: 'Book order', action: 'order', perm: 'orders', tint: colors.tileBlue },
  { icon: 'currency-inr', hi: 'भुगतान जोड़ें', en: 'Add payment', action: 'payment', perm: 'payments', tint: colors.tileBlue },
  { icon: 'receipt', hi: 'खर्च जोड़ें', en: 'Add expense', action: 'expense', perm: 'expenses', tint: colors.tileViolet },
];

/** Follows the phone's clock: morning 4–11, afternoon 12–16, evening 17–20, night otherwise. */
const greeting = (d: Date) => {
  const h = d.getHours();
  if (h >= 4 && h < 12) return 'सुप्रभात';
  if (h >= 12 && h < 17) return 'नमस्ते';
  if (h >= 17 && h < 21) return 'शुभ संध्या';
  return 'शुभ रात्रि';
};

export default function Home() {
  return VIVID ? <VividHome /> : <Dashboard />;
}

function Dashboard() {
  const { data } = useStore();
  const sheets = useSheets();
  const router = useRouter();
  const { can, member } = useAuth();
  const now = useNow();
  const money = can('seeMoney');
  const quick = QUICK.filter((q) => can(q.perm));
  const bi = useBi();

  const produced = producedToday(data, now).map(({ product, flow }) => ({
    key: product.id,
    name: bi(product.nameHi, product.nameEn),
    qty: flow.produced,
    half1: flow.byHalf[1],
    half2: flow.byHalf[2],
  }));
  const today = salesToday(data, now);
  const dues = totalDues(data);
  const debtors = customers(data).filter((c) => c.due > 0).slice(0, 3);
  const lowCount = PRODUCTS.filter((p) => isLow(data, p.id)).length;

  // Low-stock products first, then the rest.
  const stockRows = useMemo(() => {
    return [...PRODUCTS.filter((p) => isLow(data, p.id)), ...PRODUCTS.filter((p) => !isLow(data, p.id))];
  }, [data]);
  const activity = recentActivity(data, 5, money);
  const periods = usePeriodTotals(money);
  const weather = useWeather();
  const mood = useMood();
  const targets = useHomeTargets();

  const trialsOn = !!useModules().modules?.trials && can('trials') && !VIVID;
  const tr = useTrials(trialsOn);
  const { active: activeMachines } = useMachines();
  const homeTrials = useMemo<HomeTrials | undefined>(() => {
    if (!trialsOn || !tr.data) return undefined;
    const t = tr.data.trials;
    return {
      running: t.filter((x) => x.status === 'running').map((x) => ({ id: x.id, tag: mouldTag(x.mouldNo), name: x.mouldName, round: roundLabel(x.round), machine: x.machineName, party: x.party, since: x.startedAt ?? x.plannedStart })),
      machines: Math.max(activeMachines.length, 1),
      booked: t.filter((x) => x.status === 'booked').length,
      correction: tr.data.moulds.filter((m) => m.status === 'correction').length,
      unbilled: t.filter((x) => x.status === 'done' && !x.invoiceId).length,
    };
  }, [trialsOn, tr.data, activeMachines.length]);

  const onQuick = (a: QuickAction) => {
    if (a === 'sale') router.navigate('/sales');
    else if (a === 'order') router.push('/orders?tab=book');
    else if (a === 'production') sheets.open({ kind: 'production', mode: 'production' });
    else sheets.open({ kind: a });
  };

  return (
    <Screen
      header={
        <ScreenHeader
          heroColors={mood.colors}
          heroDecor={mood.greet ? undefined : mood.emoji}
          eyebrow={data.meta?.firmName || BRAND.name}
          title={`${greeting(now)}, ${(member?.name ?? '').split(' ')[0]}`}
          subtitle={`आज का हिसाब · ${hiDateLong(now)}`}
          right={
            <Pressable onPress={() => router.navigate('/more')} accessibilityRole="button" accessibilityLabel="Profile">
              <FestiveHat size={46}>
                <Avatar name={member?.name ?? ''} photo={member?.photo} size={46} />
              </FestiveHat>
            </Pressable>
          }
        >
          <View style={styles.moodRow}>
            {weather?.now ? (
              <Text style={[type.bodySemi, styles.moodText]} numberOfLines={1}>
                {`${mood.greet ? '' : `${mood.emoji} `}${Math.round(weather.now.tempC)}° ${bi(weather.now.text.hi, weather.now.text.en)}${weather.place ? ` · ${weather.place.split(',')[0]}` : ''}`}
              </Text>
            ) : null}
            {mood.greet ? <Text style={[type.bodySemi, styles.moodGreet]} numberOfLines={1}>{`${mood.emoji} ${bi(mood.greet.hi, mood.greet.en)}`}</Text> : null}
          </View>
          <TodayCarousel
            targets={targets}
            onOpen={(p) => (p === 'trials' ? router.push('/trials') : p === 'orders' ? router.push('/orders') : p === 'bags' ? router.push('/bags') : p === 'dues' ? router.push('/customers') : router.push({ pathname: '/reports', params: { kind: p } }))}
            periods={periods}
            trials={homeTrials}
            money={money}
            produced={produced}
            sales={money ? { total: today.total, received: today.received, orders: today.orders.length } : undefined}
            dues={money ? { amount: dues.amount, accounts: dues.accounts, top: debtors[0] ? { name: debtors[0].name, due: debtors[0].due } : undefined } : undefined}
          />
        </ScreenHeader>
      }
    >
      {quick.length ? (
        <>
          <View style={styles.sectionLine}>
            <SectionHeader hi="जल्दी दर्ज करें" en="Quick entry" />
          </View>
          <View style={styles.quickGrid}>
            {quick.map((q, i) => (
              <FadeIn key={q.action} delay={60 * i} style={styles.tileWrap}>
                <Pressable
                  onPress={() => onQuick(q.action)}
                  accessibilityRole="button"
                  accessibilityLabel={`${q.hi} ${q.en}`}
                  style={({ pressed }) => [styles.tile, VIVID && { backgroundColor: q.tint, borderColor: q.tint }, pressed && styles.pressed]}
                >
                  <View style={[styles.tileIcon, { backgroundColor: VIVID ? 'rgba(255,255,255,0.2)' : q.tint }]}>
                    <Icon name={q.icon} size={22} color={colors.white} />
                  </View>
                  <View style={styles.flex}>
                    <Pair hi={q.hi} en={q.en} hiStyle={[styles.tileLabel, VIVID && { color: colors.white }]} enStyle={VIVID ? { color: colors.cream85 } : undefined} />
                  </View>
                </Pressable>
              </FadeIn>
            ))}
          </View>
        </>
      ) : null}

      {lowCount > 0 ? (
        <Pressable onPress={() => router.navigate('/stock')} accessibilityRole="button" style={styles.alert}>
          <Icon name="warning" size={18} color="#a65a12" />
          <Text style={[type.bodySemi, styles.alertText]}>{`कम स्टॉक: ${lowCount} उत्पाद · ${lowCount} low on stock`}</Text>
          <Icon name="caret-right" size={16} color="#a65a12" />
        </Pressable>
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionLine}>
          <SectionHeader hi="स्टॉक सारांश" en="Stock now" />
        </View>
        {VIVID ? null : (
          <Card flush>
            {visibleGroups().map(({ group, products }, i) => {
              const total = products.reduce((n, p) => n + stockOf(data, p.id), 0);
              const low = products.filter((p) => isLow(data, p.id)).length;
              const top = products.reduce((b, p) => (stockOf(data, p.id) > stockOf(data, b.id) ? p : b), products[0]);
              return (
                <View key={group.id}>
                  {i > 0 ? <Hairline inset /> : null}
                  <Pressable onPress={() => router.navigate('/stock')} style={styles.stockRow} accessibilityRole="button" accessibilityLabel={`${group.nameEn} ${total}`}>
                    <View style={[styles.groupArt, { backgroundColor: tint(colourById(top?.colour)?.hex) }]}>
                      <ColourArt category={group.category} colour={top?.colour} size={44} />
                    </View>
                    <View style={styles.flex}>
                      <Text style={type.bodySemi} numberOfLines={1}>{`${group.nameHi} · ${group.nameEn}`}</Text>
                      <View style={styles.dotRow}>
                        {products.map((p) => {
                          const st = stockState(p.id, stockOf(data, p.id));
                          return <View key={p.id} style={[styles.cDot, { backgroundColor: colourById(p.colour)?.hex ?? colors.faint }, st !== 'ok' && { opacity: 0.35 }]} />;
                        })}
                        {low ? <Text style={[type.chip, { color: colors.warning }]}>{bi(`${low} कम`, `${low} low`)}</Text> : null}
                      </View>
                    </View>
                    <View style={styles.right}>
                      <Text style={type.midNum}>{groupIN(total)}</Text>
                      <Text style={type.small}>{products[0]?.unit ?? 'pcs'}</Text>
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </Card>
        )}
        {VIVID ? <Card flush>
          {stockRows.map((p, i) => {
            const qty = stockOf(data, p.id);
            return (
              <View key={p.id}>
                {i > 0 ? <Hairline inset /> : null}
                <Pressable onPress={() => router.navigate('/stock')} style={styles.stockRow} accessibilityRole="button">
                  {VIVID ? (
                    <View style={styles.artBox}>
                      <ProductArt productId={p.id} size={48} />
                    </View>
                  ) : (
                    <ProductPhoto productId={p.id} width={56} height={42} />
                  )}
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={1}>{`${p.nameHi} · ${p.nameEn}`}</Text>
                    <View style={styles.pillRow}>
                      <StatusPill state={stockState(p.id, qty)} />
                    </View>
                  </View>
                  <View style={styles.right}>
                    <Text style={type.midNum}>{groupIN(qty)}</Text>
                    <Text style={type.small}>{p.unit}</Text>
                  </View>
                </Pressable>
              </View>
            );
          })}
        </Card> : null}
      </View>

      {money ? (
        <View style={styles.section}>
          <View style={styles.sectionLine}>
            <SectionHeader hi="बकाया राशि" en={`Pending dues · ${rupee(dues.amount)}`} />
          </View>
          {debtors.length ? (
            <Card flush>
              {debtors.map((c, i) => (
                <View key={c.id}>
                  {i > 0 ? <Hairline inset /> : null}
                  <Pressable
                    disabled={!can('payments')}
                    onPress={() => sheets.open({ kind: 'payment', customer: c.name })}
                    accessibilityRole="button"
                    accessibilityLabel={`${c.name} dues`}
                    style={styles.stockRow}
                  >
                    <Avatar name={c.name} size={40} />
                    <View style={styles.flex}>
                      <Text style={type.bodySemi} numberOfLines={1}>{c.name}</Text>
                      <Text style={type.small}>{`कुल ${rupee(c.sales)} · मिला ${rupee(c.paid)}`}</Text>
                    </View>
                    <Text style={[type.midNum, { color: colors.destructive }]}>{rupee(c.due)}</Text>
                  </Pressable>
                </View>
              ))}
            </Card>
          ) : (
            <Card>
              <EmptyNote hi="कोई बकाया नहीं" en="No pending dues" />
            </Card>
          )}
        </View>
      ) : null}

      <View style={styles.section}>
        <View style={styles.sectionLine}>
          <SectionHeader hi="हाल की गतिविधि" en="Recent activity" />
        </View>
        <Card flush>
          {activity.length === 0 ? (
            <EmptyNote hi="अभी कोई गतिविधि नहीं" en="No activity yet" />
          ) : (
            activity.map((a, i) => {
              const sale = a.titleEn.startsWith('Sale');
              const out = a.titleEn === 'Rejected' || a.titleEn.startsWith('Expense');
              return (
                <View key={a.id}>
                  {i > 0 ? <Hairline inset /> : null}
                  <View style={styles.stockRow}>
                    <View style={[styles.actIcon, { backgroundColor: sale ? '#fbe8d6' : out ? '#efe9f6' : colors.sage }]}>
                      <Icon
                        name={sale ? 'arrow-up-right' : out ? 'arrow-down-left' : 'factory'}
                        size={18}
                        color={sale ? colors.tileOrange : out ? colors.tileViolet : colors.success}
                      />
                    </View>
                    <View style={styles.flex}>
                      <Text style={type.bodySemi} numberOfLines={1}>{`${a.titleHi} · ${a.titleEn}`}</Text>
                      <Text style={type.small} numberOfLines={2}>{a.detail}</Text>
                    </View>
                    <Label>{timeLabel(new Date(a.at))}</Label>
                  </View>
                </View>
              );
            })
          )}
        </Card>
      </View>
      <VisitCount />
    </Screen>
  );
}

const styles = StyleSheet.create({
  groupArt: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  dotRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginTop: 4 },
  cDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  moodRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -6, marginBottom: 14, paddingRight: 36, flexWrap: 'wrap' },
  moodText: { color: colors.cream },
  moodGreet: { color: colors.lime },
  flex: { flex: 1, minWidth: 0 },
  right: { alignItems: 'flex-end' },
  section: { marginTop: 28 },
  sectionLine: { marginBottom: 12 },
  pressed: { opacity: 0.85, transform: [{ scale: 0.98 }] },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tileWrap: { width: '47%', flexGrow: 1 },
  tile: {
    minHeight: 86,
    padding: 14,
    gap: 12,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow,
  },
  tileIcon: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { ...type.bodyBold, fontSize: 14, lineHeight: 21 },
  alert: {
    marginTop: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fdf1e4',
    borderWidth: 1,
    borderColor: '#f5d6b4',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  alertText: { flex: 1, color: '#a65a12', fontSize: 14 },
  stockRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  prodIcon: { width: 42, height: 42, borderRadius: 14, backgroundColor: colors.sage, alignItems: 'center', justifyContent: 'center' },
  pillRow: { flexDirection: 'row', marginTop: 4 },
  artBox: { width: 58, height: 58, borderRadius: 14, backgroundColor: '#f1efe4', alignItems: 'center', justifyContent: 'center' },
  actIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
