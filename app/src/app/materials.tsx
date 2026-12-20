// Raw material: stock of PP / HDPE granules, masterbatch, cartons…; orders waiting
// for delivery; purchase history with supplier, truck and driver; recent use.
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '../components/Icon';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { lineText, useProdUses } from '../store/recipes';
import { ProductIcon } from '../components/ProductIcon';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { SupplierPayments } from '../components/SupplierPayments';
import { PartyMaterial } from '../components/PartyMaterial';
import { Button, Card, Chip, EmptyNote, Hairline, Label, SectionHeader, SkeletonCard } from '../components/ui';
import { rupee, rupeeShort } from '../lib/format';
import { useBi } from '../lib/lang';
import { useAuth } from '../store/auth';
import { groupOfMaterial, MAT_GROUPS, Material, Purchase, qtyText, stockKey, todayISO, typesOf, UNIT_TEXT, useMaterialMoves, useMaterials, usePurchases, useVariantRates, VariantRates } from '../store/materials';
import { PhIconName } from '../theme/phIcons';
import { colors, type } from '../theme/tokens';
import { useSeePrices } from '../store/money';

type MatView = 'stock' | 'purchases' | 'dues' | 'vendor' | 'use';
const VIEWS: { id: MatView; hi: string; en: string; show: (buys: boolean, party: boolean) => boolean }[] = [
  { id: 'stock', hi: 'स्टॉक', en: 'Stock', show: () => true },
  { id: 'purchases', hi: 'खरीद का इतिहास', en: 'Purchase history', show: (b) => b },
  { id: 'dues', hi: 'सप्लायर बकाया', en: 'Supplier dues', show: (b) => b },
  { id: 'vendor', hi: 'पार्टी / वेंडर स्टॉक', en: 'Vendor stock', show: (_b, p) => p },
  { id: 'use', hi: 'इस्तेमाल', en: 'Usage', show: () => true },
];

