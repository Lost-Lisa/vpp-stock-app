// Pick a product step by step: group (Mug 1L) → type / quality batch (Premium) → colour, with stock on each colour.
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { groupIN } from '../lib/format';
import { batchOf, colourById, groupOf, lineName, productById, visibleGroups } from '../store/catalog';
import { ProductId } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { SelectField } from './Fields';
import { Text } from './Text';
import { Label } from './ui';
import { useBi } from '../lib/lang';

export function ProductPicker({ value, onChange, stock, extra }: { value: ProductId; onChange: (id: ProductId) => void; stock: (id: ProductId) => number; extra?: (id: ProductId) => string }) {
  const bi = useBi();
  // one option per group × batch: "Mug 1L Virgin", "Mug 1L Medium" … then its colours
  const lines = visibleGroups().flatMap(({ group: g, products }) =>
    g.batches
      .map((b) => ({ key: `${g.id}|${b.id}`, g, b, products: products.filter((p) => batchOf(p).id === b.id) }))
      .filter((x) => x.products.length),
  );
  const cur = `${groupOf(value).id}|${batchOf(value).id}`;
  const colours = lines.find((x) => x.key === cur)?.products ?? [];
  const curColour = productById(value).colour;
  return (
    <>
      <SelectField
        label="माल · Product"
        value={cur}
        onChange={(k) => {
          const line = lines.find((x) => x.key === k);
          const next = line?.products.find((p) => p.colour === curColour) ?? line?.products[0];
          if (next) onChange(next.id);
        }}
        options={lines.map((x) => ({
          value: x.key,
          label: `${lineName(x.g, x.b, true)} · ${lineName(x.g, x.b)}`,
          sub: `${bi('स्टॉक', 'Stock')} ${groupIN(x.products.reduce((s, p) => s + stock(p.id), 0))} · ${bi(`${x.products.length} रंग`, `${x.products.length} colours`)}${x.b.materialType ? ` · ${x.b.materialType}` : ''}`,
        }))}
      />
      <Label>{'रंग · Colour'}</Label>
      <View style={styles.row}>
        {colours.map((p) => {
          const c = colourById(p.colour);
          const on = p.id === value;
          return (
            <Pressable key={p.id} onPress={() => onChange(p.id)} accessibilityRole="button" accessibilityLabel={p.nameEn} style={[styles.colour, on && styles.colourOn]}>
              <View style={[styles.swatch, { backgroundColor: c?.hex ?? colors.faint }]} />
              <Text style={type.small}>{c ? c.en : p.nameEn}</Text>
              <Text style={[type.chip, { color: colors.mutedForeground }]}>{groupIN(stock(p.id))}</Text>
              {extra?.(p.id) ? <Text style={[type.chip, { color: colors.mutedForeground }]}>{extra(p.id)}</Text> : null}
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  colour: { alignItems: 'center', gap: 2, minWidth: 72, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  colourOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.muted },
  swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' },
});
