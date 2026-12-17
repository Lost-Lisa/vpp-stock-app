// Web: Firebase popup.
import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { colors, radius, type } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';
import { ErrorNote } from './ui';
import { VIVID } from '../theme/design';

export function GoogleSignInButton({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Continue with Google"
      style={({ pressed }) => [styles.btn, (pressed || disabled) && styles.dim]}
    >
      <Icon name="google-logo" size={20} color={colors.foreground} />
      <Text style={[type.btn, { color: colors.foreground }]}>{VIVID ? 'Sign in with Google' : 'Google से जारी रखें · Continue with Google'}</Text>
    </Pressable>
  );
}

export function GoogleButton() {
  const { signInGoogle } = useAuth();
  const submit = useSubmit();
  return (
    <>
      <GoogleSignInButton onPress={() => submit.run(signInGoogle)} disabled={submit.busy} />
      <ErrorNote message={submit.error} />
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    minHeight: 54,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  dim: { opacity: 0.7 },
});
