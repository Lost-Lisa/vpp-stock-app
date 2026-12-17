import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Icon } from '../components/Icon';
import { StockMeter } from '../components/StockMeter';
import { ProductArt } from '../components/ProductArt';
import { ProductPhoto } from '../components/ProductPhoto';
import { VIVID } from '../theme/design';
import { VividStock } from '../components/vivid/VividStock';
import { useSheets } from '../components/sheets/SheetHost';
import { useAuth } from '../store/auth';
import { Text } from '../components/Text';
import { WaBadge } from '../components/Glyphs';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Card, Chip, EmptyNote, FadeIn } from '../components/ui';
import { groupIN, timeLabel } from '../lib/format';
import { categoryOf, halfLabel, PRODUCTS, productById, REJECT_REASONS } from '../store/catalog';
import { isLow, movementsFor, stockOf, todayFlow } from '../store/selectors';
import { useNow, useStore } from '../store/store';
import { Movement, ProductId } from '../store/types';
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

function ProductCard({ productId, delay }: { productId: ProductId; delay: number }) {
  const { data } = useStore();
  const now = useNow();
  const product = productById(productId);
  const qty = stockOf(data, productId);
  const flow = todayFlow(data, productId, now);
  const history = movementsFor(data, productId, 4);
  const tap = useTapStock()(productId);
  const [open, setOpen] = useState(false);

  return (
    <FadeIn delay={delay}>
      <Card style={styles.cardGap}>
        <Tap onPress={tap} label={`${product.nameEn} update stock`}>
          <View style={styles.productRow}>
            {VIVID ? (
              <View style={styles.artBox}>
                <ProductArt productId={productId} size={68} />
              </View>
            ) : (
              <ProductPhoto productId={productId} width={68} height={52} />
            )}
            <View style={styles.flex}>
              <Text style={type.bodyBold}>{product.nameHi}</Text>
              <Text style={type.small}>{`${product.nameEn} · ${product.note}`}</Text>
            </View>
            <View style={styles.right}>
              <Text style={styles.qty}>{groupIN(qty)}</Text>
              <Text style={type.small}>{product.unit}</Text>
            </View>
          </View>
          <StockMeter productId={productId} qty={qty} />
        </Tap>
        {flow.produced || flow.sold || flow.rejected || flow.added ? (
          <View style={styles.statRow}>
            <FlowStat label="उत्पादन आज" value={`+${groupIN(flow.produced + flow.added)}`} color={colors.success} />
            <FlowStat label="बिक्री आज" value={`−${groupIN(flow.sold)}`} />
            <FlowStat label="रिजेक्ट" value={groupIN(flow.rejected)} color={flow.rejected ? colors.destructive : undefined} />
          </View>
        ) : null}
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
      </Card>
    </FadeIn>
  );
}

type Filter = 'all' | 'mug' | 'cap' | 'other' | 'low';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'सभी · All' },
  { id: 'mug', label: 'मग · Mugs' },
  { id: 'cap', label: 'ढक्कन · Caps' },
  { id: 'other', label: 'अन्य · Other' },
  { id: 'low', label: 'कम स्टॉक · Low' },
];

export default function Stock() {
  return VIVID ? <VividStock /> : <StockScreen />;
}

function StockScreen() {
  const { data } = useStore();
  const [filter, setFilter] = useState<Filter>('all');
  const total = PRODUCTS.reduce((s, p) => s + stockOf(data, p.id), 0);
  const low = PRODUCTS.filter((p) => isLow(data, p.id)).length;
  const sumOf = (c: string) => PRODUCTS.filter((p) => categoryOf(p) === c).reduce((s, p) => s + stockOf(data, p.id), 0);
  const shown = PRODUCTS.filter((p) => (filter === 'all' ? true : filter === 'low' ? isLow(data, p.id) : categoryOf(p) === filter));
  return (
    <Screen
      header={
        <ScreenHeader eyebrow="इन्वेंटरी · Inventory" title="स्टॉक" subtitle="Stock · tap a product to add stock or reject">
          <Text style={[type.small, styles.heroLbl]}>मग 1 लीटर, सभी रंग · अभी स्टॉक</Text>
          <View style={styles.headlineRow}>
            <Text style={[type.bigNum, { color: colors.cream }]}>{groupIN(sumOf('mug'))}</Text>
            <Text style={[type.bodySemi, styles.pcs]}>pcs</Text>
          </View>
          <View style={styles.heroStats}>
            <View style={styles.flex}>
              <Text style={[type.small, styles.heroLbl]}>96 ढक्कन · Caps</Text>
              <Text style={[type.midNum, { color: colors.cream }]}>{groupIN(sumOf('cap'))}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={[type.small, styles.heroLbl]}>कुल स्टॉक · All products</Text>
              <Text style={[type.midNum, { color: colors.cream }]}>{groupIN(total)}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={[type.small, styles.heroLbl]}>कम स्टॉक · Low</Text>
              <Text style={[type.midNum, { color: colors.cream }]}>{String(low)}</Text>
            </View>
          </View>
        </ScreenHeader>
      }
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {FILTERS.filter((f) => f.id !== 'other' || PRODUCTS.some((p) => categoryOf(p) === 'other')).map((f) => (
          <Chip key={f.id} label={f.label} tone={f.id === filter ? 'ok' : 'neutral'} selected={f.id === filter} onPress={() => setFilter(f.id)} />
        ))}
      </ScrollView>
      {shown.length === 0 ? (
        <Card style={styles.cardGap}>
          <EmptyNote hi="कोई उत्पाद नहीं" en="Nothing here" />
        </Card>
      ) : (
        shown.map((p, i) => <ProductCard key={p.id} productId={p.id} delay={50 * i} />)
      )}
      <Text style={[type.small, styles.footnote]}>
        स्टॉक = उत्पादन + जोड़ा − बिक्री − रिजेक्ट · किसी उत्पाद पर टैप करके स्टॉक जोड़ें या रिजेक्ट करें
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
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
});
