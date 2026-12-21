import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Icon } from './Icon';
import { VIVID } from '../theme/design';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLang } from '../lib/lang';
import { colors, radius, shadowLg, spacing, type } from '../theme/tokens';
import { Text } from './Text';
import { useMood } from '../store/mood';
import { dataAttr } from './WebPolish';
import { LangSwitch } from './LangSwitch';

interface Props {
  title: string;
  subtitle?: string;
  /** small uppercase line above the title */
  eyebrow?: string;
  /** round button / avatar on the right */
  right?: React.ReactNode;
  /** show a back arrow (sub-pages opened from Home / More) */
  back?: boolean;
  /** kept for older call sites (no effect) */
  brick?: boolean;
  bottomPadding?: number;
  /** hero contents: drawn on the forest-green gradient card */
  children?: React.ReactNode;
  /** hero card colours (Home: weather / festival theme); default forest green */
  heroColors?: [string, string, string];
  /** small decoration in the hero card's corner */
  heroDecor?: string;
}

/** Page header (eyebrow · title · subtitle) with an optional green hero card below it. */
export function ScreenHeader({ title, subtitle, eyebrow, right, back, children, heroColors, heroDecor }: Props) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { tr } = useLang();
  // In single-language mode the subtitle often just repeats the title: hide it then.
  const showSub = !!subtitle && tr(subtitle).toLowerCase() !== tr(title).toLowerCase();
  const wide = useWindowDimensions().width >= 900;
  const mood = useMood();
  // festivals colour every page's hero card, not only Home (classic site)
  const festive = !VIVID && mood.skin ? mood.colors : undefined;

  if (VIVID && !wide) {
    return (
      <View style={[styles.band, { paddingTop: insets.top + 12 }]}>
        <View style={styles.row}>
          {back ? (
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={({ pressed }) => [styles.backDark, pressed && { backgroundColor: 'rgba(255,255,255,0.12)' }]}
            >
              <Icon name="arrow-left" size={20} color={colors.cream} />
            </Pressable>
          ) : null}
          <View style={styles.flex}>
            {eyebrow ? <Text style={[type.eyebrow, { color: colors.cream70 }]} numberOfLines={1}>{eyebrow}</Text> : null}
            <Text style={[type.hTitle, styles.titleVivid]}>{title}</Text>
            {showSub ? <Text style={[type.hSub, styles.sub, { color: colors.cream78 }]}>{subtitle}</Text> : null}
          </View>
          {right ? <View style={styles.right}>{right}</View> : null}
        </View>
        {children ? <View style={styles.bandHero}>{children}</View> : null}
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { paddingTop: insets.top + 16 }]}>
      <View style={styles.row}>
        {back ? (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => [styles.back, pressed && { opacity: 0.6 }]}
          >
            <Icon name="arrow-left" size={22} color={colors.foreground} />
          </Pressable>
        ) : null}
        <View style={styles.flex}>
          {eyebrow ? <Text style={type.eyebrow} numberOfLines={1}>{eyebrow}</Text> : null}
          <Text style={[type.hTitle, styles.title]}>{title}</Text>
          {showSub ? <Text style={[type.hSub, styles.sub]}>{subtitle}</Text> : null}
        </View>
        {/* one language switch on every page (classic): the whole app changes at once */}
        {!VIVID ? (
          <View style={[styles.right, styles.langCol]}>
            <LangSwitch compact />
            {right}
          </View>
        ) : right ? (
          <View style={styles.right}>{right}</View>
        ) : null}
      </View>
      {children ? (
        <LinearGradient
          colors={heroColors ?? festive ?? (VIVID ? [colors.primary, colors.primary] : [colors.primary, colors.primary2, colors.primary3])}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.hero, WEB_CLIP]}
        >
          {VIVID ? null : (
            <>
              <View style={styles.glow} pointerEvents="none" />
              <View style={styles.glow2} pointerEvents="none" />
              <View style={styles.sheen} pointerEvents="none" {...dataAttr({ sheen: '' })} />
            </>
          )}
          {heroDecor ?? (festive ? mood.emoji : undefined) ? <Text style={styles.decor} pointerEvents="none">{heroDecor ?? mood.emoji}</Text> : null}
          {children}
        </LinearGradient>
      ) : null}
    </View>
  );
}

// Web: 'hidden' boxes can still be scrolled sideways by the browser when the slider inside moves;
// 'clip' cannot, so the card never shifts.
const WEB_CLIP = Platform.OS === 'web' ? ({ overflow: 'clip' } as unknown as object) : null;

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: spacing.gutter, paddingBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  right: { paddingTop: 4 },
  langCol: { alignItems: 'flex-end', gap: 8 },
  band: { backgroundColor: colors.primary, paddingHorizontal: spacing.gutter, paddingBottom: 16 },
  bandHero: { marginTop: 16 },
  backDark: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  titleVivid: { color: colors.cream, fontSize: 20, lineHeight: 28, marginTop: 2 },
  back: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  title: { marginTop: 4 },
  sub: { marginTop: 4 },
  hero: { borderRadius: radius.xl, padding: 20, marginTop: 20, overflow: 'hidden', ...shadowLg },
  decor: { position: 'absolute', right: 14, top: 8, fontSize: 30, opacity: 0.9 },
  glow2: { position: 'absolute', width: 180, height: 180, borderRadius: 90, left: -60, bottom: -110, backgroundColor: 'rgba(232, 201, 87, 0.12)' },
  sheen: { position: 'absolute', top: -40, bottom: -40, left: 0, width: 70, backgroundColor: 'rgba(255, 255, 255, 0.06)', transform: [{ translateX: -200 }] },
  glow: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    right: -70,
    top: -90,
    backgroundColor: 'rgba(166, 201, 109, 0.16)',
  },
});
