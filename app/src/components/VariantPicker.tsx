// Pick a raw material's stock line step by step: type first, then that type's colours, then its sizes.
// The result is the line text ("Virgin · Red · 3 mm") used as the stock key everywhere.
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useBi } from '../lib/lang';
import { Material, qtyText, stockKey, typesOf, variantOf } from '../store/materials';
import { colors, type } from '../theme/tokens';
import { Text } from './Text';
import { Chip } from './ui';

export function VariantPicker({ material: m, value, onChange, stock }: { material: Material; value: string; onChange: (v: string) => void; stock?: Record<string, number> }) {
  const bi = useBi();
  if (!m.sizes?.length) return null;
  const types = typesOf(m);
  const parts = value ? value.split(' · ') : [];
  const t = types.length ? types.find((x) => x.name === parts[0]) : undefined;
  const rest = types.length ? parts.slice(1) : parts;
  const colours = types.length ? (t?.colours ?? []) : (m.colours ?? []);
  const sizes = types.length ? (t?.sizes ?? []) : (m.rawSizes ?? (m.colours ? [] : m.sizes));
  const colour = colours.length ? rest.find((x) => colours.includes(x)) : undefined;
  const size = sizes.length ? rest.find((x) => sizes.includes(x)) : undefined;
  const set = (tn: string | undefined, c: string | undefined, s: string | undefined) => onChange(variantOf([tn, c, s]));
  const qty = (v: string) => (stock ? stock[stockKey(m.id, v)] ?? 0 : undefined);
  const row = (label: string, list: string[], on: string | undefined, pick: (x: string) => void, full?: (x: string) => string) => (
    <View style={styles.block}>
      <Text style={type.small}>{label}</Text>
      <View style={styles.row}>
        {list.map((x) => {
          const q = full ? qty(full(x)) : undefined;
          return <Chip key={x} tone={on === x ? 'ok' : 'neutral'} selected={on === x} label={q !== undefined ? `${x} · ${qtyText(q)}` : x} onPress={() => pick(x)} />;
        })}
      </View>
    </View>
  );
  const typeName = types.length ? t?.name : undefined;
  const last = sizes.length ? 'size' : 'colour';
  return (
    <View style={styles.wrap}>
      {types.length ? row(bi('टाइप', 'Type'), types.map((x) => x.name), t?.name, (x) => set(x, undefined, undefined)) : null}
      {(!types.length || t) && colours.length
        ? row(bi('रंग', 'Colour'), colours, colour, (x) => set(typeName, x, size), last === 'colour' ? (x) => variantOf([typeName, x]) : undefined)
        : null}
      {(!types.length || t) && sizes.length && (!colours.length || colour)
        ? row(bi('साइज़ / ग्रेड', 'Size / grade'), sizes, size, (x) => set(typeName, colour, x), (x) => variantOf([typeName, colour, x]))
        : null}
      {value && !m.sizes.includes(value) ? <Text style={[type.small, { color: colors.warning }]}>{bi('पूरा चुनें', 'Finish picking')}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  block: { gap: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