export default function MaterialsScreen() {
  const bi = useBi();
  const { can, isAdmin } = useAuth();
  const params = useLocalSearchParams<{ view?: string }>();
  const [view, setView] = useState<MatView>(VIEWS.some((v) => v.id === params.view) ? (params.view as MatView) : 'stock');
  const sheets = useSheets();
  const write = can('materials');
  // purchases carry rates and totals: only people who see prices (finance, manager, admin)
  const seeBuys = useSeePrices() && (can('materials') || can('seeMoney'));
  const { materials, stock } = useMaterials();
  const { recent, open, error } = usePurchases(seeBuys);
  const moves = useMaterialMoves();
  const [filter, setFilter] = useState<string>('all');
  const uses = useProdUses(20);
  const router = useRouter();

  const rates = useVariantRates(seeBuys);
  const nameOf = (id: string) => {
    const m = materials.find((x) => x.id === id);
    return m ? bi(m.nameHi, m.nameEn) : id;
  };
  const unitOf = (id: string) => {
    const u = UNIT_TEXT[materials.find((x) => x.id === id)?.unit ?? 'ton'];
    return bi(u.hi, u.en);
  };

  // on order (not yet delivered), per material, in base units
  const onOrder = useMemo(() => {
    const out: Record<string, number> = {};
    for (const p of open) out[p.materialId] = (out[p.materialId] ?? 0) + p.baseQty;
    return out;
  }, [open]);

  const month = todayISO().slice(0, 7);
  const history = (recent ?? []).filter((p) => p.status !== 'ordered' && (filter === 'all' || p.materialId === filter));
  const monthSpend = (recent ?? []).filter((p) => p.status === 'delivered' && (p.deliveredOn ?? p.orderedOn ?? '').startsWith(month)).reduce((s, p) => s + p.total, 0);

  return (
    <Screen
      header={<ScreenHeader back eyebrow="कच्चा माल · Raw material" title={bi('कच्चा माल', 'Raw material')} subtitle={bi('स्टॉक, खरीद, सप्लायर, ट्रक', 'Stock, purchases, suppliers, trucks')} />}
    >
      {write ? (
        <View style={styles.actions}>
          <Button variant="accent" hi="खरीद / ऑर्डर" en="New purchase" onPress={() => sheets.open({ kind: 'purchase' })} style={styles.flex} />
          <Button variant="secondary" hi="इस्तेमाल" en="Use / stock" onPress={() => sheets.open({ kind: 'materialUse' })} style={styles.flex} />
        </View>
      ) : null}
      <View style={[styles.chips, styles.viewRow]}>
        {VIEWS.filter((v) => v.show(seeBuys, can('materials') || can('trials'))).map((v) => (
          <Chip key={v.id} label={bi(v.hi, v.en)} selected={view === v.id} tone={view === v.id ? 'ok' : 'neutral'} onPress={() => setView(v.id)} />
        ))}
      </View>

      {view === 'stock' ? (
      <>
      <SectionHeader hi="स्टॉक" en="Stock now" />
      {!stock ? (
        <SkeletonCard lines={4} />
      ) : (
        MAT_GROUPS.map((g) => ({ g, ms: materials.filter((m) => !m.hidden && !m.deleted && groupOfMaterial(m) === g.id) }))
          .filter((x) => x.ms.length)
          .map(({ g, ms }) => (
            <View key={g.id}>
              <Label style={styles.groupLabel}>{bi(g.hi, g.en)}</Label>
              {ms.map((m) => (
                <MaterialStock
                  key={m.id}
                  m={m}
                  stock={stock}
                  rates={seeBuys ? rates : undefined}
                  onOrder={onOrder[m.id]}
                  onUse={write ? () => sheets.open({ kind: 'materialUse', materialId: m.id }) : undefined}
                  onEdit={isAdmin ? () => sheets.open({ kind: 'material', material: m }) : undefined}
                  onPhoto={isAdmin ? () => sheets.open({ kind: 'materialPhoto', material: m }) : undefined}
                />
              ))}
            </View>
          ))
      )}
      {isAdmin && materials.some((m) => m.hidden && !m.deleted) ? (
        <View style={[styles.hiddenRow, styles.gap]}>
          <Text style={type.small}>{bi('छिपे हुए:', 'Hidden:')}</Text>
          {materials.filter((m) => m.hidden && !m.deleted).map((m) => (
            <Chip key={m.id} tone="neutral" label={bi(m.nameHi, m.nameEn)} onPress={() => sheets.open({ kind: 'material', material: m })} />
          ))}
        </View>
      ) : null}
      {isAdmin ? <Button variant="secondary" hi="नया सामान जोड़ें" en="Add another material" onPress={() => sheets.open({ kind: 'material' })} style={styles.gap} /> : null}
      </>
      ) : null}

      {seeBuys && view === 'dues' ? <SupplierPayments canPay={can('materials') || can('payments')} /> : null}
      {seeBuys && view === 'purchases' ? (
        <>
          <SectionHeader hi={`ऑर्डर, आना बाकी · ${open.length}`} en={`Ordered, not delivered · ${open.length}`} />
          <Card flush>
            {open.length === 0 ? (
              <EmptyNote hi="कोई ऑर्डर बाकी नहीं" en="No pending orders" />
            ) : (
              open.map((p, i) => (
                <View key={p.id}>
                  {i > 0 ? <Hairline inset /> : null}
                  <PurchaseRow p={p} name={nameOf(p.materialId)} onPress={write && p.approval !== 'pending' ? () => sheets.open({ kind: 'receive', purchase: p }) : undefined} action={write && p.approval !== 'pending' ? bi('आ गया?', 'Arrived?') : undefined} />
                </View>
              ))
            )}
          </Card>

          <SectionHeader hi="खरीद का इतिहास" en="Purchase history" />
          <Text style={[type.small, styles.spend]}>{bi(`इस महीने आया माल: ${rupeeShort(monthSpend)}`, `Delivered this month: ${rupeeShort(monthSpend)}`)}</Text>
          <View style={styles.chips}>
            <Chip tone={filter === 'all' ? 'ok' : 'neutral'} label={bi('सब', 'All')} onPress={() => setFilter('all')} />
            {materials.filter((m) => !m.deleted).map((m) => (
              <Chip key={m.id} tone={filter === m.id ? 'ok' : 'neutral'} label={bi(m.nameHi, m.nameEn)} onPress={() => setFilter(m.id)} />
            ))}
          </View>
          {!recent ? (
            <SkeletonCard lines={3} />
          ) : (
            <Card flush>
              {history.length === 0 ? (
                <EmptyNote hi={error ? 'लोड नहीं हुआ' : 'अभी कोई खरीद नहीं'} en={error ? 'Could not load' : 'No purchases yet'} />
              ) : (
                history.map((p, i) => (
                  <View key={p.id}>
                    {i > 0 ? <Hairline inset /> : null}
                    <PurchaseRow p={p} name={nameOf(p.materialId)} />
                  </View>
                ))
              )}
            </Card>
          )}
        </>
      ) : null}

      {view === 'vendor' && (can('materials') || can('trials')) ? <PartyMaterial canWrite={can('materials') || can('trials')} /> : null}
      {view === 'use' ? (
      <>
      <SectionHeader hi="उत्पादन में लगा माल" en="Used in production" />
      <Button variant="secondary" hi="कच्चा माल प्रति उत्पाद (अनुपात)" en="Raw material per product (recipes)" onPress={() => router.push('/recipes')} style={styles.recipesBtn} />
      <Card flush>
        {!uses ? (
          <SkeletonCard lines={2} />
        ) : uses.length === 0 ? (
          <EmptyNote hi="अभी कुछ नहीं" en="Nothing yet" />
        ) : (
          uses.map((u, i) => (
            <View key={u.id}>
              {i > 0 ? <Hairline inset /> : null}
              <Pressable style={styles.prow} onPress={() => sheets.open({ kind: 'prodUse', use: u })} accessibilityRole="button">
                <View style={styles.flex}>
                  <Text style={type.bodySemi} numberOfLines={1}>{`${u.productName} · ${qtyText(u.qty)}`}</Text>
                  <Text style={type.small} numberOfLines={2}>{u.lines.length ? u.lines.map((l) => lineText(l, materials, bi)).join(' · ') : bi('माल वापस किया', 'Material given back')}</Text>
                  <Text style={type.small} numberOfLines={1}>
                    {[u.at.slice(0, 10), u.byName, u.labour ? bi(`${u.labour} मज़दूर`, `${u.labour} labour`) : '', u.edits?.length ? bi(`${u.edits.length} बदलाव`, `${u.edits.length} change(s)`) : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                {isAdmin ? <Icon name="pencil-simple" size={18} color={colors.mutedForeground} /> : null}
              </Pressable>
            </View>
          ))
        )}
      </Card>

      <SectionHeader hi="हाल में इस्तेमाल" en="Recent use" />
      <Card flush>
        {moves.length === 0 ? (
          <EmptyNote hi="अभी कुछ नहीं" en="Nothing yet" />
        ) : (
          moves.slice(0, 15).map((m, i) => (
            <View key={m.id}>
              {i > 0 ? <Hairline inset /> : null}
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={type.bodySemi}>{`${nameOf(m.materialId)}${m.size ? ` · ${m.size}` : ''}`}</Text>
                  <Text style={type.small} numberOfLines={1}>
                    {[m.type === 'opening' ? bi('स्टॉक जोड़ा', 'Stock added') : m.type === 'return' ? bi('वापस (सुधार)', 'Given back (correction)') : purposeText(m.purpose, bi), m.note, m.byName, m.at.slice(0, 10)].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={[type.num, m.type === 'use' ? styles.minus : styles.plus]}>{`${m.type === 'use' ? '−' : '+'}${qtyText(m.qty)} ${unitOf(m.materialId)}`}</Text>
              </View>
            </View>
          ))
        )}
      </Card>
      </>
      ) : null}
    </Screen>
  );
}

const purposeText = (p: string | undefined, bi: (h: string, e: string) => string) =>
  p === 'adjust' ? bi('सुधार', 'Correction') : p === 'generator' ? bi('जनरेटर', 'Generator') : p === 'vehicle' ? bi('गाड़ी', 'Vehicle') : p === 'production' ? bi('उत्पादन', 'Production') : bi('इस्तेमाल', 'Used');

function PurchaseRow({ p, name, onPress, action }: { p: Purchase; name: string; onPress?: () => void; action?: string }) {
  const bi = useBi();
  const u = UNIT_TEXT[p.unit];
  const status =
    p.approval === 'pending'
      ? bi('⏳ मंज़ूरी बाकी', '⏳ Under approval')
      : p.approval === 'rejected'
        ? bi('नामंज़ूर', 'Turned down')
        : p.status === 'delivered' ? bi(`आया ${p.deliveredOn ?? ''}`, `Delivered ${p.deliveredOn ?? ''}`) : p.status === 'cancelled' ? bi('रद्द', 'Cancelled') : bi(`ऑर्डर ${p.orderedOn}`, `Ordered ${p.orderedOn}`);
  const short = p.status === 'delivered' && p.deliveredQty !== undefined && p.deliveredQty < p.baseQty - 1e-9;
  return (
    <View style={styles.prow}>
      <View style={styles.flex}>
        <Text style={type.bodySemi} numberOfLines={1}>{`${name}${p.size ? ` · ${p.size}` : ''}`}</Text>
        <Text style={type.small}>{`${qtyText(p.qty)} ${bi(u.hi, u.en)} × ${rupee(p.rate)} · ${p.supplier}`}</Text>
        <Text style={type.small} numberOfLines={2}>
          {[status, p.truckNo ? `🚚 ${p.truckNo}` : '', p.driverName ? bi(`ड्राइवर ${p.driverName}`, `Driver ${p.driverName}`) : '', short ? bi(`कम आया: ${qtyText(p.deliveredQty!)}`, `Short: got ${qtyText(p.deliveredQty!)}`) : '']
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {p.supplierPhone || p.driverPhone ? (
          <View style={styles.calls}>
            {p.supplierPhone ? <Chip tone="neutral" label={bi('सप्लायर कॉल', 'Call supplier')} onPress={() => Linking.openURL(`tel:${p.supplierPhone}`)} /> : null}
            {p.driverPhone ? <Chip tone="neutral" label={bi('ड्राइवर कॉल', 'Call driver')} onPress={() => Linking.openURL(`tel:${p.driverPhone}`)} /> : null}
          </View>
        ) : null}
      </View>
      <View style={styles.right}>
        <Text style={[type.num, p.status === 'cancelled' && styles.struck]}>{rupee(p.total)}</Text>
        {action ? <Chip tone="pending" label={action} onPress={onPress} /> : null}
      </View>
    </View>
  );
}

/** One material: total, then each type with its subtotal, then each colour / size line, with buying rates. */
function MaterialStock({ m, stock, rates, onOrder, onUse, onEdit, onPhoto }: { m: Material; stock: Record<string, number>; rates?: VariantRates; onOrder?: number; onUse?: () => void; onEdit?: () => void; onPhoto?: () => void }) {
  const bi = useBi();
  const u = bi(UNIT_TEXT[m.unit].hi, UNIT_TEXT[m.unit].en);
  const q = (v?: string) => stock[stockKey(m.id, v)] ?? 0;
  const lines = m.sizes?.length ? m.sizes : [];
  const loose = q(undefined);
  const total = lines.reduce((s, v) => s + q(v), 0) + loose;
  const low = total <= m.lowAt;
  const types = typesOf(m);
  const rateText = (key: string) => {
    const r = rates?.byKey[key];
    return r ? bi(`औसत ₹${rateFmt(r.avg)}/${UNIT_TEXT[m.unit].hi} · पिछला ₹${rateFmt(r.last)}`, `avg ₹${rateFmt(r.avg)}/${UNIT_TEXT[m.unit].en} · last ₹${rateFmt(r.last)}`) : '';
  };
  const line = (label: string, v: string | undefined, indent: number) => {
    const n = q(v);
    const rt = rateText(stockKey(m.id, v));
    return (
      <Pressable key={label + (v ?? '')} onPress={onUse} disabled={!onUse} style={[styles.sub, { paddingLeft: 16 + indent }]}>
        <View style={styles.flex}>
          <Text style={type.body} numberOfLines={1}>{label}</Text>
          {rt ? <Text style={type.small}>{rt}</Text> : null}
        </View>
        <Text style={[type.num, n <= 0 && { color: colors.mutedForeground }]}>{`${qtyText(n)} ${u}`}</Text>
      </Pressable>
    );
  };
  const typeTotal = (name: string) => lines.filter((v) => v === name || v.startsWith(`${name} · `)).reduce((s, v) => s + q(v), 0);
  return (
    <Card flush style={styles.matCard}>
      <View style={styles.row}>
        <Pressable disabled={!onPhoto} onPress={onPhoto} accessibilityRole={onPhoto ? 'button' : undefined} accessibilityLabel={bi(`${m.nameHi} की फ़ोटो`, `Photo of ${m.nameEn}`)}>
          {m.photoId ? (
            <ProductIcon photoId={m.photoId} width={52} height={40} radius={10} />
          ) : (
            <View style={[styles.icon, low && styles.iconLow]}>
              <Icon name={onPhoto ? 'camera' : (m.icon as PhIconName)} size={20} color={low ? colors.destructive : colors.primary} />
            </View>
          )}
        </Pressable>
        <Pressable style={styles.rowMain} disabled={!onUse} onPress={onUse} accessibilityRole={onUse ? 'button' : undefined}>
          <View style={styles.flex}>
            <Text style={type.bodySemi} numberOfLines={1}>{bi(m.nameHi, m.nameEn)}</Text>
            {rates?.byMaterial[m.id] ? <Text style={type.small}>{rateText(m.id + '*')}</Text> : null}
            {onOrder ? <Text style={type.small}>{bi(`ऑर्डर पर ${qtyText(onOrder)} ${UNIT_TEXT[m.unit].hi}`, `${qtyText(onOrder)} ${UNIT_TEXT[m.unit].en} on order`)}</Text> : null}
          </View>
          {low ? <Chip tone="due" label={total <= 0 ? bi('ख़त्म', 'Out') : bi('कम', 'Low')} /> : null}
          <View style={styles.right}>
            <Text style={type.num}>{qtyText(total)}</Text>
            <Text style={type.small}>{bi('कुल ', 'total ') + u}</Text>
          </View>
        </Pressable>
        {onEdit ? (
          <Pressable onPress={onEdit} accessibilityRole="button" accessibilityLabel={`Edit ${m.nameEn}`} hitSlop={8} style={styles.edit}>
            <Icon name="pencil-simple" size={18} color={colors.mutedForeground} />
          </Pressable>
        ) : null}
      </View>
      {types.length
        ? types.map((t) => {
            const mine = lines.filter((v) => v === t.name || v.startsWith(`${t.name} · `));
            return (
              <View key={t.name} style={styles.typeBlock}>
                <View style={styles.typeRow}>
                  <Text style={[type.bodySemi, styles.flex]}>{bi(`टाइप: ${t.name}`, `Type: ${t.name}`)}</Text>
                  <Text style={type.num}>{`${qtyText(typeTotal(t.name))} ${u}`}</Text>
                </View>
                {mine.filter((v) => v !== t.name).map((v) => line(v.slice(t.name.length + 3), v, 16))}
              </View>
            );
          })
        : lines.map((v) => line(v, v, 0))}
      {lines.length > 0 && loose ? line(bi('बिना टाइप/रंग (पुराना स्टॉक)', 'No type / colour (older stock)'), undefined, 0) : null}
    </Card>
  );
}

const rateFmt = (n: number) => (n >= 100 ? Math.round(n).toLocaleString('en-IN') : n.toFixed(2));

const styles = StyleSheet.create({
  matCard: { marginBottom: 10 },
  sub: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 16, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border },
  typeBlock: { borderTopWidth: 1, borderTopColor: colors.border },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.muted },
  groupLabel: { marginTop: 14, marginBottom: 6 },
  edit: { width: 28, alignItems: 'center', justifyContent: 'center' },
  hiddenRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 10 },
  actions: { flexDirection: 'row', gap: 10, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  prow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { width: 52, height: 40, borderRadius: 10, backgroundColor: colors.sage, alignItems: 'center', justifyContent: 'center' },
  iconLow: { backgroundColor: '#FBE3E1' },
  right: { alignItems: 'flex-end', gap: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  viewRow: { marginTop: 12 },
  calls: { flexDirection: 'row', gap: 6, marginTop: 6 },
  spend: { marginTop: -4, marginBottom: 8 },
  recipesBtn: { marginBottom: 10 },
  minus: { color: colors.destructive },
  plus: { color: colors.primary },
  struck: { textDecorationLine: 'line-through', opacity: 0.6 },
});
