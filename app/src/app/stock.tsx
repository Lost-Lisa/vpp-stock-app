import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '../components/Icon';
import { StockMeter, stockState } from '../components/StockMeter';
import { ColourArt, tint } from '../components/ProductArt';
import { QualityTag } from '../components/QualityTag';
import { VIVID } from '../theme/design';
import { VividStock } from '../components/vivid/VividStock';
import { useSheets } from '../components/sheets/SheetHost';
import { useAuth } from '../store/auth';
import { Text } from '../components/Text';
import { WaBadge } from '../components/Glyphs';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Button, Card, Chip, EmptyNote, FadeIn } from '../components/ui';
import { groupIN, timeLabel } from '../lib/format';
import { useBi } from '../lib/lang';
import { bagTagNo, useBags } from '../store/bags';
import { usePendingProduction } from '../store/approvals';
import { batchOf, colourById, halfLabel, PRODUCTS, productById, REJECT_REASONS, visibleGroups } from '../store/catalog';
import { isLow, movementsFor, stockOf, todayFlow } from '../store/selectors';
import { useNow, useStore } from '../store/store';
import { Movement, Product, ProductGroup, ProductId } from '../store/types';
import { colors, radius, type } from '../theme/tokens';

function movementRow(m: Movement) {
  const time = timeLabel(new Date(m.at));
  const who = m.forName && m.forName !== m.byName ? `${m.forName} (${m.byName})` : m.byName;
  if (m.type === 'production')
    return { sign: '+', title: 'उत्पादन आया · Production in', sub: [halfLabel(m.half), time, who].filter(Boolean).join(' · '), color: colors.primary };
  if (m.type === 'stock-add' || m.type === 'opening')
    return { sign: '+', title: 'स्टॉक जोड़ा · Stock added', sub: [time, m.byName, m.note].filter(Boolean).join(' · '), color: colors.primary };
  if (m.type === 'sale') return { sign: '−', title: 'बिक्री गई · Sales out', sub: [m.note, time].filter(Boolean).join(' · '), color: colors.foreground };
  const reason = REJECT_REASONS.find((r) => r.id === m.reason)?.label ?? 'टूट-फूट · Breakage';
  return { sign: '−', title: `रिजेक्ट · ${reason}`, sub: [time, m.byName, m.note].filter(Boolean).join(' · '), color: colors.destructive };
}

/** Tapping a product opens add-stock / reject for it (only for people allowed to). */
function useTapStock() {
  const sheets = useSheets();
  const { can } = useAuth();
  const allowed = can('stockAdd') || can('production');
  return (productId: ProductId) => (allowed ? () => sheets.open({ kind: 'production', mode: can('stockAdd') ? 'stock-add' : 'production', productId }) : undefined);
}

function Tap({ onPress, children, label }: { onPress?: () => void; children: React.ReactNode; label: string }) {
  if (!onPress) return <>{children}</>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => pressed && { opacity: 0.75 }}>
      {children}
    </Pressable>
  );
}

function FlowStat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={type.small}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[type.midNum, styles.statNum, color ? { color } : null]}>
        {value}
      </Text>
    </View>
  );
}

/** One colour's stock, today's flow and history (used inside a group card). */
/** "3 bags: 002 004 005 · 30 loose" — opens the Bags screen for this colour. */
function BagLine({ productId, qty }: { productId: ProductId; qty: number }) {
  const bi = useBi();
  const router = useRouter();
  const { bags } = useBags();
  if (!bags) return null;
  const mine = bags.filter((b) => b.status === 'filled' && b.productId === productId);
  const empty = bags.filter((b) => b.status === 'empty').length;
  const inBags = mine.reduce((s, b) => s + b.qty, 0);
  const loose = Math.max(0, qty - inBags);
  return (
    <Pressable onPress={() => router.push(`/bags?product=${productId}`)} accessibilityRole="button" style={styles.bagLine}>
      <Icon name="barcode" size={18} color={colors.primary} />
      <View style={styles.flex}>
        <Text style={type.bodySemi} numberOfLines={1}>
          {mine.length ? bi(`${mine.length} बैग: ${mine.map((b) => bagTagNo(b)).join(' ')}`, `${mine.length} bag${mine.length === 1 ? '' : 's'}: ${mine.map((b) => bagTagNo(b)).join(' ')}`) : bi('किसी बैग में नहीं', 'Not in any bag')}
        </Text>
        <Text style={type.small}>{bi(`बैग में ${groupIN(inBags)} · खुले ${groupIN(loose)} · ${empty} खाली बैग`, `${groupIN(inBags)} in bags · ${groupIN(loose)} loose · ${empty} empty bag${empty === 1 ? '' : 's'}`)}</Text>
      </View>
      <Icon name="caret-right" size={16} color={colors.mutedForeground} />
    </Pressable>
  );
}

