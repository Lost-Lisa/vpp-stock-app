// Raw material: stock of PP / HDPE granules, masterbatch, cartons…; orders waiting
// for delivery; purchase history with supplier, truck and driver; recent use.
import React, { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '../components/Icon';
import { useRouter } from 'expo-router';
import { lineText, useProdUses } from '../store/recipes';
import { ProductIcon } from '../components/ProductIcon';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, Hairline, Label, SectionHeader, SkeletonCard } from '../components/ui';
import { rupee, rupeeShort } from '../lib/format';
import { useBi } from '../lib/lang';
import { useAuth } from '../store/auth';
import { groupOfMaterial, MAT_GROUPS, Purchase, qtyText, stockLines, todayISO, UNIT_TEXT, useMaterialMoves, useMaterials, usePurchases } from '../store/materials';
import { PhIconName } from '../theme/phIcons';
import { colors, type } from '../theme/tokens';

export default function MaterialsScreen() {
  const bi = useBi();
  const { can, isAdmin } = useAuth();
  const sheets = useSheets();
  const write = can('materials');
  const seeBuys = can('materials') || can('seeMoney');
  const { materials, stock } = useMaterials();
  const { recent, open, error } = usePurchases(seeBuys);
  const moves = useMaterialMoves();
  const [filter, setFilter] = useState<string>('all');
  const uses = useProdUses(20);
  const router = useRouter();

  const lines = stock ? stockLines(materials, stock) : undefined;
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

      <SectionHeader hi="स्टॉक" en="Stock now" />
      {!lines ? (
        <SkeletonCard lines={4} />
      ) : (
        MAT_GROUPS.map((g) => ({ g, ls: lines.filter((l) => !l.m.hidden && groupOfMaterial(l.m) === g.id) })).filter((x) => x.ls.length).map(({ g, ls }) => (
        <View key={g.id}>
        <Label style={styles.groupLabel}>{bi(g.hi, g.en)}</Label>
        <Card flush>
          {ls.map((l, i) => {
            const low = l.qty <= l.m.lowAt;
            const ord = !l.size || i === ls.findIndex((x) => x.m.id === l.m.id) ? onOrder[l.m.id] : 0;
            return (
              <View key={`${l.m.id}-${l.size ?? ''}`}>
                {i > 0 ? <Hairline inset /> : null}
                <View style={styles.row}>
                  <Pressable
                    disabled={!isAdmin}
                    onPress={() => sheets.open({ kind: 'materialPhoto', material: l.m })}
                    accessibilityRole={isAdmin ? 'button' : undefined}
                    accessibilityLabel={isAdmin ? bi(`${l.m.nameHi} की फ़ोटो`, `Photo of ${l.m.nameEn}`) : undefined}
                  >
                    {l.m.photoId ? (
                      <ProductIcon photoId={l.m.photoId} width={52} height={40} radius={10} />
                    ) : (
                      <View style={[styles.icon, low && styles.iconLow]}>
                        <Icon name={isAdmin ? 'camera' : (l.m.icon as PhIconName)} size={20} color={low ? colors.destructive : colors.primary} />
                      </View>
                    )}
                  </Pressable>
                  <Pressable style={styles.rowMain} disabled={!write} onPress={() => sheets.open({ kind: 'materialUse', materialId: l.m.id })} accessibilityRole={write ? 'button' : undefined}>
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={1}>{`${bi(l.m.nameHi, l.m.nameEn)}${l.size ? ` · ${l.size}` : ''}`}</Text>
                    {ord ? <Text style={type.small}>{bi(`ऑर्डर पर ${qtyText(ord)} ${UNIT_TEXT[l.m.unit].hi}`, `${qtyText(ord)} ${UNIT_TEXT[l.m.unit].en} on order`)}</Text> : null}
                  </View>
                  {low ? <Chip tone="due" label={l.qty <= 0 ? bi('ख़त्म', 'Out') : bi('कम', 'Low')} /> : null}
                  <View style={styles.right}>
                    <Text style={type.num}>{qtyText(l.qty)}</Text>
                    <Text style={type.small}>{unitOf(l.m.id)}</Text>
                  </View>
                  </Pressable>
                  {isAdmin && (!l.size || ls.findIndex((x) => x.m.id === l.m.id) === i) ? (
                    <Pressable onPress={() => sheets.open({ kind: 'material', material: l.m })} accessibilityRole="button" accessibilityLabel={`Edit ${l.m.nameEn}`} hitSlop={8} style={styles.edit}>
                      <Icon name="pencil-simple" size={18} color={colors.mutedForeground} />
                    </Pressable>
                  ) : isAdmin ? <View style={styles.edit} /> : null}
                </View>
              </View>
            );
          })}
        </Card>
        </View>
        ))
      )}
      {isAdmin && materials.some((m) => m.hidden) ? (
        <View style={[styles.hiddenRow, styles.gap]}>
          <Text style={type.small}>{bi('छिपे हुए:', 'Hidden:')}</Text>
          {materials.filter((m) => m.hidden).map((m) => (
            <Chip key={m.id} tone="neutral" label={bi(m.nameHi, m.nameEn)} onPress={() => sheets.open({ kind: 'material', material: m })} />
          ))}
        </View>
      ) : null}
      {isAdmin ? <Button variant="secondary" hi="नया सामान जोड़ें" en="Add another material" onPress={() => sheets.open({ kind: 'material' })} style={styles.gap} /> : null}

      {seeBuys ? (
        <>
          <SectionHeader hi={`ऑर्डर, आना बाकी · ${open.length}`} en={`Ordered, not delivered · ${open.length}`} />
          <Card flush>
            {open.length === 0 ? (
              <EmptyNote hi="कोई ऑर्डर बाकी नहीं" en="No pending orders" />
            ) : (
              open.map((p, i) => (
                <View key={p.id}>
                  {i > 0 ? <Hairline inset /> : null}
                  <PurchaseRow p={p} name={nameOf(p.materialId)} onPress={write ? () => sheets.open({ kind: 'receive', purchase: p }) : undefined} action={write ? bi('आ गया?', 'Arrived?') : undefined} />
                </View>
              ))
            )}
          </Card>

          <SectionHeader hi="खरीद का इतिहास" en="Purchase history" />
          <Text style={[type.small, styles.spend]}>{bi(`इस महीने आया माल: ${rupeeShort(monthSpend)}`, `Delivered this month: ${rupeeShort(monthSpend)}`)}</Text>
          <View style={styles.chips}>
            <Chip tone={filter === 'all' ? 'ok' : 'neutral'} label={bi('सब', 'All')} onPress={() => setFilter('all')} />
            {materials.map((m) => (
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
    </Screen>
  );
}

const purposeText = (p: string | undefined, bi: (h: string, e: string) => string) =>
  p === 'adjust' ? bi('सुधार', 'Correction') : p === 'generator' ? bi('जनरेटर', 'Generator') : p === 'vehicle' ? bi('गाड़ी', 'Vehicle') : p === 'production' ? bi('उत्पादन', 'Production') : bi('इस्तेमाल', 'Used');

function PurchaseRow({ p, name, onPress, action }: { p: Purchase; name: string; onPress?: () => void; action?: string }) {
  const bi = useBi();
  const u = UNIT_TEXT[p.unit];
  const status =
    p.status === 'delivered' ? bi(`आया ${p.deliveredOn ?? ''}`, `Delivered ${p.deliveredOn ?? ''}`) : p.status === 'cancelled' ? bi('रद्द', 'Cancelled') : bi(`ऑर्डर ${p.orderedOn}`, `Ordered ${p.orderedOn}`);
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

const styles = StyleSheet.create({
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
  calls: { flexDirection: 'row', gap: 6, marginTop: 6 },
  spend: { marginTop: -4, marginBottom: 8 },
  recipesBtn: { marginBottom: 10 },
  minus: { color: colors.destructive },
  plus: { color: colors.primary },
  struck: { textDecorationLine: 'line-through', opacity: 0.6 },
});
