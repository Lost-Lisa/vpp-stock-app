import React, { useEffect, useRef, useState } from 'react';
import { LayoutChangeEvent, Platform, NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, ScrollViewInstance, StyleSheet, View } from 'react-native';
import { groupIN, rupee, rupeeShort } from '../lib/format';
import { useBi, useLang } from '../lib/lang';
import { timeLabel } from '../lib/format';
import { PeriodTotals } from '../store/period';
import { productById } from '../store/catalog';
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
  onOpen?: (page: 'production' | 'sales' | 'dues') => void;
  produced: ProducedRow[];
  sales?: { total: number; received: number; orders: number };
  dues?: { amount: number; accounts: number; top?: { name: string; due: number } };
  /** this week / this month totals (null while loading) */
  periods?: { week: PeriodTotals; month: PeriodTotals } | null;
  money?: boolean;
}

// Slides slowly on its own. Once someone swipes (finger, mouse drag or trackpad) or taps a dot,
// it stays on their page for 2 minutes before sliding again.
const AUTO_MS = 12000;
const PAUSE_AFTER_TOUCH_MS = 2 * 60 * 1000;
const SWIPE_PX = 40;

/** Today at a glance: business (production + sales + dues) → week/month. Swipe, tap the dots, or let it slide. */
export function TodayCarousel({ produced, sales, dues, periods, money, onOpen }: Props) {
  const { tr } = useLang();
  const bi = useBi();
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const ref = useRef<ScrollViewInstance>(null);
  const touchedAt = useRef(0);
  const pages = 1 + (periods ? 1 : 0);

  const goTo = (i: number, animated = true) => {
    setIndex(i);
    ref.current?.scrollTo({ x: i * width, animated });
  };

  useEffect(() => {
    if (pages < 2 || !width) return;
    const t = setInterval(() => {
      if (Date.now() - touchedAt.current < PAUSE_AFTER_TOUCH_MS) return;
      setIndex((i) => {
        const next = (i + 1) % pages;
        ref.current?.scrollTo({ x: next * width, animated: true });
        return next;
      });
    }, AUTO_MS);
    return () => clearInterval(t);
  }, [pages, width]);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    touch(); // swiped by finger / trackpad: stay on this page a while
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  };
  const touch = () => (touchedAt.current = Date.now());

  // Web: drag with the mouse to swipe (fingers and trackpads already scroll it). A drag is not a tap.
  const draggedAt = useRef(0);
  const open = (page: 'production' | 'sales' | 'dues') => {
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
        onTouchStart={touch}
        onScrollBeginDrag={touch}
        scrollEventThrottle={32}
      >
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
  devices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  pRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 },
  pLabel: { flex: 1.3, minWidth: 0 },
  pVal: { flex: 1, textAlign: 'right' },
  dev: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, maxWidth: '100%' },
  devOn: { backgroundColor: 'rgba(160,220,120,0.35)' },
  devIdle: { backgroundColor: 'rgba(255,255,255,0.14)' },
  devOff: { backgroundColor: 'rgba(220,90,70,0.45)' },
});
