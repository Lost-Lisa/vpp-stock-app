import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import { Text } from './Text';
import { useLang } from '../lib/lang';
import { VIVID } from '../theme/design';
import { colors, radius, shadow, spacing, type } from '../theme/tokens';
import { dataAttr } from './WebPolish';

/** English micro-label (uppercase Hind). */
export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[type.labelEn, style]}>{children}</Text>;
}

/** Hindi heading + small English label; follows the language setting. */
export function Pair({ hi, en, hiStyle, enStyle }: { hi: string; en: string; hiStyle?: StyleProp<TextStyle>; enStyle?: StyleProp<TextStyle> }) {
  const { lang } = useLang();
  if (lang === 'en') return <Text style={hiStyle ?? type.h2}>{en}</Text>;
  if (lang === 'hi') return <Text style={hiStyle ?? type.h2}>{hi}</Text>;
  return (
    <>
      <Text style={hiStyle ?? type.h2}>{hi}</Text>
      <Label style={enStyle}>{en}</Label>
    </>
  );
}

export function SectionHeader({ hi, en }: { hi: string; en: string }) {
  return (
    <View style={styles.sectionRow}>
      <Pair hi={hi} en={en} />
    </View>
  );
}

export function Card({
  children,
  style,
  flush = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** true = no inner padding (rows carry their own) */
  flush?: boolean;
}) {
  return (
    <View style={[styles.card, flush && styles.cardFlush, style]} {...dataAttr({ card: '' })}>
      {children}
    </View>
  );
}

export function Hairline({ inset = false }: { inset?: boolean }) {
  return <View style={[styles.hairline, inset && styles.hairlineInset]} />;
}

type ChipTone = 'ok' | 'pending' | 'due' | 'neutral';
const chipTone: Record<ChipTone, { bg: string; fg: string }> = {
  ok: { bg: colors.primary, fg: colors.primaryForeground },
  pending: { bg: colors.accent, fg: colors.accentForeground },
  due: { bg: colors.destructive, fg: colors.destructiveForeground },
  neutral: { bg: colors.secondary, fg: colors.foreground },
};

const native = Platform.OS !== 'web';

/** Grey placeholder block that gently pulses while data loads. */
export function Skeleton({ width = '100%', height = 14, radius: r = 8, style }: { width?: ViewStyle['width']; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: native }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: colors.skeleton, opacity: pulse }, style]} />;
}

/** Fades (and lifts slightly) its children in when they first appear. */
export function FadeIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 260, delay, useNativeDriver: native }).start();
  }, [v, delay]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={[{ opacity: v, transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}

/** Card-shaped loading placeholder with a few lines. */
export function SkeletonCard({ lines = 3, style }: { lines?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.card, styles.skelCard, style]}>
      <View style={styles.skelRow}>
        <Skeleton width={42} height={42} radius={14} />
        <View style={styles.skelBody}>
          <Skeleton width="60%" height={14} />
          <Skeleton width="38%" height={11} />
        </View>
      </View>
      {Array.from({ length: Math.max(0, lines - 1) }, (_, i) => (
        <Skeleton key={i} width={i % 2 ? '72%' : '92%'} height={12} />
      ))}
    </View>
  );
}

export function Chip({
  label,
  tone = 'ok',
  onPress,
  selected,
}: {
  label: string;
  tone?: ChipTone;
  onPress?: () => void;
  selected?: boolean;
}) {
  // a choice chip (selected given) that is not chosen looks neutral, so the chosen one stands out
  const t = chipTone[selected === false && tone === 'ok' ? 'neutral' : tone];
  const body = (
    <View style={[styles.chip, { backgroundColor: t.bg, borderWidth: 1.5, borderColor: selected ? t.fg : 'transparent' }]}>
      <Text style={[type.chip, { color: t.fg }]}>{label}</Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      hitSlop={8}
      style={({ pressed }) => (pressed ? styles.pressed : undefined)}
    >
      {body}
    </Pressable>
  );
}

/** Torn-ticket red chip for dues. The notch/dot circles are the screen background. */
export function Chit({
  children,
  style,
  notch = false,
  hole = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  notch?: boolean;
  hole?: boolean;
}) {
  return (
    <View style={[styles.chit, style]}>
      {notch ? <View style={styles.chitNotch} /> : null}
      <View style={styles.chitDot} />
      {hole ? <View style={styles.chitHole} /> : null}
      {children}
    </View>
  );
}

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'danger';
const buttonTone: Record<ButtonVariant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.primary, fg: colors.primaryForeground, border: 'transparent' },
  accent: { bg: colors.accent, fg: colors.accentForeground, border: 'transparent' },
  secondary: { bg: colors.card, fg: colors.primary, border: colors.borderStrong },
  danger: { bg: colors.destructive, fg: '#ffffff', border: 'transparent' },
};

export function Button({
  hi,
  en,
  onPress,
  variant = 'primary',
  disabled,
  style,
}: {
  hi: string;
  en?: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = buttonTone[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: t.bg, borderColor: t.border },
        disabled && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Text style={[type.btn, { color: t.fg }]}>
        {hi}
        {en ? ` · ${en}` : ''}
      </Text>
    </Pressable>
  );
}

/** Five-gate "returned so far" tally. */
export function Tally({ gates, label }: { gates: number; label: string }) {
  return (
    <View style={styles.tally} accessibilityLabel={label}>
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={[styles.gate, i < gates && styles.gateOn]} />
      ))}
    </View>
  );
}

export function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return (
    <View style={styles.errorBox} accessibilityRole="alert">
      <Text style={styles.errorText}>{message}</Text>
    </View>
  );
}

export function EmptyNote({ hi, en }: { hi: string; en: string }) {
  return (
    <View style={styles.empty}>
      <Pair hi={hi} en={en} hiStyle={type.bodySemi} />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  card: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 16,
    ...shadow,
  },
  skelCard: { gap: 12, marginTop: 12 },
  skelRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  skelBody: { flex: 1, gap: 8 },
  cardFlush: { padding: 0 },
  hairline: { height: 1, backgroundColor: colors.border },
  hairlineInset: { marginHorizontal: spacing.gutter },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: VIVID ? 6 : radius.full,
    paddingHorizontal: VIVID ? 8 : 12,
    paddingVertical: VIVID ? 4 : 6,
  },
  chit: {
    backgroundColor: colors.destructive,
    borderRadius: radius.lg,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 14,
    overflow: 'hidden',
  },
  chitNotch: {
    position: 'absolute',
    top: -7.5,
    left: 8.5,
    width: 15,
    height: 15,
    borderRadius: 7.5,
    backgroundColor: colors.background,
  },
  chitDot: {
    position: 'absolute',
    top: -8,
    right: 16,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: colors.background,
  },
  chitHole: {
    position: 'absolute',
    top: 8,
    left: '50%',
    marginLeft: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.background,
  },
  btn: {
    minHeight: 54,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.8 },
  tally: { flexDirection: 'row', gap: 4 },
  gate: {
    flex: 1,
    height: 14,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  gateOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  errorBox: {
    borderWidth: 1,
    borderColor: colors.destructive,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorText: { ...type.body, color: colors.destructive },
  empty: { paddingVertical: 24, alignItems: 'center', gap: 2 },
  emptyEn: { textAlign: 'center' },
});
