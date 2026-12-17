import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, type } from '../theme/tokens';
import { Text } from './Text';

/** On/off switch row. */
export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable
      onPress={() => onChange(!on)}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={styles.toggleRow}
    >
      <Text style={[type.body, styles.flex]}>{label}</Text>
      <View style={[styles.track, on && styles.trackOn]}>
        <View style={[styles.knob, on && styles.knobOn]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  track: { width: 44, height: 26, borderRadius: 13, backgroundColor: colors.muted, padding: 3, borderWidth: 1, borderColor: colors.border },
  trackOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.card },
  knobOn: { transform: [{ translateX: 18 }] },
});
