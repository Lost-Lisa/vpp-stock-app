import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, ScrollViewInstance, StyleSheet, View } from 'react-native';
import { groupIN, rupee, rupeeShort } from '../lib/format';
import { useBi, useLang } from '../lib/lang';
import { timeLabel } from '../lib/format';
import { PeriodTotals } from '../store/period';
import { colourById, productById } from '../store/catalog';
import { HomeTargets } from '../store/targets';
import { colors, radius, type } from '../theme/tokens';
import { VIVID } from '../theme/design';
import { Text } from './Text';
import { Label } from './ui';

export interface ProducedRow {
  key: string;
  name: string;
  qty: number;
  half1: number;
  half2: number;
}

interface Props {
  onOpen?: (page: 'production' | 'sales' | 'dues' | 'orders' | 'bags' | 'trials') => void;
  /** classic: first slide with open orders, today's targets and pieces not in bags */
  targets?: HomeTargets;
  produced: ProducedRow[];
  sales?: { total: number; received: number; orders: number };
  dues?: { amount: number; accounts: number; top?: { name: string; due: number } };
  /** this week / this month totals (null while loading) */
  periods?: { week: PeriodTotals; month: PeriodTotals } | null;
  money?: boolean;
  /** classic + trials turned on: what runs on the machines now */
  trials?: HomeTrials;
}

export interface HomeTrials {
  running: { id: string; tag: string; name: string; round: string; machine: string; party: string; since: string }[];
  machines: number;
  booked: number;
  correction: number;
  unbilled: number;
}

// Slides on its own until the person moves it (swipe with finger, mouse drag, trackpad, or a dot).
// After that it never moves by itself again while the app is open, even after leaving Home.
const AUTO_MS = 12000;
let userSlid = false;
const SWIPE_PX = 40;

