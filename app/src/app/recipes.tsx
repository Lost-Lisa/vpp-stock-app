// Raw material per product: each product's variants (mix), with ratio, per-piece amounts and cost.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ProductPhoto } from '../components/ProductPhoto';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { Card, Chip, Hairline, SkeletonCard } from '../components/ui';
import { useBi } from '../lib/lang';
import { useAuth } from '../store/auth';
import { PRODUCTS } from '../store/catalog';
import { qtyText, useMaterialRates, useMaterials } from '../store/materials';
import { lineText, ratioText, recipesFor, rupee2, runningCost, useRecipes } from '../store/recipes';
import { colors, type } from '../theme/tokens';

export default function RecipesScreen() {
  const bi = useBi();
  const { can } = useAuth();
  const sheets = useSheets();
  const edit = can('materials');
  const seeCost = can('materials') || can('seeMoney');
  const all = useRecipes();
  const { materials } = useMaterials();
  const rates = useMaterialRates(seeCost);

  return (
    <Screen header={<ScreenHeader back eyebrow="कच्चा माल प्रति उत्पाद · Raw material per product" title={bi('कच्चा माल प्रति उत्पाद', 'Raw material per product')} subtitle={bi('उत्पादन जोड़ते ही यह माल स्टॉक से घटेगा', 'Used automatically when production is added')} />}>
      {!all ? (
        <SkeletonCard lines={4} />
      ) : (
        PRODUCTS.map((p) => {
          const list = recipesFor(all, p.id);
          return (
            <Card key={p.id} style={styles.card}>
              <View style={styles.head}>
                <ProductPhoto productId={p.id} width={52} height={40} />
                <Text style={[type.bodyBold, styles.flex]}>{bi(p.nameHi, p.nameEn)}</Text>
                {edit ? <Chip tone="pending" label={bi('+ तरीका', '+ Variant')} onPress={() => sheets.open({ kind: 'recipe', productId: p.id })} /> : null}
              </View>
              {list.length === 0 ? <Text style={type.small}>{bi('अभी अनुपात नहीं', 'No recipe yet')}</Text> : null}
              {list.map((r, i) => {
                const c = runningCost(r.items, rates, { labourCost: r.labourCost, otherCost: r.otherCost });
                const ratio = ratioText(r.items, materials, bi);
                return (
                  <View key={r.id}>
                    {i > 0 ? <Hairline /> : null}
                    <Pressable style={styles.recipe} disabled={!edit} onPress={() => sheets.open({ kind: 'recipe', recipe: r })} accessibilityRole={edit ? 'button' : undefined}>
                      <View style={styles.titleRow}>
                        <Text style={type.bodySemi}>{`${r.name} · ${bi(`${qtyText(r.batchQty)} पीस`, `${qtyText(r.batchQty)} pcs`)}`}</Text>
                        {r.isDefault ? <Chip tone="ok" label={bi('मुख्य', 'Default')} /> : null}
                      </View>
                      <Text style={type.small}>{r.items.map((it) => lineText(it, materials, bi) + (it.rods ? ` (${it.rods} × ${it.lengthFt} ft)` : '')).join(' · ')}</Text>
                      {ratio ? <Text style={type.small}>{bi(`अनुपात: ${ratio}`, `Ratio: ${ratio}`)}</Text> : null}
                      <Text style={type.small}>
                        {[r.labour ? bi(`${r.labour} मज़दूर`, `${r.labour} labour`) : '', seeCost && r.batchQty ? bi(`${rupee2(c.total / r.batchQty)} प्रति पीस`, `${rupee2(c.total / r.batchQty)} per piece`) : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { marginBottom: 10, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  recipe: { paddingVertical: 8, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  muted: { color: colors.mutedForeground },
});
