// Inside "Add production": which recipe variant, the raw material it will take out of stock, labour,
// and the running cost. "Auto-use raw material" is on by default.
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { parseAmount } from '../lib/format';
import { useAuth } from '../store/auth';
import { qtyText, stockKey, UNIT_TEXT, useMaterialRates, useMaterials } from '../store/materials';
import { lineText, recipesFor, rupee2, runningCost, scale, UsePlan, useRecipes } from '../store/recipes';
import { colors, radius, type } from '../theme/tokens';
import { ChoiceRow, TextField } from './Fields';
import { Text } from './Text';
import { Toggle } from './Toggle';
import { useSeePrices } from '../store/money';
import { useStockRules } from '../store/flags';

export function ProductionUse({ productId, qty, onPlan }: { productId: string; qty: number; onPlan: (p: UsePlan | null) => void }) {
  const bi = useBi();
  const seeCost = useSeePrices();
  const all = useRecipes();
  const recipes = recipesFor(all, productId);
  const { materials, stock } = useMaterials();
  const rates = useMaterialRates(seeCost);

  const [autoIn, setAuto] = useState(true);
  // with Block negative stock on, raw material is always used
  const { blockNegative } = useStockRules();
  const auto = blockNegative || autoIn;
  const [rid, setRid] = useState('');
  const recipe = recipes.find((r) => r.id === rid) ?? recipes[0];
  const scaled = useMemo(() => (recipe && qty > 0 ? scale(recipe, qty) : null), [recipe, qty]);

  const [labourIn, setLabourIn] = useState<string | null>(null);

  // new product or variant: start again from the recipe
  useEffect(() => {
    setLabourIn(null);
  }, [productId, rid]);

  const labour = labourIn !== null ? Math.round(parseAmount(labourIn)) : (scaled?.labour ?? 0);
  const labourCost = scaled && recipe?.labour ? Math.round((scaled.labourCost * labour) / Math.max(1, scaled.labour)) : (scaled?.labourCost ?? 0);

  const plan: UsePlan | null =
    auto && recipe && scaled
      ? { recipe, lines: scaled.lines, labour, labourCost, otherCost: scaled.otherCost, rates: seeCost ? rates : undefined }
      : null;
  const planKey = JSON.stringify(plan && { r: plan.recipe?.id, l: plan.lines, lb: plan.labour, c: seeCost ? Object.keys(rates).length : 0 });
  useEffect(() => {
    onPlan(plan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planKey]);

  if (!all) return null;
  if (!recipes.length) {
    return (
      <View style={styles.box}>
        <Text style={type.small}>{bi('इस उत्पाद का कच्चा माल अनुपात नहीं बना। एडमिन: और → कच्चा माल प्रति उत्पाद।', 'No raw material recipe for this product yet. Admin: More → Raw material per product.')}</Text>
      </View>
    );
  }

  const cost = plan && seeCost ? runningCost(plan.lines, rates, { labourCost: plan.labourCost, otherCost: plan.otherCost }) : null;

  return (
    <View style={styles.box}>
      {blockNegative ? null : <Toggle label={bi('कच्चा माल अपने आप घटाएँ', 'Auto-use raw material')} on={auto} onChange={setAuto} />}
      {auto ? (
        <>
          {recipes.length > 1 ? <ChoiceRow label="तरीका · Variant" value={recipe?.id ?? ''} onChange={setRid} options={recipes.map((r) => ({ id: r.id, label: r.name }))} /> : null}
          {!scaled ? (
            <Text style={type.small}>{bi('मात्रा लिखें, कच्चा माल यहाँ दिखेगा', 'Enter the quantity to see the raw material')}</Text>
          ) : (
            <>
              <Text style={[type.small, styles.head]}>{bi(`${qtyText(qty)} के लिए स्टॉक से जाएगा:`, `Will be taken from stock for ${qtyText(qty)}:`)}</Text>
              {scaled.lines.map((l) => {
                const have = stock?.[stockKey(l.materialId, l.size)] ?? 0;
                const short = have < l.qty;
                const m = materials.find((x) => x.id === l.materialId);
                return (
                  <View key={`${l.materialId}${l.size ?? ''}`} style={styles.line}>
                    <Text style={[type.body, styles.flex]} numberOfLines={1}>{lineText(l, materials, bi)}</Text>
                    {short ? <Text style={[type.small, styles.warn]}>{bi(`स्टॉक ${qtyText(have)}`, `stock ${qtyText(have)}`)}{m ? ` ${UNIT_TEXT[m.unit].en}` : ''}</Text> : null}
                  </View>
                );
              })}
              {scaled.lines.some((l) => (stock?.[stockKey(l.materialId, l.size)] ?? 0) < l.qty) ? (
                <Text style={[type.small, styles.warn]}>{blockNegative ? bi('कच्चा माल कम है: पहले खरीद दर्ज करें, तभी सेव होगा', 'Not enough raw material: record the purchase first, then this can be saved') : bi('कुछ माल स्टॉक से कम है; सेव होगा पर फ़्लैग बनेगा, खरीद दर्ज करें', 'Some material is short; it saves but a flag is recorded, record the purchase')}</Text>
              ) : null}

              <TextField label="मज़दूर · Labour (people)" value={labourIn ?? String(labour || '')} onChangeText={setLabourIn} keyboardType="number-pad" />

              {cost ? (
                <View style={styles.cost}>
                  <Text style={type.small}>{bi('चलाने का ख़र्च (अनुमान)', 'Running cost (estimate)')}</Text>
                  <Text style={type.midNum}>{rupee(cost.total)}</Text>
                  <Text style={type.small}>
                    {bi(
                      `माल ${rupee(cost.material)} · मज़दूरी ${rupee(labourCost)} · अन्य ${rupee(scaled.otherCost)} · ${rupee2(cost.total / qty)} प्रति पीस`,
                      `Material ${rupee(cost.material)} · Labour ${rupee(labourCost)} · Other ${rupee(scaled.otherCost)} · ${rupee2(cost.total / qty)} per piece`,
                    )}
                  </Text>
                  {cost.missing ? <Text style={type.small}>{bi(`${cost.missing} माल का रेट नहीं (कोई खरीद नहीं)`, `${cost.missing} material(s) have no rate yet (no purchase)`)}</Text> : null}
                </View>
              ) : null}
            </>
          )}
        </>
      ) : (
        <Text style={type.small}>{bi('कच्चा माल नहीं घटेगा', 'Raw material stock will not change')}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, gap: 6, marginVertical: 8 },
  head: { marginTop: 4 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  warn: { color: colors.destructive },
  cost: { backgroundColor: colors.sage, borderRadius: 12, padding: 12, gap: 2, marginTop: 6 },
});
