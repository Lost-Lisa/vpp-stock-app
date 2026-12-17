import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useStore } from '../store/store';
import { VIVID } from '../theme/design';
import { colors, radius, type } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';
import { useBi } from '../lib/lang';

const ago = (d: Date | null): [string, string] => {
  if (!d) return ['अभी नहीं', 'not yet'];
  const m = Math.floor((Date.now() - d.getTime()) / 60000);
  if (m < 1) return ['अभी', 'just now'];
  if (m < 60) return [`${m} मिनट पहले`, `${m} min ago`];
  const h = Math.floor(m / 60);
  return h < 24 ? [`${h} घंटे पहले`, `${h} h ago`] : [`${Math.floor(h / 24)} दिन पहले`, `${Math.floor(h / 24)} d ago`];
};

/** Low-data mode: when the data was last fetched, with a refresh button. Hidden in live mode. */
export function SyncLine() {
  const { live, lastSync, syncing, refresh, pending } = useStore();
  const bi = useBi();
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
  if (live) return null;
  return (
    <View style={styles.row}>
      <Text style={[type.small, styles.flex]} numberOfLines={1}>
        {(() => {
          const [h, e] = ago(lastSync);
          return bi(`अपडेट ${h}${pending ? `, ${pending} बाकी` : ''}`, `Updated ${e}${pending ? `, ${pending} pending` : ''}`);
        })()}
      </Text>
      <Pressable onPress={() => refresh()} disabled={syncing} accessibilityRole="button" accessibilityLabel="Refresh" style={({ pressed }) => [styles.btn, pressed && { opacity: 0.6 }]}>
        {syncing ? <ActivityIndicator size="small" color={colors.primary} /> : <Icon name="clock-counter-clockwise" size={14} color={colors.primary} />}
        <Text style={[type.chip, { color: colors.primary }]}>ताज़ा करें · Refresh</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  flex: { flex: 1 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 32, borderRadius: VIVID ? radius.sm : radius.full, backgroundColor: colors.sage },
});
