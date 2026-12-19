// VPP theme v2: forest green + warm ivory (from the React UI handoff and the
// LedgerOne export). System fonts only, so nothing extra downloads before the first screen.
import { Platform, StyleSheet, TextStyle, ViewStyle } from 'react-native';
import { VIVID } from './design';

const baseColors = {
  background: '#f5f2e8', // ivory canvas
  foreground: '#1d2922', // ink
  primary: '#0d3b2b', // forest
  primary2: '#14533a',
  primary3: '#1e6b4a',
  primaryForeground: '#ffffff',
  secondary: '#eef0e6', // neutral chip / tile
  muted: '#eef0e6',
  mutedForeground: '#778078',
  accent: '#ef8b36', // saffron (pending, highlights)
  accentForeground: '#ffffff',
  destructive: '#bc5447',
  destructiveForeground: '#ffffff',
  card: '#fffefa',
  border: '#e8e8dc',
  borderStrong: '#d6dccb',
  input: '#ffffff',

  sage: '#dce8c8',
  lime: '#d8e6b7',
  leaf: '#a6c96d',
  gold: '#e8c957',
  success: '#17643f',
  warning: '#e98a33',
  tileGreen: '#17643f',
  tileOrange: '#e98a33',
  tileBlue: '#4f8da0',
  tileViolet: '#7b6a9f',
  skeleton: '#e7e6dc',

  // text on the green hero
  cream: '#fffefa',
  cream85: 'rgba(255, 254, 250, 0.85)',
  cream80: 'rgba(255, 254, 250, 0.8)',
  cream78: 'rgba(255, 254, 250, 0.78)',
  cream70: 'rgba(255, 254, 250, 0.7)',
  whatsapp: '#25a55f',
  botBubble: '#ddf2e5',
  white: '#ffffff',
  overlay: 'rgba(13, 30, 22, 0.45)',
  gridLine: '#ffffff',
  faint: '#9aa093',
} as const;

// v2 (vivid) after the unslop pass: neutrals like cured fly-ash concrete, forest green as the one
// accent, gold only for the production series in charts, amber only for "pending / low".
const vividColors: Partial<Record<keyof typeof baseColors, string>> = {
  background: '#f3f2ee',
  foreground: '#1f2421',
  primary: '#1d5e2c',
  primary2: '#184f25',
  primary3: '#14431f',
  secondary: '#eae9e3',
  muted: '#eae9e3',
  mutedForeground: '#656a64',
  faint: '#8b8f88',
  accent: '#a8661b',
  destructive: '#ad4636',
  card: '#fbfbf9',
  border: '#e2e1db',
  borderStrong: '#d2d1ca',
  sage: '#e3eadf',
  lime: '#e3eadf',
  leaf: '#5b8f3b',
  gold: '#d9a520',
  success: '#2f6b3a',
  warning: '#a8661b',
  tileGreen: '#1d5e2c',
  tileOrange: '#1d5e2c',
  tileBlue: '#1d5e2c',
  tileViolet: '#1d5e2c',
  skeleton: '#e6e5df',
};

export const colors = (VIVID ? { ...baseColors, ...vividColors } : baseColors) as { readonly [K in keyof typeof baseColors]: string };

const baseRadius = {
  xs: 6,
  sm: 12,
  md: 16, // inputs, buttons
  lg: 22, // cards
  xl: 28, // hero
  xxl: 30, // sheet top
  full: 999,
} as const;

export const radius = (VIVID ? { xs: 4, sm: 8, md: 10, lg: 14, xl: 16, xxl: 20, full: 999 } : baseRadius) as { readonly [K in keyof typeof baseRadius]: number };

const SYSTEM = Platform.select({
  web: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Devanagari", "Nirmala UI", "Helvetica Neue", Arial, sans-serif',
  default: undefined,
});

