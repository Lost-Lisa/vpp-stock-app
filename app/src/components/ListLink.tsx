import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PhIconName } from '../theme/phIcons';
import { colors, type } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

export function ListLink({ icon, title, sub, onPress, tint = colors.sage, iconColor = colors.primary }: { icon: PhIconName; title: string; sub?: string; onPress: () => void; tint?: string; iconColor?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={[styles.icon, { backgroundColor: tint }]}>
        <Icon name={icon} size={20} color={iconColor} />
      </View>
      <View style={styles.flex}>
        <Text style={type.bodySemi} numberOfLines={1}>{title}</Text>
        {sub ? <Text style={type.small} numberOfLines={2}>{sub}</Text> : null}
      </View>
      <Icon name="caret-right" size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  icon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
});
