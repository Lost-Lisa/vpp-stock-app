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
import { colourById, visibleGroups } from '../store/catalog';
import { qtyText, useMaterialRates, useMaterials } from '../store/materials';
import { groupKey, lineText, ratioText, Recipe, recipesFor, rupee2, runningCost, useRecipes } from '../store/recipes';
import { colors, type } from '../theme/tokens';
import { useSeePrices } from '../store/money';

export default function RecipesScreen() {
  const bi = useBi();
  const { can } = useAuth();
  const sheets = useSheets();
  const edit = can('recipes');
  const seeCost = useSeePrices();
  const all = useRecipes();
  const { materials } = useMaterials();
  const rates = useMaterialRates(seeCost);

  return (
    <Screen header={<ScreenHeader back eyebrow="कच्चा माल प्रति उत्पाद · Raw material per product" title={bi('कच्चा माल प्रति उत्पाद', 'Raw material per product')} subtitle={bi('उत्पादन जोड़ते ही यह माल स्टॉक से घटेगा', 'Used automatically when production is added')} />}>
      {!all ? (
        <SkeletonCard lines={4} />
      ) : (
        visibleGroups().map(({ group: g, products }) => {
          const shared = recipesFor(all, groupKey(g.id));
          const own = products.filter((p) => all.some((r) => r.productId === p.id));
          const row = (r: Recipe, i: number, tag?: string) => {
            const c = runningCost(r.items, rates, { labourCost: r.labourCost, otherCost: r.otherCost });
            const ratio = ratioText(r.items, materials, bi);
            return (
              <View key={r.id}>
                {i > 0 ? <Hairline /> : null}
                <Pressable style={styles.recipe} disabled={!edit} onPress={() => sheets.open({ kind: 'recipe', recipe: r })} accessibilityRole={edit ? 'button' : undefined}>
                  <View style={styles.titleRow}>
                    <Text style={type.bodySemi}>{`${tag ? `${tag} · ` : ''}${r.name} · ${bi(`${qtyText(r.batchQty)} पीस`, `${qtyText(r.batchQty)} pcs`)}`}</Text>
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
          };
          return (
            <Card key={g.id} style={styles.card}>
              <View style={styles.head}>
                {products[0] ? <ProductPhoto productId={products[0].id} width={52} height={40} /> : null}
                <View style={styles.flex}>
                  <Text style={type.bodyBold}>{bi(g.nameHi, g.nameEn)}</Text>
                  <Text style={type.small}>{bi(`${products.length} रंग · एक तरीका सब रंगों पर`, `${products.length} colours · one recipe serves all`)}</Text>
                </View>
                {edit ? <Chip tone="pending" label={bi('+ तरीका', '+ Variant')} onPress={() => sheets.open({ kind: 'recipe', productId: groupKey(g.id) })} /> : null}
              </View>
              {shared.length === 0 && own.length === 0 ? <Text style={type.small}>{bi('अभी अनुपात नहीं', 'No recipe yet')}</Text> : null}
              {shared.map((r, i) => row(r, i))}
              {own.flatMap((p) => all.filter((r) => r.productId === p.id).map((r, i) => row(r, i + shared.length, bi(`सिर्फ़ ${colourById(p.colour)?.hi ?? p.nameHi}`, `${colourById(p.colour)?.en ?? p.nameEn} only`))))}
              {edit && products.length > 1 ? (
                <View style={styles.chips}>
                  {products.map((p) => (
                    <Chip key={p.id} tone="neutral" label={bi(`+ ${colourById(p.colour)?.hi ?? p.nameHi} अलग`, `+ ${colourById(p.colour)?.en ?? p.nameEn} only`)} onPress={() => sheets.open({ kind: 'recipe', productId: p.id })} />
                  ))}
                </View>
              ) : null}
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  muted: { color: colors.mutedForeground },
});
