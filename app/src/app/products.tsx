import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ProductPhoto } from '../components/ProductPhoto';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, FadeIn, Hairline } from '../components/ui';
import { Icon } from '../components/Icon';
import { QualityTag } from '../components/QualityTag';
import { VIVID } from '../theme/design';
import { groupIN } from '../lib/format';
import { useBi, useLang } from '../lib/lang';
import { useMaterials } from '../store/materials';
import { Product } from '../store/types';
import { useAuth } from '../store/auth';
import { allProducts, batchOf, lineName, productTitle, PRODUCT_CATEGORIES, PRODUCT_GROUPS, categoryOf, productsInGroup } from '../store/catalog';
import { stockOf } from '../store/selectors';
import { useStore } from '../store/store';
import { colors, type } from '../theme/tokens';

/** Admin: the product list — add products, change names, details, icon or photo, hide old ones. */
export default function ProductsScreen() {
  return VIVID ? <FlatProducts /> : <GroupedProducts />;
}

/** Classic site: products by group, each group with its batches and an "edit group" button. */
function GroupedProducts() {
  const bi = useBi();
  const { data, env } = useStore();
  const { isAdmin } = useAuth();
  const sheets = useSheets();
  void data.catalog; // re-render when the list changes
  void data.groups;
  const groups = PRODUCT_GROUPS.map((g) => ({ g, list: productsInGroup(g.id, true) })).filter((x) => x.list.length);
  const { saveProduct } = useStore();
  const { materials } = useMaterials();
  const { lang } = useLang();
  const [sure, setSure] = useState('');
  const [err, setErr] = useState('');
  const toggleHide = (p: Product) => saveProduct({ ...p, hidden: !p.hidden || undefined }).catch((e: Error) => setErr(e.message));
  // removing: only when nothing is left in stock, and asked twice; old sales and production keep the name
  const remove = (p: Product) => {
    if (stockOf(data, p.id) > 0) return setErr(bi(`${p.nameHi}: स्टॉक ${groupIN(stockOf(data, p.id))} बाकी है। पहले बेचें या रिजेक्ट करें, या छुपाएँ।`, `${p.nameEn} still has ${groupIN(stockOf(data, p.id))} in stock. Sell or reject it first, or hide it.`));
    if (sure !== p.id) return setSure(p.id);
    setSure('');
    setErr('');
    saveProduct({ ...p, deleted: true, hidden: true }).catch((e: Error) => setErr(e.message));
  };
  return (
    <Screen header={<ScreenHeader back eyebrow="उत्पाद · Products" title={bi('उत्पाद सूची', 'Product list')} subtitle={env === 'test' ? 'टेस्ट डेटा · Test data' : 'समूह, बैच, रंग · groups, batches and colours'} />}>
      {isAdmin ? <Button variant="accent" hi="नया उत्पाद जोड़ें" en="Add product" onPress={() => sheets.open({ kind: 'product' })} /> : null}
      {groups.length === 0 ? (
        <Card style={styles.gap}>
          <EmptyNote hi="कोई उत्पाद नहीं" en="No products" />
        </Card>
      ) : null}
      {groups.map(({ g, list }, gi) => {
        const cat = PRODUCT_CATEGORIES.find((c) => c.id === g.category);
        return (
          <FadeIn key={g.id} delay={50 * gi}>
            <Card flush style={styles.gap}>
              <View style={styles.groupHead}>
                <View style={styles.flex}>
                  <Text style={type.eyebrow}>{bi(`${cat?.hi ?? ''} · ${list.length} रंग`, `${cat?.en ?? ''} · ${list.length} colours`)}</Text>
                  <Text style={type.h2}>{bi(g.nameHi, g.nameEn)}</Text>
                  <View style={styles.tags}>
                    {g.batches.map((b) => (
                      <QualityTag key={b.id} quality={b.quality} label={`${b.name}${b.standard ? ' ★' : ''}`} />
                    ))}
                  </View>
                </View>
                {isAdmin ? <Chip tone="neutral" label={bi('समूह बदलें', 'Edit group')} onPress={() => sheets.open({ kind: 'group', group: g })} /> : null}
              </View>
              {g.batches.map((b) => {
                const inB = list.filter((p) => batchOf(p).id === b.id);
                if (!inB.length && !isAdmin) return null;
                const mat = b.materialId ? materials.find((m) => m.id === b.materialId) : undefined;
                return (
                  <View key={b.id}>
                    <Hairline />
                    <View style={styles.batchHead}>
                      <QualityTag quality={b.quality} label={lineName(g, b)} />
                      <Text style={[type.small, styles.flex]} numberOfLines={1}>
                        {[mat ? bi(mat.nameHi, mat.nameEn) : '', b.materialType, bi(`${inB.length} रंग`, `${inB.length} colours`)].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    {inB.map((p) => (
                      <View key={p.id}>
                        <Hairline inset />
                        <View style={[styles.row, p.hidden && styles.dim]}>
                          <Pressable
                            disabled={!isAdmin}
                            onPress={() => sheets.open({ kind: 'product', product: p })}
                            accessibilityRole="button"
                            accessibilityLabel={`Edit ${p.nameEn}`}
                            style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}
                          >
                            <ProductPhoto productId={p.id} width={56} height={44} />
                            <View style={styles.flex}>
                              <Text style={type.bodySemi} numberOfLines={1}>{productTitle(p, lang === 'hi')}</Text>
                              <Text style={type.small} numberOfLines={1}>{bi(`स्टॉक ${groupIN(stockOf(data, p.id))} ${p.unit}`, `Stock ${groupIN(stockOf(data, p.id))} ${p.unit}`)}</Text>
                            </View>
                          </Pressable>
                          {isAdmin ? (
                            <>
                              <Chip tone="neutral" label={p.hidden ? bi('दिखाएँ', 'Show') : bi('छुपाएँ', 'Hide')} onPress={() => toggleHide(p)} />
                              <Chip
                                tone={sure === p.id ? 'due' : 'neutral'}
                                label={sure === p.id ? bi('पक्का हटाएँ?', 'Sure? Remove') : bi('हटाएँ', 'Remove')}
                                onPress={() => remove(p)}
                              />
                            </>
                          ) : p.hidden ? (
                            <Chip tone="neutral" label="छुपा · Hidden" />
                          ) : null}
                        </View>
                      </View>
                    ))}
                    {isAdmin && list[0] ? (
                      <Pressable onPress={() => sheets.open({ kind: 'product', copyOf: inB[0] ?? list[0], batchId: b.id })} accessibilityRole="button" style={({ pressed }) => [styles.addRow, pressed && styles.pressed]}>
                        <Icon name="plus" size={16} color={colors.primary} />
                        <Text style={[type.bodySemi, { color: colors.primary }]}>{bi(`${lineName(g, b, true)} में नया रंग`, `Add a colour to ${lineName(g, b)}`)}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
              <ErrorNote message={err} />
            </Card>
          </FadeIn>
        );
      })}
    </Screen>
  );
}

/** Vivid site: the original flat list. */
function FlatProducts() {
  const bi = useBi();
  const { data, env } = useStore();
  const { isAdmin } = useAuth();
  const sheets = useSheets();
  void data.catalog; // re-render when the list changes
  const list = allProducts();
  return (
    <Screen header={<ScreenHeader back eyebrow="उत्पाद · Products" title={bi('उत्पाद सूची', 'Product list')} subtitle={env === 'test' ? 'टेस्ट डेटा · Test data' : 'नाम, विवरण, आइकन और फ़ोटो · names, details, icon and photo'} />}>
      {isAdmin ? <Button variant="accent" hi="नया उत्पाद जोड़ें" en="Add product" onPress={() => sheets.open({ kind: 'product' })} /> : null}
      <Card flush style={styles.gap}>
        {list.length === 0 ? (
          <EmptyNote hi="कोई उत्पाद नहीं" en="No products" />
        ) : (
          list.map((p, i) => {
            const cat = PRODUCT_CATEGORIES.find((c) => c.id === categoryOf(p));
            return (
              <View key={p.id}>
                {i > 0 ? <Hairline inset /> : null}
                <Pressable
                  disabled={!isAdmin}
                  onPress={() => sheets.open({ kind: 'product', product: p })}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${p.nameEn}`}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed, p.hidden && styles.dim]}
                >
                  <ProductPhoto productId={p.id} width={64} height={48} />
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={1}>{p.nameHi}</Text>
                    <Text style={type.small} numberOfLines={1}>{[p.nameEn, p.note].filter(Boolean).join(' · ')}</Text>
                    <Text style={type.small} numberOfLines={1}>{bi(`${cat?.hi ?? ''} · स्टॉक ${groupIN(stockOf(data, p.id))} ${p.unit}`, `${cat?.en ?? ''} · Stock ${groupIN(stockOf(data, p.id))} ${p.unit}`)}</Text>
                  </View>
                  {p.hidden ? <Chip tone="neutral" label="छुपा · Hidden" /> : null}
                </Pressable>
              </View>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  pressed: { opacity: 0.75 },
  dim: { opacity: 0.6 },
  groupHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  batchHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 14 },
});
