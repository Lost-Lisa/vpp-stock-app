import React from 'react';
import { StyleSheet, View } from 'react-native';
import { V } from './VBand';

/**
 * Stock as two courses of bricks, laid like a wall: the bottom course fills first.
 * Ten bricks = four times the product's low-stock level; below that level the bricks turn amber.
 */
export function BrickMeter({ qty, lowAt }: { qty: number; lowAt: number }) {
  const full = Math.max(1, lowAt * 4);
  let n = Math.max(0, Math.min(10, Math.round((qty / full) * 10)));
  if (qty > 0 && n === 0) n = 1;
  const low = qty < lowAt;
  const fill = low ? V.amber : V.green;
  const course = (from: number) =>
    Array.from({ length: 5 }, (_, i) => <View key={i} style={[styles.brick, { backgroundColor: from + i < n ? fill : V.line }]} />);
  return (
    <View accessible accessibilityLabel={`${n} of 10`} style={styles.wall}>
      <View style={[styles.course, styles.offset]}>{course(5)}</View>
      <View style={styles.course}>{course(0)}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  wall: { gap: 2, width: 88 },
  course: { flexDirection: 'row', gap: 2 },
  offset: { paddingLeft: 8 },
  brick: { width: 14, height: 6, borderRadius: 1 },
});
