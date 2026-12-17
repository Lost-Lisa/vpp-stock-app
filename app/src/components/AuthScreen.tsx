import React, { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from './Text';
import { useSubmit } from '../lib/useSubmit';
import { cleanUsername } from '../lib/backend';
import { useAuth } from '../store/auth';
import { DownloadApp } from './DownloadApp';
import { LinearGradient } from 'expo-linear-gradient';
import { ProductArt } from './ProductArt';
import { VIVID } from '../theme/design';
import { VividAuthFrame, VividLogin } from './vivid/VividAuth';
import { GoogleButton } from './GoogleButton';
import { colors, fonts, radius, shadow, type } from '../theme/tokens';
import { FieldLabel, TextField } from './Fields';
import { useLang } from '../lib/lang';
import { LangSwitch } from './LangSwitch';
import { useRouter } from 'expo-router';
import { Button, ErrorNote, FadeIn, Label, Pair } from './ui';
import { BRAND } from '../config/brand';

function PinField({
  label,
  value,
  onChangeText,
  onSubmit,
}: {
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  onSubmit?: () => void;
}) {
  const { tr } = useLang();
  return (
    <View style={styles.field}>
      <FieldLabel>{label}</FieldLabel>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        onSubmitEditing={onSubmit}
        placeholderTextColor={colors.mutedForeground}
        style={styles.input}
        accessibilityLabel={tr(label)}
      />
    </View>
  );
}

function LoginForm() {
  const { signInPin, signUpPin } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const submit = useSubmit();

  const go = () => {
    if (mode === 'login') return submit.run(() => signInPin(username, pin));
    return submit.run(async () => {
      if (!name.trim()) throw new Error('नाम लिखें · Enter your name');
      if (cleanUsername(username).length < 3) throw new Error('यूज़रनेम कम से कम 3 अक्षर · Username needs 3+ characters');
      if (!/^\d{4,8}$/.test(pin)) throw new Error('PIN 4 से 8 अंक · PIN must be 4–8 digits');
      if (pin !== pin2) throw new Error('दोनों PIN एक जैसे नहीं · The two PINs do not match');
      await signUpPin(name, username, pin);
    });
  };

  return (
    <>
      <Pair hi={mode === 'login' ? 'लॉगिन' : 'नया खाता'} en={mode === 'login' ? 'Log in' : 'New account'} />
      <View style={styles.gap}>
        <GoogleButton />
      </View>
      <Text style={[type.small, styles.or]}>या · or</Text>
      <View style={styles.fields}>
        {mode === 'signup' ? <TextField label="आपका नाम · Your name" value={name} onChangeText={setName} /> : null}
        <TextField label="यूज़रनेम · Username" value={username} onChangeText={(t) => setUsername(cleanUsername(t))} />
        <PinField label="PIN · Password" value={pin} onChangeText={(t) => setPin(t.replace(/\D/g, ''))} onSubmit={mode === 'login' ? go : undefined} />
        {mode === 'signup' ? <PinField label="PIN दोबारा · Repeat PIN" value={pin2} onChangeText={(t) => setPin2(t.replace(/\D/g, ''))} onSubmit={go} /> : null}
      </View>
      <View style={styles.gap}>
        <ErrorNote message={submit.error} />
      </View>
      <Button
        hi={mode === 'login' ? 'लॉगिन करें' : 'खाता बनाएँ'}
        en={mode === 'login' ? 'Log in' : 'Create account'}
        disabled={submit.busy || !username || !pin}
        onPress={go}
        style={styles.gap}
      />
      <Button
        variant="secondary"
        hi={mode === 'login' ? 'नया हूँ, खाता बनाएँ' : 'पहले से खाता है'}
        en={mode === 'login' ? 'New here? Sign up' : 'I have an account'}
        onPress={() => setMode(mode === 'login' ? 'signup' : 'login')}
        style={styles.gapSm}
      />
      {mode === 'signup' ? (
        <Label style={styles.gapSm}>नया खाता एडमिन की मंज़ूरी के बाद चालू होगा · New accounts start after an admin approves them</Label>
      ) : null}
    </>
  );
}

function SetupForm() {
  const { createFirm, info, logout, signupName } = useAuth();
  const [firm, setFirm] = useState(BRAND.name);
  const [name, setName] = useState(signupName || info?.displayName || '');
  const submit = useSubmit();
  return (
    <>
      <Pair hi="पहली बार सेटअप" en="First-time setup" />
      <Text style={[type.body, styles.gap]}>
        यह डेटाबेस अभी खाली है। आप इसके पहले Admin बनेंगे और बाकी लोगों को मंज़ूरी देंगे।
      </Text>
      <Label>This database is empty. You become the first Admin and approve everyone else.</Label>
      <View style={[styles.fields, styles.gap]}>
        <TextField label="फर्म का नाम · Firm name" value={firm} onChangeText={setFirm} />
        <TextField label="आपका नाम · Your name" value={name} onChangeText={setName} />
      </View>
      <View style={styles.gap}>
        <ErrorNote message={submit.error} />
      </View>
      <Button hi="फर्म शुरू करें" en="Start firm" disabled={submit.busy || !firm.trim() || !name.trim()} onPress={() => submit.run(() => createFirm(firm, name))} style={styles.gap} />
      <Button variant="secondary" hi="लॉग आउट" en="Log out" onPress={logout} style={styles.gapSm} />
    </>
  );
}

function WaitForm({ kind }: { kind: 'pending' | 'disabled' | 'tooOld' }) {
  const { logout, member, info } = useAuth();
  const text = {
    pending: ['मंज़ूरी का इंतज़ार', 'Waiting for approval', 'एडमिन को बताएँ कि आपको मंज़ूरी दें। मंज़ूरी मिलते ही यह स्क्रीन अपने आप खुल जाएगी।', 'Ask an admin to approve you in More → Users. This screen opens by itself once approved.'],
    disabled: ['खाता बंद है', 'Account disabled', 'एडमिन ने यह खाता बंद किया है।', 'An admin has turned this account off.'],
    tooOld: ['ऐप अपडेट करें', 'Update the app', 'डेटाबेस नए वर्ज़न का है। नया ऐप इंस्टॉल करें, आपका डेटा सुरक्षित है।', 'The database is newer than this app. Install the latest app; your data is safe.'],
  }[kind];
  return (
    <>
      <Pair hi={text[0]} en={text[1]} />
      <Text style={[type.body, styles.gap]}>{text[2]}</Text>
      <Label>{text[3]}</Label>
      <Text style={[type.small, styles.gap]}>{`${member?.name ?? info?.displayName ?? ''} · ${info?.email || info?.displayName || ''}`}</Text>
      <Button variant="secondary" hi="लॉग आउट" en="Log out" onPress={logout} style={styles.gap} />
    </>
  );
}

function DbErrorForm() {
  const { dbError, logout, info } = useAuth();
  return (
    <>
      <Pair hi="डेटाबेस नहीं खुला" en="Can't open the database" />
      <View style={[styles.errBox, styles.gap]}>
        <ErrorNote message={dbError} />
      </View>
      <Text style={[type.body, styles.gap]}>{'Fix in Firebase console, then reload this page:'}</Text>
      <Text style={type.small}>{'1. Firestore Database → Create database (production mode, asia-south1).'}</Text>
      <Text style={type.small}>{'2. Publish the rules: in the project folder run  npx firebase deploy --only firestore:rules'}</Text>
      <Text style={type.small}>{'   (or Firestore → Rules → paste firestore.rules → Publish).'}</Text>
      <Text style={[type.small, styles.gap]}>{`Signed in as ${info?.email || info?.displayName || ''}`}</Text>
      <Button variant="secondary" hi="लॉग आउट" en="Log out" onPress={logout} style={styles.gap} />
    </>
  );
}

function Illustration() {
  const bars = [42, 68, 56, 82];
  return (
    <View style={styles.art}>
      <View style={styles.artBars}>
        {bars.map((h, i) => (
          <View key={i} style={[styles.artBar, { height: h, backgroundColor: i % 2 ? colors.primary3 : colors.primary }]} />
        ))}
        <View style={styles.artBrick}>
          <ProductArt productId="mug-1l-red" size={44} />
          <ProductArt productId="cap-96-blue" size={40} />
        </View>
      </View>
      <View style={styles.artLine} />
    </View>
  );
}

export function AuthScreen() {
  const router = useRouter();
  const { phase, demo } = useAuth();
  if (VIVID) {
    return (
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scrollVivid}>
          <VividAuthFrame>
            {demo ? <DemoNote /> : null}
            {phase === 'signedOut' ? (
              <VividLogin />
            ) : (
              <View style={styles.formCard}>
                {phase === 'setup' ? <SetupForm /> : null}
                {phase === 'dbError' ? <DbErrorForm /> : null}
                {phase === 'pending' || phase === 'disabled' || phase === 'tooOld' ? <WaitForm kind={phase} /> : null}
              </View>
            )}
          </VividAuthFrame>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const insets = useSafeAreaInsets();

  const brand = (
    <View style={wide ? styles.brandWide : undefined}>
      <View style={styles.topRow}>
        <View style={styles.logoRow}>
          <View style={styles.logo}>
            <Text style={styles.logoText}>{BRAND.letter}</Text>
          </View>
          <View>
            <Text style={styles.logoName}>{BRAND.name}</Text>
            <Text style={styles.logoSub}>{BRAND.short}</Text>
          </View>
        </View>
        {!wide ? <LangSwitch compact /> : null}
      </View>
      <Illustration />
      <Text style={styles.title}>आपका कारोबार, एक नज़र में</Text>
      <Text style={styles.subtitle}>स्टॉक, बिक्री और हिसाब — सब एक जगह। · Stock, sales and accounts in one calm place.</Text>
      {wide ? (
        <View style={styles.gap}>
          <LangSwitch />
        </View>
      ) : null}
    </View>
  );

  const vividBrand = (
    <LinearGradient colors={[colors.primary, colors.primary2]} style={[styles.vHero, wide ? styles.vHeroWide : { paddingTop: insets.top + 24 }]}>
      <View style={styles.vGlow} pointerEvents="none" />
      <View style={styles.vLang}>
        <LangSwitch compact />
      </View>
      <View style={styles.vLogo}>
        <Text style={styles.vLogoText}>{BRAND.letter}</Text>
      </View>
      <Text style={styles.vName}>{BRAND.name}</Text>
      <Text style={styles.vTag}>गुणवत्ता हमारी पहचान, भरोसा आपका</Text>
      <View style={styles.vLine} />
      <View style={styles.vArt}>
        <ProductArt productId="mug-1l-red" size={96} />
        <ProductArt productId="mug-1l-blue" size={72} />
        <ProductArt productId="cap-96-yellow" size={72} />
        <ProductArt productId="cap-96-green" size={72} />
      </View>
    </LinearGradient>
  );

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.scroll, { paddingTop: VIVID && !wide ? 0 : insets.top + 14 }]}>
        {VIVID && !wide ? vividBrand : null}
        <View style={[styles.page, wide && styles.pageWide]}>
          {VIVID ? (wide ? <View style={styles.brandWide}>{vividBrand}</View> : null) : brand}
          <FadeIn style={wide ? styles.formWide : [styles.form, VIVID && styles.formVivid]}>
            {demo ? <DemoNote /> : null}
            <View style={styles.formCard}>
              {phase === 'signedOut' ? <LoginForm /> : null}
              {phase === 'setup' ? <SetupForm /> : null}
              {phase === 'dbError' ? <DbErrorForm /> : null}
              {phase === 'pending' || phase === 'disabled' || phase === 'tooOld' ? <WaitForm kind={phase} /> : null}
            </View>
            <Button variant="secondary" hi="हमारे उत्पाद देखें" en="View our products" style={styles.showcaseBtn} onPress={() => router.push('/showcase')} />
            <DownloadApp />
          </FadeIn>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function DemoNote() {
  return (
    <View style={styles.demo}>
      <Text style={type.small}>डेमो मोड: डेटा सिर्फ़ इसी ब्राउज़र में है · Demo mode: data stays in this browser only (?demo=0 to leave)</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  showcaseBtn: { marginTop: 14 },
  root: { flex: 1, backgroundColor: colors.background },
  page: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 22 },
  pageWide: { maxWidth: 1040, flexDirection: 'row', gap: 56, alignItems: 'center', paddingTop: 40 },
  brandWide: { flex: 1 },
  form: { marginTop: 24 },
  formVivid: { marginTop: -28 },
  vHero: { paddingHorizontal: 22, paddingBottom: 48, alignItems: 'center', borderBottomLeftRadius: 34, borderBottomRightRadius: 34, overflow: 'hidden' },
  vHeroWide: { borderRadius: 30, paddingTop: 36 },
  vGlow: { position: 'absolute', width: 300, height: 300, borderRadius: 150, right: -120, top: -140, backgroundColor: 'rgba(166, 201, 109, 0.2)' },
  vLang: { alignSelf: 'flex-end', marginBottom: 8 },
  vLogo: { width: 64, height: 64, borderRadius: 20, backgroundColor: colors.gold, alignItems: 'center', justifyContent: 'center' },
  vName: { color: colors.cream, fontSize: 30, lineHeight: 38, fontWeight: '900', marginTop: 12, textAlign: 'center' },
  vTag: { color: colors.lime, fontSize: 15, lineHeight: 22, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  vLine: { width: 140, height: 3, borderRadius: 2, backgroundColor: colors.gold, marginTop: 14 },
  vArt: { flexDirection: 'row', alignItems: 'flex-end', marginTop: 18, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 22, paddingHorizontal: 10, paddingVertical: 8 },
  formWide: { width: 420 },
  formCard: { backgroundColor: colors.card, borderRadius: 24, borderWidth: 1, borderColor: colors.border, padding: 20, ...shadow },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: colors.gold, fontSize: 22, lineHeight: 28, fontWeight: '900' },
  vLogoText: { color: colors.primary, fontSize: 30, lineHeight: 36, fontWeight: '900' },
  logoName: { color: colors.primary, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  logoSub: { color: colors.mutedForeground, fontSize: 9, lineHeight: 13, fontWeight: '700', letterSpacing: 2.4 },
  art: { height: 150, borderRadius: 26, backgroundColor: colors.sage, marginTop: 28, marginBottom: 24, justifyContent: 'flex-end', padding: 20, overflow: 'hidden' },
  artBars: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, height: 84 },
  artBar: { width: 28, borderRadius: 9 },
  artBrick: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  artBrickText: { color: '#6f7468', fontWeight: '900', fontSize: 16, letterSpacing: 3 },
  artLine: { height: 1, backgroundColor: colors.primary3, opacity: 0.3, marginTop: 10 },
  title: { ...type.hTitle, fontSize: 30, lineHeight: 40 },
  subtitle: { ...type.hSub, fontSize: 15, lineHeight: 22, marginTop: 8 },
  scroll: { flexGrow: 1, paddingBottom: 40 },
  scrollVivid: { flexGrow: 1, backgroundColor: '#f7f3e6' },
  gap: { marginTop: 16 },
  gapSm: { marginTop: 8 },
  or: { textAlign: 'center', marginVertical: 12 },
  errBox: {},
  demo: { backgroundColor: colors.lime, borderRadius: radius.md, padding: 12, marginBottom: 12 },
  fields: { gap: 14 },
  field: { gap: 4 },
  input: {
    minHeight: 52,
    backgroundColor: colors.input,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    fontFamily: fonts.body,
    fontSize: 16,
    color: colors.foreground,
  },
});
