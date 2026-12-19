import React, { useState } from 'react';
import { KeyboardTypeOptions, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useLang } from '../lib/lang';
import { Text } from './Text';
import { colors, fonts, radius, type } from '../theme/tokens';
import { Icon } from './Icon';
import { Chip } from './ui';

export function FieldLabel({ children }: { children: React.ReactNode }) {
  return <Text style={[type.small, { color: colors.foreground, fontWeight: '700', opacity: 0.75 }]}>{children}</Text>;
}

interface TextFieldProps {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  numeric?: boolean;
  error?: string;
  autoFocus?: boolean;
  /** grows to fit the text (wraps instead of scrolling sideways) */
  multiline?: boolean;
  maxLength?: number;
  editable?: boolean;
  hint?: string;
  /** Enter / Go key (barcode scanners type the code then Enter) */
  onSubmit?: () => void;
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  numeric,
  error,
  autoFocus,
  multiline,
  maxLength,
  editable = true,
  hint,
  onSubmit,
}: TextFieldProps) {
  const { tr } = useLang();
  const [height, setHeight] = useState(54);
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder ? tr(placeholder) : undefined}
        placeholderTextColor={colors.mutedForeground}
        keyboardType={keyboardType ?? (numeric ? 'number-pad' : 'default')}
        autoFocus={autoFocus}
        multiline={multiline}
        maxLength={maxLength}
        editable={editable}
        onSubmitEditing={onSubmit}
        blurOnSubmit={onSubmit ? false : undefined}
        onContentSizeChange={
          multiline
            ? (e) => {
                // contentSize already includes padding on web; only grow/shrink on a real change (no feedback loop)
                const h = Math.min(160, Math.max(54, Math.ceil(e.nativeEvent.contentSize.height)));
                setHeight((old) => (Math.abs(old - h) > 2 ? h : old));
              }
            : undefined
        }
        style={[
          styles.input,
          numeric && styles.inputNum,
          multiline && { height, paddingTop: 15, paddingBottom: 13, textAlignVertical: 'top', lineHeight: 22 },
          !editable && styles.inputReadOnly,
          !!error && styles.inputError,
        ]}
        accessibilityLabel={tr(label)}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={type.small}>{hint}</Text> : null}
    </View>
  );
}

export interface Option {
  value: string;
  label: string;
  sub?: string;
}

interface SelectFieldProps {
  label: string;
  value: string;
  options: Option[];
  onChange: (value: string) => void;
  /** lets the user type a value that is not in `options` (e.g. a new customer) */
  newPlaceholder?: string;
  placeholder?: string;
  error?: string;
}

/** Dropdown that expands inline (works inside bottom sheets without nesting modals). */
export function SelectField({
  label,
  value,
  options,
  onChange,
  newPlaceholder,
  placeholder = 'चुनें · Select',
  error,
}: SelectFieldProps) {
  const { tr } = useLang();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  const shown = selected?.label ?? value;

  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={tr(label)}
        accessibilityState={{ expanded: open }}
        style={[styles.select, !!error && styles.inputError]}
      >
        <Text
          numberOfLines={1}
          style={[selected ? type.bodySemi : type.body, !shown && styles.placeholder, styles.selectText]}
        >
          {shown || placeholder}
        </Text>
        <Icon name="caret-down" size={20} color={colors.foreground} />
      </Pressable>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {open ? (
        <View style={styles.menu}>
          {newPlaceholder ? (
            <TextInput
              value={selected ? '' : value}
              onChangeText={(t) => onChange(t)}
              placeholder={tr(newPlaceholder)}
              placeholderTextColor={colors.mutedForeground}
              style={styles.menuInput}
              accessibilityLabel={newPlaceholder}
            />
          ) : null}
          {options.map((o) => (
            <Pressable
              key={o.value}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.menuRow, pressed && styles.menuRowPressed]}
            >
              <Text style={[type.body, styles.selectText]} numberOfLines={1}>
                {o.label}
              </Text>
              {o.sub ? <Text style={type.small}>{o.sub}</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** Single-choice chip row (shift, payment mode, vehicle…). */
export function ChoiceRow<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label?: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (id: T) => void;
}) {
  return (
    <View style={styles.field}>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <View style={styles.choiceRow}>
        {options.map((o) => (
          <Chip
            key={o.id}
            label={o.label}
            tone={o.id === value ? 'ok' : 'neutral'}
            selected={o.id === value}
            onPress={() => onChange(o.id)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  input: {
    minHeight: 54,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.foreground,
  },
  inputNum: { fontFamily: fonts.bodySemi, fontWeight: '700', fontVariant: ['tabular-nums'] },
  inputError: { borderColor: colors.destructive },
  inputReadOnly: { backgroundColor: colors.muted, color: colors.foreground },
  error: { ...type.small, color: colors.destructive },
  select: {
    minHeight: 54,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  selectText: { flexShrink: 1 },
  placeholder: { color: colors.mutedForeground },
  menu: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.card,
    overflow: 'hidden',
    marginTop: 4,
  },
  menuInput: {
    minHeight: 48,
    paddingHorizontal: 12,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.foreground,
    backgroundColor: colors.background,
  },
  menuRow: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  menuRowPressed: { backgroundColor: colors.muted },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingTop: 4 },
});