/** Today at a glance: business (production + sales + dues) → week/month. Swipe, tap the dots, or let it slide. */
export function TodayCarousel({ produced, sales, dues, periods, money, onOpen, targets, trials }: Props) {
  const { tr } = useLang();
  const bi = useBi();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const ref = useRef<ScrollViewInstance>(null);
  /** when the carousel last scrolled itself, so its own scroll is not taken for a swipe */
  const autoAt = useRef(0);
  const lead = !VIVID && !!targets && (targets.seesOrders || targets.looseTotal > 0);
  const pages = (lead ? 1 : 0) + (trials ? 1 : 0) + 1 + (periods ? 1 : 0);

  const goTo = (i: number, animated = true) => {
    setIndex(i);
    ref.current?.scrollTo({ x: i * width, animated });
  };

  useEffect(() => {
    if (pages < 2 || !width) return;
    const t = setInterval(() => {
      if (userSlid) return clearInterval(t);
      setIndex((i) => {
        const next = (i + 1) % pages;
        autoAt.current = Date.now();
        ref.current?.scrollTo({ x: next * width, animated: true });
        return next;
      });
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [pages, width]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  };
  const touch = () => {
    userSlid = true;
  };
  // any scroll the carousel did not start itself is the person sliding it (finger, trackpad)
  // (resizing or loading lands exactly on a page; a swipe passes between pages)
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width || userSlid || Date.now() - autoAt.current < 1200) return;
    const x = e.nativeEvent.contentOffset.x;
    const off = Math.abs(x - Math.round(x / width) * width);
    if (off > 4) touch();
  };

  // Web: drag with the mouse to swipe (fingers and trackpads already scroll it). A drag is not a tap.
  const draggedAt = useRef(0);
  const open = (page: 'production' | 'sales' | 'dues' | 'orders' | 'bags' | 'trials') => {
    if (Date.now() - draggedAt.current < 400) return;
    onOpen?.(page);
  };
  const indexRef = useRef(index);
  indexRef.current = index;
  useEffect(() => {
    if (Platform.OS !== 'web' || !width || pages < 2) return;
    const r = ref.current as unknown as { getScrollableNode?: () => HTMLElement | null } & Partial<HTMLElement>;
    const node: HTMLElement | null | undefined = r?.getScrollableNode?.() ?? (typeof r?.addEventListener === 'function' ? (r as HTMLElement) : null);
    if (!node) return;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let startX = 0;
    let startLeft = 0;
    let down = false;
    let moved = false;
    const snap = node.style.scrollSnapType;
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      down = true;
      moved = false;
      startX = e.clientX;
      startLeft = node.scrollLeft;
    };
    const onMove = (e: PointerEvent) => {
      if (!down) return;
      const dx = e.clientX - startX;
      if (!moved && Math.abs(dx) > 6) {
        moved = true;
        node.style.scrollSnapType = 'none'; // follow the mouse smoothly while dragging
        node.style.cursor = 'grabbing';
        touch();
      }
      if (moved) node.scrollLeft = startLeft - dx;
    };
    const onUp = (e: PointerEvent) => {
      if (!down) return;
      down = false;
      node.style.cursor = '';
      if (!moved) return;
      draggedAt.current = Date.now();
      touch();
      const dx = e.clientX - startX;
      const cur = indexRef.current;
      const next = dx < -SWIPE_PX ? Math.min(pages - 1, cur + 1) : dx > SWIPE_PX ? Math.max(0, cur - 1) : cur;
      setIndex(next);
      node.scrollTo({ left: next * width, behavior: 'smooth' });
      // put snapping back only after the glide ends, or it would jump back to the old page
      clearTimeout(settle);
      settle = setTimeout(() => {
        node.style.scrollSnapType = snap;
        node.scrollLeft = next * width;
      }, 600);
    };
    const noDrag = (e: Event) => e.preventDefault(); // stop the browser dragging images/text instead
    node.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    node.addEventListener('dragstart', noDrag);
    node.style.cursor = 'grab';
    return () => {
      node.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      node.removeEventListener('dragstart', noDrag);
      clearTimeout(settle);
    };
  }, [width, pages]);
  const total = produced.reduce((s, r) => s + r.qty, 0);

  return (
    <View style={[styles.card, VIVID && styles.cardVivid]} onLayout={onLayout}>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onEnd}
        onScrollEndDrag={onEnd}
        onScrollBeginDrag={touch}
        onScroll={onScroll}
        scrollEventThrottle={32}
      >
        {lead && targets ? (
          <View style={[styles.page, { width }]}>
            <TargetsPage t={targets} open={open} />
          </View>
        ) : null}
        {trials ? (
          <Pressable onPress={() => open('trials')} style={[styles.page, { width }]} accessibilityRole="button" accessibilityLabel="Trials now">
            <TrialsPage t={trials} />
          </Pressable>
        ) : null}
        <View style={[styles.page, { width }]}>
          <Pressable onPress={() => open('production')} accessibilityRole="button" accessibilityLabel={tr('आज उत्पादन · Today produced')}>
            <Label style={styles.lbl}>आज उत्पादन · Produced today</Label>
            <View style={styles.row}>
              <Text style={[type.bigNum, styles.green]}>{groupIN(total)}</Text>
              <View style={styles.flex}>
                {produced.length === 0 ? (
                  <Text style={[type.small, styles.muted]}>अभी कोई उत्पादन नहीं · Nothing produced yet</Text>
                ) : (
                  produced.slice(0, 2).map((r) => (
                    <Text key={r.key} style={[type.small, styles.muted]} numberOfLines={1}>{`${r.name}  ${groupIN(r.qty)}`}</Text>
                  ))
                )}
                {produced.length > 2 ? <Text style={[type.small, styles.muted]}>{bi(`+${produced.length - 2} और`, `+${produced.length - 2} more`)}</Text> : null}
              </View>
            </View>
          </Pressable>
          {sales || dues ? <View style={styles.rule} /> : null}
          <View style={styles.twoCol}>
            {sales ? (
              <Pressable style={styles.flex} onPress={() => open('sales')} accessibilityRole="button" accessibilityLabel={tr('आज की बिक्री · Sales today')}>
                <Label style={styles.lbl}>बिक्री · Sales today</Label>
                <Text style={[type.midNum, styles.green]} numberOfLines={1} adjustsFontSizeToFit>{rupee(sales.total)}</Text>
                <Text style={[type.small, styles.muted]} numberOfLines={1}>{bi(`मिला ${rupeeShort(sales.received)}, ${sales.orders} ऑर्डर`, `Got ${rupeeShort(sales.received)}, ${sales.orders} orders`)}</Text>
              </Pressable>
            ) : null}
            {dues ? (
              <Pressable style={styles.flex} onPress={() => open('dues')} accessibilityRole="button" accessibilityLabel={tr('कुल बकाया · Total pending dues')}>
                <Label style={styles.lbl}>बकाया · Dues</Label>
                <Text style={[type.midNum, styles.green]} numberOfLines={1} adjustsFontSizeToFit>{rupeeShort(dues.amount)}</Text>
                <Text style={[type.small, styles.muted]} numberOfLines={1}>
                  {dues.top ? `${dues.top.name} ${rupeeShort(dues.top.due)}` : bi(`${dues.accounts} खाते`, `${dues.accounts} accounts`)}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        {periods ? (
          <Pressable onPress={() => open('production')} style={[styles.page, { width }]} accessibilityRole="button" accessibilityLabel={tr('इस हफ़्ते और महीने · This week and month')}>
            <PeriodPage week={periods.week} month={periods.month} money={!!money} />
          </Pressable>
        ) : null}
      </ScrollView>
      {pages > 1 ? (
        <View style={styles.dots}>
          {Array.from({ length: pages }, (_, i) => (
            <Pressable
              key={i}
              onPress={() => {
                touch();
                goTo(i);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Page ${i + 1}`}
              hitSlop={8}
            >
              <View style={[styles.dot, i === index && styles.dotOn]} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const dayShort = (s?: string) => {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

/** Open orders → today's target per group → pieces still loose (not in any bag). */
function TargetsPage({ t, open }: { t: HomeTargets; open: (p: 'orders' | 'bags') => void }) {
  const bi = useBi();
  const next = t.next;
  const nextText = next
    ? next.status === 'ready'
      ? bi(`अगला: ${next.customer} · माल तैयार`, `Next: ${next.customer} · ready`)
      : next.status === 'unknown'
        ? bi(`अगला: ${next.customer}${next.due ? ` · ${dayShort(next.due)}` : ''}`, `Next: ${next.customer}${next.due ? ` · due ${dayShort(next.due)}` : ''}`)
        : bi(`अगला: ${next.customer} · ETD ${dayShort(next.etd)}`, `Next: ${next.customer} · ETD ${dayShort(next.etd)}`)
    : '';
  return (
    <>
      {t.seesOrders ? (
        <Pressable onPress={() => open('orders')} accessibilityRole="button" accessibilityLabel="Open orders and targets">
          <Label style={styles.lbl}>{bi('खुले ऑर्डर · आज का लक्ष्य', "Open orders · today's target")}</Label>
          <View style={styles.row}>
            <Text style={[type.bigNum, styles.green]}>{groupIN(t.openOrders)}</Text>
            <View style={styles.flex}>
              <Text style={[type.small, styles.muted]} numberOfLines={1}>
                {t.toMake ? bi(`${groupIN(t.toMake)} पीस बनाने हैं`, `${groupIN(t.toMake)} pcs still to make`) : bi('सब स्टॉक से पूरे', 'All covered by stock')}
                {t.late ? bi(` · ${t.late} देर`, ` · ${t.late} late`) : ''}
              </Text>
              {t.top.length > 1 || t.top[0]?.urgent
                ? t.top.map((x, n) => (
                    <Text key={x.id} style={[type.small, x.urgent ? styles.urgent : x.status === 'late' ? styles.warn : styles.muted]} numberOfLines={1}>
                      {`${n + 1}. ${x.urgent ? '🔴 ' : ''}${x.customer} · ${x.status === 'ready' || x.status === 'packed' ? bi('तैयार', 'ready') : x.etd ? `ETD ${dayShort(x.etd)}` : x.due ? dayShort(x.due) : ''}`}
                    </Text>
                  ))
                : nextText ? <Text style={[type.small, next?.status === 'late' ? styles.warn : styles.muted]} numberOfLines={1}>{nextText}</Text> : null}
            </View>
          </View>
          {t.groups.slice(0, 2).map((g) => {
            const pct = g.target ? Math.min(100, Math.round((g.made / g.target) * 100)) : 0;
            return (
              <View key={g.groupId} style={styles.tRow}>
                <Text style={[type.small, styles.green, styles.tName]} numberOfLines={1}>{bi(g.nameHi, g.nameEn)}</Text>
                <View style={[styles.bar, styles.tBar]}>
                  <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: pct >= 100 ? colors.leaf : g.over ? colors.gold : colors.lime }]} />
                </View>
                <Text style={[type.small, styles.green, styles.tNum]} numberOfLines={1}>{`${groupIN(g.made)} / ${groupIN(g.target)}`}</Text>
              </View>
            );
          })}
          {t.groups.length > 2 ? <Text style={[type.small, styles.muted]}>{bi(`+${t.groups.length - 2} और`, `+${t.groups.length - 2} more`)}</Text> : null}
        </Pressable>
      ) : null}
      {t.looseTotal > 0 ? (
        <>
          {t.seesOrders ? <View style={styles.rule} /> : null}
          <Pressable onPress={() => open('bags')} accessibilityRole="button" accessibilityLabel="Pieces not in bags">
            <Label style={styles.lbl}>{bi('बैग में नहीं (खुला माल)', 'Not in bags (loose)')}</Label>
            <View style={styles.row}>
              <Text style={[type.midNum, styles.green]}>{groupIN(t.looseTotal)}</Text>
              <View style={[styles.flex, styles.looseDots]}>
                {t.loose.slice(0, 3).map((x) => {
                  const p = productById(x.productId);
                  return (
                    <View key={x.productId} style={styles.looseItem}>
                      <View style={[styles.looseDot, { backgroundColor: colourById(p.colour)?.hex ?? colors.cream78 }]} />
                      <Text style={[type.small, styles.muted]} numberOfLines={1}>{`${bi(p.nameHi, p.nameEn)} ${groupIN(x.qty)}`}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
            <Text style={[type.small, styles.muted]}>{bi(`${t.bagsInUse} बैग भरे · बैग में भरने के लिए टैप करें`, `${t.bagsInUse} bags filled · tap to pack into bags`)}</Text>
          </Pressable>
        </>
      ) : null}
    </>
  );
}

/** Trials: how many machines run a trial now, which ones, and what waits. */
function TrialsPage({ t }: { t: HomeTrials }) {
  const bi = useBi();
  return (
    <>
      <Label style={styles.lbl}>{bi('ट्रायल · अभी चल रहे', 'Trials · running now')}</Label>
      <View style={styles.row}>
        <Text style={[type.bigNum, styles.green]}>{`${t.running.length}/${t.machines}`}</Text>
        <View style={styles.flex}>
          {t.running.length === 0 ? (
            <Text style={[type.small, styles.muted]}>{bi('अभी कोई ट्रायल नहीं चल रहा', 'No trial running now')}</Text>
          ) : (
            t.running.slice(0, 2).map((r) => (
              <Text key={r.id} style={[type.small, styles.muted]} numberOfLines={1}>{`${r.tag} ${r.name} · ${r.round} · ${r.machine}`}</Text>
            ))
          )}
          {t.running.length > 2 ? <Text style={[type.small, styles.muted]}>{bi(`+${t.running.length - 2} और`, `+${t.running.length - 2} more`)}</Text> : null}
        </View>
      </View>
      <View style={styles.rule} />
      <Text style={[type.small, styles.muted]}>
        {bi(`${t.booked} बुक · ${t.correction} मोल्ड सुधार में · ${t.unbilled} ट्रायल का बिल बाकी`, `${t.booked} booked · ${t.correction} moulds out for correction · ${t.unbilled} trials not billed`)}
      </Text>
    </>
  );
}

/** This week | this month: production (top products), sales, received. */
function PeriodPage({ week, month, money }: { week: PeriodTotals; month: PeriodTotals; money: boolean }) {
  const bi = useBi();
  const top = Object.entries(month.byProduct).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const Row = ({ label, w, m }: { label: string; w: string; m: string }) => (
    <View style={styles.pRow}>
      <Text style={[type.small, styles.muted, styles.pLabel]} numberOfLines={1}>{label}</Text>
      <Text style={[type.bodySemi, styles.green, styles.pVal]} numberOfLines={1}>{w}</Text>
      <Text style={[type.bodySemi, styles.green, styles.pVal]} numberOfLines={1}>{m}</Text>
    </View>
  );
  return (
    <>
      <View style={styles.pRow}>
        <Label style={[styles.lbl, styles.pLabel]}>{bi('कुल', 'Totals')}</Label>
        <Label style={[styles.lbl, styles.pVal]}>{bi('इस हफ़्ते', 'This week')}</Label>
        <Label style={[styles.lbl, styles.pVal]}>{bi('इस महीने', 'This month')}</Label>
      </View>
      <Row label={bi('उत्पादन', 'Produced')} w={groupIN(week.produced)} m={groupIN(month.produced)} />
      {top.map(([pid]) => {
        const p = productById(pid);
        return <Row key={pid} label={`  ${bi(p.nameHi, p.nameEn)}`} w={groupIN(week.byProduct[pid] ?? 0)} m={groupIN(month.byProduct[pid] ?? 0)} />;
      })}
      {money ? (
        <>
          <View style={styles.rule} />
          <Row label={bi('बिक्री', 'Sales')} w={rupeeShort(week.sales)} m={rupeeShort(month.sales)} />
          <Row label={bi('मिला', 'Received')} w={rupeeShort(week.received)} m={rupeeShort(month.received)} />
        </>
      ) : null}
    </>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={styles.flex}>
      <Text style={[type.small, styles.muted]} numberOfLines={1}>{label}</Text>
      <Text style={[type.bodySemi, warn ? styles.warn : styles.green]} numberOfLines={1}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: -20, marginVertical: -20, paddingVertical: 8, overflow: 'hidden' },
  cardVivid: { marginHorizontal: 0, marginVertical: 0, backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 22, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  page: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6, gap: 4, minHeight: 176 },
  green: { color: colors.cream },
  muted: { color: colors.cream78 },
  list: { gap: 8, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  twoCol: { flexDirection: 'row', gap: 16, marginTop: 8 },
  rule: { marginVertical: 10, height: 1, backgroundColor: 'rgba(255,255,255,0.15)' },
  lbl: { color: colors.lime },
  more: { color: colors.lime, marginTop: 'auto', paddingTop: 6 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingBottom: 8 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  dotOn: { backgroundColor: colors.leaf, width: 20 },
  bar: { height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden', marginBottom: 4 },
  barFill: { height: 8, borderRadius: 4 },
  clock: { color: colors.cream, fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', gap: 12, marginTop: 6 },
  warn: { color: colors.lime },
  urgent: { color: '#ff8a80', fontWeight: '700' },
  devices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  tRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  tName: { width: 84 },
  tBar: { flex: 1, marginBottom: 0 },
  tNum: { minWidth: 76, textAlign: 'right' },
  looseDots: { gap: 2 },
  looseItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  looseDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  pRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  pLabel: { flex: 1.3, minWidth: 0 },
  pVal: { flex: 1, textAlign: 'right' },
  dev: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, maxWidth: '100%' },
  devOn: { backgroundColor: 'rgba(160,220,120,0.35)' },
  devIdle: { backgroundColor: 'rgba(255,255,255,0.14)' },
  devOff: { backgroundColor: 'rgba(220,90,70,0.45)' },
});
