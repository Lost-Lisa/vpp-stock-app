import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cleanUsername } from '../../lib/backend';
import { Lang, useLang } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { Icon } from '../Icon';
import { GoogleButton } from '../GoogleButton';
import { PhIconName } from '../../theme/phIcons';
import { Text } from '../Text';
import { ErrorNote } from '../ui';
import { colors } from '../../theme/tokens';
import { V } from './VBand';
import { BRAND } from '../../config/brand';
import { ProductArt } from '../ProductArt';


function Field({ icon, placeholder, value, onChange, secret, onSubmit }: { icon: PhIconName; placeholder: string; value: string; onChange: (t: string) => void; secret?: boolean; onSubmit?: () => void }) {
  const { tr } = useLang();
  const [show, setShow] = useState(false);
  return (
    <View style={styles.field}>
      <Icon name={icon} size={20} color={V.ink3} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={tr(placeholder)}
        placeholderTextColor={V.ink3}
        secureTextEntry={secret && !show}
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={onSubmit}
        style={styles.input}
        accessibilityLabel={tr(placeholder)}
      />
      {secret ? (
        <Pressable onPress={() => setShow(!show)} accessibilityRole="button" accessibilityLabel={show ? 'Hide PIN' : 'Show PIN'} hitSlop={10}>
          <Icon name={show ? 'eye' : 'eye-slash'} size={20} color={V.ink3} />
        </Pressable>
      ) : null}
    </View>
  );
}

function Langs() {
  const { lang, setLang } = useLang();
  const opts: { id: Lang; label: string }[] = [
    { id: 'hi', label: 'हिंदी' },
    { id: 'en', label: 'English' },
    { id: 'both', label: 'दोनों' },
  ];
  return (
    <View style={styles.langs}>
      {opts.map((o) => (
        <Pressable key={o.id} onPress={() => setLang(o.id)} accessibilityRole="radio" accessibilityState={{ checked: lang === o.id }} accessibilityLabel={`Language ${o.label}`} style={[styles.lang, lang === o.id && styles.langOn]}>
          <Text style={[styles.langText, lang === o.id && { color: V.ink }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Login exactly in the style of the owner's mockup. Sign-up keeps the same look. */
export function VividLogin() {
  const { signInPin, signUpPin } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const submit = useSubmit();
  const go = () =>
    mode === 'login'
      ? submit.run(() => signInPin(username, pin))
      : submit.run(async () => {
          if (!name.trim()) throw new Error('नाम लिखें · Enter your name');
          if (cleanUsername(username).length < 3) throw new Error('यूज़रनेम कम से कम 3 अक्षर · Username needs 3+ characters');
          if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN 4 से 8 अंक · PIN must be 4–8 digits');
          await signUpPin(name, username, pin);
        });

  return (
    <View style={styles.form}>
      <View style={styles.google}>
        <GoogleButton />
      </View>
      <View style={styles.orRow}>
        <View style={styles.orLine} />
        <Text style={styles.or}>या</Text>
        <View style={styles.orLine} />
      </View>
      {mode === 'signup' ? <Field icon="user" placeholder="आपका नाम / Your name" value={name} onChange={setName} /> : null}
      <Field icon="user" placeholder="यूज़रनेम / Username" value={username} onChange={(t) => setUsername(cleanUsername(t))} />
      <Field icon="lock-simple" placeholder="PIN / Password" value={pin} onChange={(t) => setPin(t.replace(/\D/g, ''))} secret onSubmit={go} />
      <ErrorNote message={submit.error} />
      <Pressable onPress={go} disabled={submit.busy || !username || !pin} accessibilityRole="button" accessibilityLabel={mode === 'login' ? 'Log In' : 'Create account'} style={({ pressed }) => [styles.primary, (pressed || submit.busy) && { backgroundColor: V.greenDark }]}>
        <Text style={styles.primaryText}>{mode === 'login' ? 'लॉगिन करें · Log in' : 'खाता बनाएँ · Sign up'}</Text>
      </Pressable>
      <Pressable onPress={() => setMode(mode === 'login' ? 'signup' : 'login')} accessibilityRole="button" style={styles.switch}>
        <Text style={styles.switchText}>{mode === 'login' ? 'नया हूँ, खाता बनाएँ · New here? Sign up' : 'पहले से खाता है · I have an account'}</Text>
      </Pressable>
      {mode === 'signup' ? <Text style={styles.note}>नया खाता एडमिन की मंज़ूरी के बाद चालू होगा · Starts after an admin approves</Text> : null}
    </View>
  );
}

export function VividAuthFrame({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <View style={[styles.hero, { paddingTop: insets.top + 32 }]}>
        <Text style={styles.brand}>{BRAND.name}</Text>
        <Text style={styles.tag}>गुणवत्ता हमारी पहचान, भरोसा आपका</Text>
      </View>
      <View style={styles.heroArt} accessibilityLabel={BRAND.about.en}>
        <ProductArt productId="mug-1l-red" size={110} />
        <ProductArt productId="mug-1l-blue" size={86} />
        <ProductArt productId="cap-96-yellow" size={80} />
        <ProductArt productId="cap-96-green" size={80} />
      </View>
      <View style={styles.body}>
        {children}
        <Langs />
        <Text style={styles.motto}>{BRAND.short} · {BRAND.name}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%', maxWidth: 560, alignSelf: 'center', backgroundColor: V.bg },
  hero: { backgroundColor: V.green, paddingHorizontal: 24, paddingBottom: 24 },
  brand: { color: colors.cream, fontSize: 28, lineHeight: 36, fontWeight: '600' },
  tag: { color: colors.cream78, fontSize: 15, lineHeight: 22, marginTop: 4 },
  heroArt: { height: 160, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 6, backgroundColor: '#efece2', paddingBottom: 14 },
  body: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 32 },
  form: { gap: 12 },
  google: { gap: 8 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 4 },
  orLine: { flex: 1, height: 1, backgroundColor: V.line },
  or: { color: V.ink3, fontSize: 13, lineHeight: 18 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 52, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: V.card, paddingHorizontal: 16 },
  input: { flex: 1, height: '100%', fontSize: 16, color: V.ink },
  primary: { height: 52, borderRadius: 10, backgroundColor: V.green, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  primaryText: { color: colors.cream, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  switch: { alignItems: 'center', justifyContent: 'center', minHeight: 40 },
  switchText: { color: V.green, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  note: { color: V.ink2, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  langs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 10, backgroundColor: V.line, marginTop: 24 },
  lang: { flex: 1, height: 36, alignItems: 'center', justifyContent: 'center', borderRadius: 6 },
  langOn: { backgroundColor: V.card, boxShadow: '0 1px 2px rgba(31,36,33,0.08)' },
  langText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: V.ink2 },
  motto: { color: V.ink2, fontSize: 14, lineHeight: 20, textAlign: 'center', marginTop: 24 },
});
