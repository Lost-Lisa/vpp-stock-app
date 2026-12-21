// One customer search for book order, sale, quick sale and payments: type a name, phone or GSTIN;
// picking one fills name, phone, GSTIN, address and state. Shows the customer's due.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { rupee } from '../lib/format';
import { useStore } from '../store/store';
import { useSeePrices } from '../store/money';
import { Customer } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { TextField } from './Fields';
import { Text } from './Text';

export type PickedCustomer = { name: string; phone?: string; address?: string; gstin?: string; stateCode?: string; billAddress?: string; due?: number };

export function CustomerPicker({ value, onPick, error, label }: { value: string; onPick: (c: PickedCustomer) => void; error?: string; label?: string }) {
  const { findCustomers } = useStore();
  const money = useSeePrices();
  const [hits, setHits] = useState<Customer[]>([]);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => {
      findCustomers(value).then(setHits).catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [value, focus, findCustomers]);
  const exact = hits.some((h) => h.name.toLowerCase() === value.trim().toLowerCase());
  return (
    <View>
      <View onFocus={() => setFocus(true)}>
        <TextField label={label ?? 'ग्राहक · Customer (name, phone or GSTIN)'} value={value} onChangeText={(t) => onPick({ name: t })} error={error} placeholder="नाम, नंबर या GSTIN · name, phone or GSTIN" />
      </View>
      {focus && hits.length && !exact ? (
        <View style={styles.suggest}>
          {hits.map((h) => (
            <Pressable
              key={h.id}
              onPress={() => {
                onPick({ name: h.name, phone: h.phone, address: h.address, gstin: h.gstin, stateCode: h.stateCode, billAddress: h.billAddress, due: h.due });
                setFocus(false);
              }}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <View style={styles.flex}>
                <Text style={type.bodySemi} numberOfLines={1}>{h.name}</Text>
                <Text style={type.small} numberOfLines={1}>{[h.phone, h.gstin, h.address].filter(Boolean).join(' · ') || ' '}</Text>
              </View>
              {money && (h.due ?? 0) > 0 ? <Text style={[type.small, { color: colors.destructive }]}>{`due ${rupee(h.due ?? 0)}`}</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  suggest: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, marginTop: 6, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  flex: { flex: 1 },
});
