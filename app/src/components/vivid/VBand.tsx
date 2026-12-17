import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PhIconName } from '../../theme/phIcons';
import { colors } from '../../theme/tokens';
import { Icon } from '../Icon';
import { Text } from '../Text';

/** v2 palette, all from the concrete-neutral ramp in tokens: green is the one accent. */
export const V = {
  green: colors.primary,
  greenDark: colors.primary2,
  tint: colors.sage, // selection surface
  gold: colors.gold, // production series in charts only
  amber: colors.warning, // low / pending
  red: colors.destructive,
  bg: colors.background,
  card: colors.card,
  line: colors.border,
  ink: colors.foreground,
  ink2: colors.mutedForeground,
  ink3: colors.faint,
} as const;

/** Flat forest-green title bar: page title, optional context line, actions on the right. */
export function VBand({
  title,
  sub,
  right,
  back,
  children,
}: {
  /** kept for older call sites; the bar draws no decorative icon */
  icon?: PhIconName;
  title: string;
  sub?: string;
  right?: React.ReactNode;
  back?: boolean;
  children?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const wide = useWindowDimensions().width >= 900;
  return (
    <BandContext.Provider value={wide}>
    <View style={[styles.band, wide && styles.bandWide, { paddingTop: insets.top + (wide ? 24 : 12) }]}>
      <View style={styles.row}>
        {back ? (
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => [styles.iconBtn, pressed && styles.pressed]}>
            <Icon name="arrow-left" size={20} color={wide ? colors.foreground : colors.cream} />
          </Pressable>
        ) : null}
        <View style={styles.flex}>
          <Text style={[styles.title, wide && styles.titleWide]} numberOfLines={1}>{title}</Text>
          {sub ? <Text style={[styles.sub, wide && styles.subWide]} numberOfLines={1}>{sub}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </View>
    </BandContext.Provider>
  );
}

const BandContext = React.createContext(false);

export function BandButton({ icon, onPress, label }: { icon: PhIconName; onPress: () => void; label: string }) {
  const wide = React.useContext(BandContext);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.iconBtn, pressed && (wide ? { backgroundColor: colors.secondary } : styles.pressed)]}>
      <Icon name={icon} size={20} color={wide ? colors.mutedForeground : colors.cream} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  band: { backgroundColor: colors.primary, paddingHorizontal: 20, paddingBottom: 16 },
  bandWide: { backgroundColor: 'transparent', paddingBottom: 8 },
  titleWide: { color: colors.foreground, fontSize: 24, lineHeight: 32 },
  subWide: { color: colors.mutedForeground },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  flex: { flex: 1, minWidth: 0 },
  iconBtn: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: 'rgba(255,255,255,0.12)' },
  title: { color: colors.cream, fontSize: 20, lineHeight: 28, fontWeight: '600' },
  sub: { color: colors.cream78, fontSize: 13, lineHeight: 18, marginTop: 2 },
});
