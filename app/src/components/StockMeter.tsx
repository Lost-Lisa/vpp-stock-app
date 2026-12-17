import React from 'react';
import { StyleSheet, View } from 'react-native';
import { groupIN } from '../lib/format';
import { productById } from '../store/catalog';
import { ProductId } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

export type StockState = 'ok' | 'low' | 'out';
export function stockState(productId: ProductId, qty: number): StockState {
  if (qty <= 0) return 'out';
  return qty < productById(productId).lowStockAt ? 'low' : 'ok';
}

const LOOK: Record<StockState, { bar: string; bg: string; fg: string; label: string }> = {
  ok: { bar: colors.success, bg: colors.sage, fg: colors.success, label: 'पर्याप्त · In stock' },
  low: { bar: colors.warning, bg: '#fbe8d6', fg: '#a65a12', label: 'कम स्टॉक · Low' },
  out: { bar: colors.destructive, bg: '#f6dcd8', fg: colors.destructive, label: 'खत्म · Out' },
};

export function StatusPill({ state }: { state: StockState }) {
  const l = LOOK[state];
  return (
    <View style={[styles.pill, { backgroundColor: l.bg }]}>
      <Icon name={state === 'ok' ? 'check-circle' : 'warning'} size={13} color={l.fg} />
      <Text style={[type.chip, { color: l.fg }]}>{l.label}</Text>
    </View>
  );
}

/** Progress bar of stock vs. a comfortable level (4× the low-stock mark) with a status pill. */
export function StockMeter({ productId, qty }: { productId: ProductId; qty: number }) {
  const state = stockState(productId, qty);
  const comfort = productById(productId).lowStockAt * 4;
  const pct = state === 'out' ? 4 : Math.max(6, Math.min(100, Math.round((qty / comfort) * 100)));
  return (
    <View style={styles.wrap}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: LOOK[state].bar }]} />
      </View>
      <View style={styles.row}>
        <Text style={type.small}>{`${groupIN(qty)} ${productById(productId).unit}`}</Text>
        <StatusPill state={state} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12, gap: 10 },
  track: { height: 6, borderRadius: 4, backgroundColor: colors.muted, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: radius.full, paddingHorizontal: 10, paddingVertical: 5 },
});
