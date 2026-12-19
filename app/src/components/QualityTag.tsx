import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BatchQuality } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

const QUALITY_LOOK: Record<BatchQuality, { bg: string; fg: string }> = {
  standard: { bg: colors.sage, fg: colors.success },
  premium: { bg: '#f6e7bd', fg: '#7a5a06' },
  economy: { bg: '#e4ecf2', fg: '#2f5a75' },
  other: { bg: colors.secondary, fg: colors.foreground },
};

export function QualityTag({ quality, label }: { quality: BatchQuality; label: string }) {
  const l = QUALITY_LOOK[quality] ?? QUALITY_LOOK.other;
  return (
    <View style={[styles.tag, { backgroundColor: l.bg }]}>
      <Icon name="seal-check" size={12} color={l.fg} />
      <Text style={[type.chip, { color: l.fg }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: radius.full, paddingHorizontal: 8, paddingVertical: 3 },
});
