// Admin / store keeper: raw material for one batch of a product (a variant). Type the amounts for a
// batch (e.g. 1,000 mugs); the mix ratio, grams per piece and cost per piece are worked out.
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { backend } from '../../lib/backend';
import { parseAmount, rupee } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { PRODUCT_GROUPS, PRODUCTS, productById, productGroupById } from '../../store/catalog';
import { bumpMaterials, MatUnit, qtyText, rodKg, round3, toBase, UNIT_TEXT, useMaterialRates, useMaterials } from '../../store/materials';
import { newRecipeId, perPieceText, ratioText, Recipe, recipeOps, rupee2, runningCost, useRecipes } from '../../store/recipes';
import { colors, radius, type } from '../../theme/tokens';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { Icon } from '../Icon';
import { Text } from '../Text';
import { VariantPicker } from '../VariantPicker';
import { Toggle } from '../Toggle';
import { Button, ErrorNote } from '../ui';

interface Row {
  key: string;
  materialId: string;
  size: string;
  amount: string;
  unit: MatUnit;
  rods: string;
  lengthFt: string;
}

export function RecipeSheet({ recipe, productId, onDone }: { recipe?: Recipe; productId?: string; onDone: () => void }) {
  const bi = useBi();
  const { can, isAdmin } = useAuth();
  const { materials } = useMaterials();
  const rates = useMaterialRates(can('materials') || can('seeMoney'));
  const all = useRecipes() ?? [];
  const submit = useSubmit();

  const [pid, setPid] = useState(recipe?.productId ?? productId ?? PRODUCTS[0]?.id ?? '');
  const [name, setName] = useState(recipe?.name ?? 'Standard');
  const [batch, setBatch] = useState(String(recipe?.batchQty ?? 1000));
  const [rows, setRows] = useState<Row[]>(() =>
    (recipe?.items ?? [{ materialId: 'pp', qty: 0 }]).map((i, n) => {
      const m = materials.find((x) => x.id === i.materialId);
      return { key: `r${n}`, materialId: i.materialId, size: i.size ?? '', amount: i.qty ? String(i.qty) : '', unit: m?.unit ?? 'kg', rods: i.rods ? String(i.rods) : '', lengthFt: i.lengthFt ? String(i.lengthFt) : '' };
    }),
  );
  const [labour, setLabour] = useState(recipe?.labour ? String(recipe.labour) : '');
  const [labourCost, setLabourCost] = useState(recipe?.labourCost ? String(recipe.labourCost) : '');
  const [otherCost, setOtherCost] = useState(recipe?.otherCost ? String(recipe.otherCost) : '');
  const [isDefault, setIsDefault] = useState(recipe?.isDefault ?? !all.some((r) => r.productId === pid));
  const [note, setNote] = useState(recipe?.note ?? '');
  const [err, setErr] = useState('');

  const target = pid.startsWith('g:') ? productGroupById(pid.slice(2)) : undefined;
  const product = target ? { nameHi: `${target.nameHi} (सभी रंग)`, nameEn: `${target.nameEn} (all colours)` } : productById(pid);
  const batchQty = Math.round(parseAmount(batch));
  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  // each row in the material's base unit
  const items = rows.map((r) => {
    const m = materials.find((x) => x.id === r.materialId);
    if (!m) return { materialId: r.materialId, qty: 0 };
    const rodMode = m.id === 'saria' && (parseAmount(r.rods) > 0 || parseAmount(r.lengthFt) > 0);
    const qty = rodMode ? rodKg(r.size, parseAmount(r.rods), parseAmount(r.lengthFt)) : round3(toBase(m, parseAmount(r.amount), r.unit));
    return { materialId: m.id, size: r.size || undefined, qty, ...(rodMode ? { rods: parseAmount(r.rods), lengthFt: parseAmount(r.lengthFt) } : {}) };
  });
  const ratio = ratioText(items, materials, bi);
  const cost = runningCost(items, rates, { labourCost: parseAmount(labourCost), otherCost: parseAmount(otherCost) });
  const showCost = can('materials') || can('seeMoney');

  const save = async () => {
    if (!(batchQty > 0)) return setErr('बैच में कितने पीस · Enter how many pieces a batch makes');
    if (!items.some((i) => i.qty > 0)) return setErr('कम से कम एक माल की मात्रा लिखें · Enter at least one material amount');
    const missingSize = rows.find((r) => { const mm = materials.find((m) => m.id === r.materialId); return mm?.sizes?.length && !mm.sizes.includes(r.size) && parseAmount(r.amount || r.rods) > 0; });
    if (missingSize) return setErr('साइज़/रंग चुनें · Pick the size / colour for each material that has one');
    setErr('');
    const r: Recipe = {
      id: recipe?.id ?? newRecipeId(),
      productId: pid,
      name,
      batchQty,
      items,
      labour: parseAmount(labour),
      labourCost: parseAmount(labourCost),
      otherCost: parseAmount(otherCost),
      isDefault,
      note,
    };
    if (await submit.run(() => backend.commit(recipeOps(r, all)))) {
      bumpMaterials();
      onDone();
    }
  };
  const remove = async () => {
    if (!recipe) return;
    if (await submit.run(() => backend.commit([{ kind: 'delete', col: 'recipes', id: recipe.id }]))) {
      bumpMaterials();
      onDone();
    }
  };

  return (
    <>
      {recipe || productId ? (
        <Text style={type.bodyBold}>{bi(product.nameHi, product.nameEn)}</Text>
      ) : (
        <SelectField label="उत्पाद · Product" value={pid} onChange={setPid} options={[...PRODUCT_GROUPS.map((g) => ({ value: `g:${g.id}`, label: bi(`${g.nameHi} · सभी रंग`, `${g.nameEn} · all colours`) })), ...PRODUCTS.map((p) => ({ value: p.id, label: bi(p.nameHi, p.nameEn) }))]} />
      )}
      <TextField label="तरीके का नाम · Variant name" value={name} onChangeText={setName} placeholder="Standard / Strong mix" maxLength={30} />
      <TextField label="एक बैच में पीस · Pieces per batch" value={batch} onChangeText={setBatch} keyboardType="number-pad" hint={bi('जैसे 1000 मग, 5000 ढक्कन', 'e.g. 1,000 mugs, 5,000 caps')} />

      <Text style={[type.bodyBold, styles.section]}>{bi(`${qtyText(batchQty || 0)} पीस के लिए कच्चा माल`, `Raw material for ${qtyText(batchQty || 0)} pieces`)}</Text>
      {rows.map((r) => {
        const m = materials.find((x) => x.id === r.materialId);
        const units: MatUnit[] = m ? [m.unit, ...(m.buyUnits ?? []).map((u) => u.unit)] : [];
        const rodMode = m?.id === 'saria';
        const item = items.find((_, n) => rows[n].key === r.key);
        return (
          <View key={r.key} style={styles.row}>
            <View style={styles.rowHead}>
              <View style={styles.flex}>
                <SelectField label="माल · Material" value={r.materialId} onChange={(v) => setRow(r.key, { materialId: v, size: '', unit: materials.find((x) => x.id === v)?.unit ?? 'kg' })} options={materials.filter((m) => !m.hidden && !m.deleted).map((x) => ({ value: x.id, label: bi(x.nameHi, x.nameEn) }))} />
              </View>
              <Pressable onPress={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} accessibilityRole="button" accessibilityLabel="Remove" hitSlop={10} style={styles.remove}>
                <Icon name="trash" size={18} color={colors.destructive} />
              </Pressable>
            </View>
            {m?.sizes?.length ? <VariantPicker material={m} value={r.size} onChange={(v) => setRow(r.key, { size: v })} /> : null}
            {rodMode ? (
              <>
                <View style={styles.two}>
                  <View style={styles.flex}>
                    <TextField label="सरिया पीस · Rods" value={r.rods} onChangeText={(t) => setRow(r.key, { rods: t })} keyboardType="decimal-pad" placeholder="3" />
                  </View>
                  <View style={styles.flex}>
                    <TextField label="लंबाई · Length (ft)" value={r.lengthFt} onChangeText={(t) => setRow(r.key, { lengthFt: t })} keyboardType="decimal-pad" placeholder="7" />
                  </View>
                </View>
                <Text style={type.small}>{item?.qty ? bi(`= ${qtyText(item.qty)} किलो (वज़न d²/162 से)`, `= ${qtyText(item.qty)} kg (weight from d²/162)`) : bi('या नीचे सीधे किलो लिखें', 'or type the kg below')}</Text>
              </>
            ) : null}
            {!rodMode || !(parseAmount(r.rods) > 0) ? (
              <View style={styles.two}>
                <View style={styles.flex}>
                  <TextField label={`मात्रा · Amount (${UNIT_TEXT[r.unit].en})`} value={r.amount} onChangeText={(t) => setRow(r.key, { amount: t })} keyboardType="decimal-pad" />
                </View>
                {units.length > 1 ? (
                  <View style={styles.flex}>
                    <ChoiceRow label="इकाई · Unit" value={r.unit} onChange={(u) => setRow(r.key, { unit: u })} options={units.map((u) => ({ id: u, label: bi(UNIT_TEXT[u].hi, UNIT_TEXT[u].en) }))} />
                  </View>
                ) : null}
              </View>
            ) : null}
            {item && item.qty > 0 && batchQty > 0 && m ? (
              <Text style={type.small}>{bi('प्रति पीस ', 'Per piece ') + perPieceText(item.qty / batchQty, m.unit, bi)}</Text>
            ) : null}
          </View>
        );
      })}
      <Button variant="secondary" hi="माल जोड़ें" en="Add material" onPress={() => setRows((rs) => [...rs, { key: `r${Date.now()}`, materialId: 'masterbatch', size: '', amount: '', unit: 'kg', rods: '', lengthFt: '' }])} />
      {ratio ? (
        <View style={styles.ratio}>
          <Text style={type.small}>{bi('मिक्स अनुपात (वज़न से)', 'Mix ratio (by weight)')}</Text>
          <Text style={type.bodyBold}>{ratio}</Text>
        </View>
      ) : null}

      <Text style={[type.bodyBold, styles.section]}>{bi('मज़दूर, ख़र्च (एक बैच)', 'Labour, cost (per batch)')}</Text>
      <View style={styles.two}>
        <View style={styles.flex}>
          <TextField label="मज़दूर · Labour (people)" value={labour} onChangeText={setLabour} keyboardType="number-pad" />
        </View>
        <View style={styles.flex}>
          <TextField label="मज़दूरी · Labour cost (₹)" value={labourCost} onChangeText={setLabourCost} keyboardType="decimal-pad" />
        </View>
      </View>
      <TextField label="अन्य ख़र्च · Other running cost (₹, optional)" value={otherCost} onChangeText={setOtherCost} keyboardType="decimal-pad" hint={bi('बिजली, मोल्ड/मशीन घिसाई आदि', 'Electricity, mould and machine wear, etc.')} />
      {showCost && batchQty > 0 ? (
        <View style={styles.ratio}>
          <Text style={type.small}>{bi('बैच का ख़र्च (अभी के रेट से)', 'Batch cost (at current rates)')}</Text>
          <Text style={type.bodyBold}>{`${rupee(cost.total)} · ${rupee2(cost.total / batchQty)} ${bi('प्रति पीस', 'per piece')}`}</Text>
          {cost.missing ? <Text style={type.small}>{bi(`${cost.missing} माल का रेट नहीं (पहले खरीद दर्ज करें)`, `${cost.missing} material(s) have no rate yet (record a purchase first)`)}</Text> : null}
        </View>
      ) : null}
      <Toggle label={bi('इस उत्पाद का मुख्य तरीका', 'Default variant for this product')} on={isDefault} onChange={setIsDefault} />
      <TextField label="टिप्पणी · Note (optional)" value={note} onChangeText={setNote} maxLength={120} />
      <ErrorNote message={err || submit.error} />
      <Button hi="सेव करें" en="Save recipe" onPress={save} disabled={submit.busy} />
      {recipe && isAdmin ? <Button variant="secondary" hi="यह तरीका हटाएँ" en="Delete this variant" onPress={remove} disabled={submit.busy} style={styles.gap} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 10 },
  section: { marginTop: 12, marginBottom: 6 },
  row: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, marginBottom: 10 },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  remove: { paddingTop: 30 },
  two: { flexDirection: 'row', gap: 10 },
  ratio: { backgroundColor: colors.sage, borderRadius: 12, padding: 12, gap: 2, marginVertical: 8 },
});