/** All system fonts; weight carries the hierarchy. */
export const fonts = {
  body: SYSTEM,
  bodySemi: SYSTEM,
  bodyBold: SYSTEM,
  bodyHeavy: SYSTEM,
  headingMedium: SYSTEM,
  headingSemi: SYSTEM,
  headingBold: SYSTEM,
} as const;

export const spacing = { gutter: 20 } as const;

// classic: two soft layers (a tight contact shadow + a wide ambient one) read as depth without grey haze
export const shadow: ViewStyle = { boxShadow: VIVID ? '0 1px 2px rgba(31, 36, 33, 0.05)' : '0 1px 2px rgba(20, 44, 32, 0.05), 0 10px 28px -6px rgba(20, 44, 32, 0.09)' };
export const shadowLg: ViewStyle = { boxShadow: VIVID ? '0 4px 12px rgba(31, 36, 33, 0.06)' : '0 2px 6px rgba(13, 59, 43, 0.10), 0 24px 48px -12px rgba(13, 59, 43, 0.32)' };

const tabular: TextStyle['fontVariant'] = ['tabular-nums'];
const f = (size: number, line: number, weight: TextStyle['fontWeight'], extra: TextStyle = {}): TextStyle => ({
  fontFamily: SYSTEM,
  fontSize: size,
  lineHeight: line,
  fontWeight: weight,
  ...extra,
});

// Devanagari needs generous line heights so matras never clip.
const classicType = {
  hTitle: f(30, 40, '800', { letterSpacing: -0.6, color: colors.foreground }),
  hSub: f(14, 20, '400', { color: colors.mutedForeground }),
  eyebrow: f(12, 16, '700', { textTransform: 'uppercase', letterSpacing: 1, color: colors.mutedForeground }),
  labelEn: f(11, 16, '700', { textTransform: 'uppercase', letterSpacing: 0.8, color: colors.mutedForeground }),
  h2: f(19, 27, '800', { letterSpacing: -0.2, color: colors.foreground }),
  bigNum: f(38, 48, '800', { letterSpacing: -1, fontVariant: tabular, color: colors.foreground }),
  midNum: f(20, 28, '800', { fontVariant: tabular, color: colors.foreground }),
  body: f(15, 23, '400', { color: colors.foreground }),
  bodySemi: f(15, 23, '700', { color: colors.foreground }),
  bodyBold: f(15, 23, '800', { color: colors.foreground }),
  num: f(15, 22, '700', { fontVariant: tabular, color: colors.foreground }),
  small: f(12, 18, '400', { color: colors.mutedForeground }),
  chip: f(12, 17, '700'),
  btn: f(15, 21, '800'),
  btnSub: f(11, 15, '700', { textTransform: 'uppercase', letterSpacing: 0.8 }),
  tab: f(11, 15, '700'),
};

// v2: hierarchy from size and colour, weights 400–600, no uppercase tracked labels.
const vividType: typeof classicType = {
  hTitle: f(24, 32, '600', { color: colors.foreground }),
  hSub: f(14, 20, '400', { color: colors.mutedForeground }),
  eyebrow: f(13, 18, '500', { color: colors.mutedForeground }),
  labelEn: f(12, 16, '500', { color: colors.mutedForeground }),
  h2: f(18, 26, '600', { color: colors.foreground }),
  bigNum: f(34, 44, '600', { fontVariant: tabular, color: colors.foreground }),
  midNum: f(20, 28, '600', { fontVariant: tabular, color: colors.foreground }),
  body: f(15, 23, '400', { color: colors.foreground }),
  bodySemi: f(15, 23, '500', { color: colors.foreground }),
  bodyBold: f(15, 23, '600', { color: colors.foreground }),
  num: f(15, 22, '500', { fontVariant: tabular, color: colors.foreground }),
  small: f(12, 18, '400', { color: colors.mutedForeground }),
  chip: f(12, 17, '500'),
  btn: f(15, 21, '600'),
  btnSub: f(12, 16, '500'),
  tab: f(11, 15, '500'),
};

export const type = StyleSheet.create(VIVID ? vividType : classicType);