function ColourDetail({ productId, waiting }: { productId: ProductId; waiting: number }) {
  const { data } = useStore();
  const now = useNow();
  const product = productById(productId);
  const batch = batchOf(product);
  const qty = stockOf(data, productId);
  const flow = todayFlow(data, productId, now);
  const history = movementsFor(data, productId, 4);
  const tap = useTapStock()(productId);
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.detail}>
      <View style={styles.productRow}>
        <View style={styles.flex}>
          <Text style={type.bodyBold}>{product.nameHi}</Text>
          <Text style={type.small}>{product.nameEn}</Text>
          <View style={styles.tagRow}>
            <QualityTag quality={batch.quality} label={batch.name} />
          </View>
        </View>
        <View style={styles.right}>
          <Text style={styles.qty}>{groupIN(qty)}</Text>
          <Text style={type.small}>{product.unit}</Text>
        </View>
      </View>
      {waiting > 0 ? (
        <Text style={[type.bodySemi, { color: colors.warning }]}>{`⏳ ${groupIN(waiting)} मंज़ूरी बाकी (अभी बिक नहीं सकता) · ${groupIN(waiting)} under approval, not sellable yet · ${groupIN(Math.max(0, qty - waiting))} ready`}</Text>
      ) : null}
      <StockMeter productId={productId} qty={qty} />
      {flow.produced || flow.sold || flow.rejected || flow.added ? (
        <View style={styles.statRow}>
          <FlowStat label="उत्पादन आज" value={`+${groupIN(flow.produced + flow.added)}`} color={colors.success} />
          <FlowStat label="बिक्री आज" value={`−${groupIN(flow.sold)}`} />
          <FlowStat label="रिजेक्ट" value={groupIN(flow.rejected)} color={flow.rejected ? colors.destructive : undefined} />
        </View>
      ) : null}
      <BagLine productId={productId} qty={qty} />
      {tap ? <Button variant="secondary" hi="स्टॉक जोड़ें / रिजेक्ट" en="Add stock / reject" onPress={tap} style={styles.gapTop} /> : null}
      {history.length ? (
        <>
          <Pressable onPress={() => setOpen(!open)} style={styles.histToggle} accessibilityRole="button">
            <Text style={styles.histTitle}>चाल · Movement history</Text>
            <Icon name={open ? 'minus' : 'plus'} size={16} color={colors.primary} />
          </Pressable>
          {open
            ? history.map((m) => {
                const row = movementRow(m);
                return (
                  <View key={m.id} style={styles.historyRow}>
                    <Text style={[type.num, styles.qtyCol, { color: row.color }]}>{`${row.sign}${groupIN(m.qty)}`}</Text>
                    <View style={styles.flex}>
                      <Text style={type.body}>{row.title}</Text>
                      <Text style={type.small}>{row.sub}</Text>
                    </View>
                    {m.via.channel === 'whatsapp' ? <WaBadge /> : null}
                  </View>
                );
              })
            : null}
        </>
      ) : null}
    </View>
  );
}

