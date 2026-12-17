import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Lang, useLang } from '../lib/lang';
import { VIVID } from '../theme/design';
import { colors, radius, type } from '../theme/tokens';

const COMPACT: { id: Lang; label: string }[] = [
  { id: 'hi', label: 'हिं' },
  { id: 'both', label: 'दोनों' },
  { id: 'en', label: 'EN' },
];

const OPTIONS: { id: Lang; label: string }[] = [
  { id: 'both', label: 'हिंदी + English' },
  { id: 'en', label: 'English' },
  { id: 'hi', label: 'हिंदी' },
];

/** Language picker. Uses react-native's own Text so its labels never get translated. */
export function LangSwitch({ compact = false }: { compact?: boolean }) {
  const { lang, setLang } = useLang();
  return (
    <View style={[styles.row, compact && styles.compactRow]} accessibilityRole="radiogroup" accessibilityLabel="Language">
      {(compact ? COMPACT : OPTIONS).map((o) => {
        const on = o.id === lang;
        return (
          <Pressable
            key={o.id}
            onPress={() => setLang(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`Language ${o.label}`}
            style={[styles.opt, compact && styles.compactOpt, on && styles.optOn]}
          >
            <Text style={[type.chip, { color: on ? colors.primary : colors.mutedForeground }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: VIVID ? radius.md : radius.full, backgroundColor: colors.muted, alignSelf: 'flex-start' },
  compactRow: { alignSelf: 'auto' },
  opt: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: VIVID ? 6 : radius.full },
  compactOpt: { paddingHorizontal: 10, paddingVertical: 7, minWidth: 40, alignItems: 'center' },
  optOn: { backgroundColor: colors.white, boxShadow: '0 1px 4px rgba(0,0,0,0.08)' },
});