/** Colour dot with its stock under it; the selected one gets a ring. */
function Swatch({ p, qty, on, onPress }: { p: Product; qty: number; on: boolean; onPress: () => void }) {
  const c = colourById(p.colour);
  const state = stockState(p.id, qty);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${p.nameEn} ${qty}`} style={({ pressed }) => [styles.sw, pressed && styles.swPressed]}>
      <View style={[styles.swRing, on && { borderColor: c?.hex ?? colors.primary }]}>
        <View style={[styles.swDot, { backgroundColor: c?.hex ?? colors.faint }]}>
          {state !== 'ok' ? <View style={[styles.swFlag, { backgroundColor: state === 'out' ? colors.destructive : colors.warning }]} /> : null}
        </View>
      </View>
      <Text style={[type.chip, styles.swQty, on && { color: colors.foreground }]} numberOfLines={1}>{groupIN(qty)}</Text>
      <Text style={[type.small, styles.swName]} numberOfLines={1}>{c?.hi ?? p.nameHi}</Text>
    </Pressable>
  );
}

/** A group (e.g. Mug 1L): total, colour picker, and the chosen colour's stock — or all colours. */
function GroupCard({ group, products: allInGroup, delay, onlyLow, waiting }: { group: ProductGroup; products: Product[]; delay: number; onlyLow: boolean; waiting: Record<string, number> }) {
  const bi = useBi();
  const { data } = useStore();
  const [sel, setSel] = useState<ProductId | 'all'>('all');
  // each batch (Virgin, Medium …) is its own line of colours: pick one, so the same colour never shows twice
  const batches = group.batches.filter((b) => allInGroup.some((p) => batchOf(p).id === b.id));
  const [bid, setBid] = useState(batches[0]?.id ?? '');
  const batch = batches.find((b) => b.id === bid) ?? batches[0];
  const products = batches.length > 1 && batch ? allInGroup.filter((p) => batchOf(p).id === batch.id) : allInGroup;
  const shown = onlyLow ? products.filter((p) => isLow(data, p.id)) : products;
  const total = products.reduce((s, p) => s + stockOf(data, p.id), 0);
  const low = products.filter((p) => isLow(data, p.id)).length;
  const selected = sel === 'all' ? undefined : products.find((p) => p.id === sel);
  const artColour = selected?.colour ?? shown[0]?.colour ?? products[0]?.colour;
  const max = Math.max(1, ...shown.map((p) => stockOf(data, p.id)));
  const groupTotal = allInGroup.reduce((s, p) => s + stockOf(data, p.id), 0);
  const waitingHere = products.reduce((s, p) => s + (waiting[p.id] ?? 0), 0);
  return (
    <FadeIn delay={delay}>
      <Card style={styles.groupCard}>
        <View style={styles.groupHead}>
          <View style={[styles.artStage, { backgroundColor: tint(colourById(artColour)?.hex) }]}>
            <FadeIn key={artColour ?? 'none'}>
              <ColourArt category={group.category} colour={artColour} size={84} label={group.nameEn} />
            </FadeIn>
          </View>
          <View style={styles.flex}>
            <Text style={type.eyebrow}>{batches.length > 1 ? bi(`${batches.length} बैच · कुल ${groupIN(groupTotal)}`, `${batches.length} batches · total ${groupIN(groupTotal)}`) : `${products.length} रंग · ${products.length} colours`}</Text>
            <Text style={[type.h2, styles.groupName]}>{batches.length > 1 && batch ? `${group.nameHi} ${batch.nameHi || batch.name}` : group.nameHi}</Text>
            <Text style={type.small}>{batches.length > 1 && batch ? `${group.nameEn} ${batch.name}` : group.nameEn}</Text>
            <View style={styles.tagRow}>
              {batches.length > 1 ? (
                batches.map((b) => {
                  const q = allInGroup.filter((p) => batchOf(p).id === b.id).reduce((s, p) => s + stockOf(data, p.id), 0);
                  return (
                    <Pressable key={b.id} onPress={() => { setBid(b.id); setSel('all'); }} accessibilityRole="button" accessibilityState={{ selected: b.id === batch?.id }} style={[styles.batchTab, b.id === batch?.id && styles.batchTabOn]}>
                      <QualityTag quality={b.quality} label={`${b.name} · ${groupIN(q)}`} />
                    </Pressable>
                  );
                })
              ) : batches[0] ? (
                <QualityTag quality={batches[0].quality} label={batches[0].name} />
              ) : null}
            </View>
            {waitingHere > 0 ? <Text style={[type.chip, { color: colors.warning }]}>{bi(`⏳ ${groupIN(waitingHere)} मंज़ूरी बाकी`, `⏳ ${groupIN(waitingHere)} under approval`)}</Text> : null}
          </View>
          <View style={styles.right}>
            <Text style={styles.groupQty}>{groupIN(selected ? stockOf(data, selected.id) : total)}</Text>
            <Text style={type.small}>{selected ? colourById(selected.colour)?.en ?? 'pcs' : 'कुल · total'}</Text>
            {low ? <Text style={[type.chip, styles.lowNote]}>{bi(`${low} कम`, `${low} low`)}</Text> : null}
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swRow}>
          <Pressable onPress={() => setSel('all')} accessibilityRole="button" accessibilityState={{ selected: sel === 'all' }} style={({ pressed }) => [styles.sw, pressed && styles.swPressed]}>
            <View style={[styles.swRing, sel === 'all' && { borderColor: colors.primary }]}>
              <View style={[styles.swDot, styles.swAll]}>
                <Icon name="squares-four" size={18} color={colors.primary} />
              </View>
            </View>
            <Text style={[type.chip, styles.swQty, sel === 'all' && { color: colors.foreground }]}>{groupIN(total)}</Text>
            <Text style={[type.small, styles.swName]}>सभी · All</Text>
          </Pressable>
          {shown.map((p) => (
            <Swatch key={p.id} p={p} qty={stockOf(data, p.id)} on={sel === p.id} onPress={() => setSel(sel === p.id ? 'all' : p.id)} />
          ))}
        </ScrollView>

        {selected ? (
          <FadeIn key={selected.id}>
            <ColourDetail productId={selected.id} waiting={waiting[selected.id] ?? 0} />
          </FadeIn>
        ) : (
          <View style={styles.bars}>
            {shown.map((p) => {
              const q = stockOf(data, p.id);
              const c = colourById(p.colour);
              const st = stockState(p.id, q);
              return (
                <Pressable key={p.id} onPress={() => setSel(p.id)} accessibilityRole="button" accessibilityLabel={`${p.nameEn} ${q}`} style={({ pressed }) => [styles.barRow, pressed && styles.swPressed]}>
                  <View style={[styles.barDot, { backgroundColor: c?.hex ?? colors.faint }]} />
                  <Text style={[type.body, styles.barName]} numberOfLines={1}>{c ? `${c.hi} · ${c.en}` : p.nameHi}</Text>
                  <View style={styles.barTrack}>
                    <View style={[styles.barFill, { width: `${Math.max(3, Math.round((q / max) * 100))}%`, backgroundColor: c?.hex ?? colors.primary }]} />
                  </View>
                  <Text style={[type.num, styles.barNum, st !== 'ok' && { color: st === 'out' ? colors.destructive : colors.warning }]}>{groupIN(q)}</Text>
                  {waiting[p.id] ? <Text style={[type.chip, { color: colors.warning }]}>{`⏳${groupIN(waiting[p.id])}`}</Text> : null}
                </Pressable>
              );
            })}
            {shown.length === 0 ? <Text style={type.small}>सब ठीक है · Nothing low here</Text> : null}
          </View>
        )}
      </Card>
    </FadeIn>
  );
}

export default function Stock() {
  return VIVID ? <VividStock /> : <StockScreen />;
}

function StockScreen() {
  const bi = useBi();
  const sheets = useSheets();
  const waiting = usePendingProduction();
  const { data } = useStore();
  void data.catalog; // re-render when the product list changes
  const groups = visibleGroups();
  const [filter, setFilter] = useState<string>('all');
  const total = PRODUCTS.reduce((s, p) => s + stockOf(data, p.id), 0);
  const low = PRODUCTS.filter((p) => isLow(data, p.id)).length;
  const shown = groups.filter((g) => (filter === 'all' ? true : filter === 'low' ? g.products.some((p) => isLow(data, p.id)) : g.group.id === filter));
  const sumOf = (ps: Product[]) => ps.reduce((s, p) => s + stockOf(data, p.id), 0);
  return (
    <Screen
      header={
        <ScreenHeader eyebrow="इन्वेंटरी · Inventory" title="स्टॉक" subtitle="Stock · pick a colour to see its stock">
          <Text style={[type.small, styles.heroLbl]}>कुल स्टॉक, सभी उत्पाद · All products</Text>
          <View style={styles.headlineRow}>
            <Text style={[type.bigNum, { color: colors.cream }]}>{groupIN(total)}</Text>
            <Text style={[type.bodySemi, styles.pcs]}>pcs</Text>
          </View>
          <View style={styles.heroStats}>
            {groups.slice(0, 2).map(({ group, products }) => (
              <View key={group.id} style={styles.flex}>
                <Text style={[type.small, styles.heroLbl]} numberOfLines={1}>{`${group.nameHi} · ${group.nameEn}`}</Text>
                <Text style={[type.midNum, { color: colors.cream }]}>{groupIN(sumOf(products))}</Text>
              </View>
            ))}
            <View style={styles.flex}>
              <Text style={[type.small, styles.heroLbl]}>कम स्टॉक · Low</Text>
              <Text style={[type.midNum, { color: colors.cream }]}>{String(low)}</Text>
            </View>
          </View>
        </ScreenHeader>
      }
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        <Chip label="सभी · All" tone={filter === 'all' ? 'ok' : 'neutral'} selected={filter === 'all'} onPress={() => setFilter('all')} />
        {groups.map(({ group }) => (
          <Chip key={group.id} label={`${group.nameHi} · ${group.nameEn}`} tone={filter === group.id ? 'ok' : 'neutral'} selected={filter === group.id} onPress={() => setFilter(group.id)} />
        ))}
        <Chip label="कम स्टॉक · Low" tone={filter === 'low' ? 'ok' : 'neutral'} selected={filter === 'low'} onPress={() => setFilter('low')} />
        {!VIVID ? <Chip label="गिनती करें · Stock check" tone="neutral" onPress={() => sheets.open({ kind: 'stockcount' })} /> : null}
      </ScrollView>
      {shown.length === 0 ? (
        <Card style={styles.cardGap}>
          <EmptyNote hi="कोई उत्पाद नहीं" en="Nothing here" />
        </Card>
      ) : (
        shown.map((g, i) => <GroupCard key={g.group.id} group={g.group} products={g.products} delay={60 * i} onlyLow={filter === 'low'} waiting={waiting} />)
      )}
      <Text style={[type.small, styles.footnote]}>
        {bi('स्टॉक = उत्पादन + जोड़ा − बिक्री − रिजेक्ट · रंग चुनें, फिर स्टॉक जोड़ें या रिजेक्ट करें', 'Stock = production + added − sales − rejected · pick a colour, then add stock or reject')}
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  batchTab: { borderRadius: 999, borderWidth: 2, borderColor: 'transparent' },
  batchTabOn: { borderColor: colors.primary },
  bagLine: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12, padding: 12, borderRadius: radius.md, backgroundColor: colors.muted },
  flex: { flex: 1, minWidth: 0 },
  right: { alignItems: 'flex-end' },
  heroLbl: { color: colors.lime },
  headlineRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 2 },
  pcs: { color: colors.cream85, paddingBottom: 8 },
  heroStats: { flexDirection: 'row', gap: 16, marginTop: 14 },
  filters: { gap: 8, paddingBottom: 4 },
  cardGap: { marginTop: 12 },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  prodIcon: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.sage, alignItems: 'center', justifyContent: 'center' },
  qty: { ...type.midNum, fontSize: 22, ...(VIVID ? { color: colors.success } : null) },
  artBox: { width: 82, height: 74, borderRadius: 14, backgroundColor: '#f1efe4', alignItems: 'center', justifyContent: 'center' },
  statRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  stat: { flex: 1, backgroundColor: colors.muted, borderRadius: radius.md, padding: 10 },
  statNum: { fontSize: 18, lineHeight: 26 },
  histToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, paddingVertical: 6 },
  histTitle: { ...type.bodyBold, fontSize: 14 },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  qtyCol: { width: 84 },
  footnote: { marginTop: 20 },
  gapTop: { marginTop: 12 },
  detail: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.border, gap: 0 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  groupCard: { marginTop: 14, padding: 18 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  artStage: { width: 96, height: 96, borderRadius: 24, alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? ({ transition: 'background-color 320ms ease' } as object) : null) },
  groupName: { marginTop: 2 },
  groupQty: { ...type.bigNum, fontSize: 30, lineHeight: 38 },
  lowNote: { color: colors.warning, marginTop: 2 },
  swRow: { gap: 6, paddingTop: 16, paddingBottom: 2 },
  sw: { alignItems: 'center', width: 58, gap: 2 },
  swPressed: { opacity: 0.7 },
  swRing: { width: 46, height: 46, borderRadius: 23, borderWidth: 2.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  swDot: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)', alignItems: 'center', justifyContent: 'center' },
  swAll: { backgroundColor: colors.sage, borderColor: 'transparent' },
  swFlag: { position: 'absolute', top: -2, right: -2, width: 11, height: 11, borderRadius: 6, borderWidth: 2, borderColor: colors.card },
  swQty: { color: colors.mutedForeground, marginTop: 2 },
  swName: { fontSize: 11, lineHeight: 15 },
  bars: { marginTop: 14, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border, gap: 2 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  barDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  barName: { width: 118 },
  barTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: colors.muted, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  barNum: { width: 64, textAlign: 'right' },
});
