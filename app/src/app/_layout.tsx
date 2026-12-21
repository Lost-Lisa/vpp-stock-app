import { countVisitOnce } from '../lib/visits';
import { BrandLogo } from '../components/BrandLogo';
import { VIVID } from '../theme/design';
import { MoodProvider, useMood } from '../store/mood';
import { FestiveLayer } from '../components/FestiveLayer';
import { Tabs } from 'expo-router/js-tabs';
import { usePathname } from 'expo-router';
import { notePage } from '../lib/usage';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useRef, useState } from 'react';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthScreen } from '../components/AuthScreen';
import { SheetHost } from '../components/sheets/SheetHost';
import { ApprovalBar } from '../components/ApprovalBar';
import { TabBar, WIDE } from '../components/TabBar';
import { Skeleton } from '../components/ui';
import { LangProvider } from '../lib/lang';
import { AuthProvider, useAuth } from '../store/auth';
import { StoreProvider, useStore } from '../store/store';
import { colors, type } from '../theme/tokens';
import { Animated, Easing, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/Text';
import { BRAND } from '../config/brand';
import { useWebPolish } from '../components/WebPolish';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Website: cache the app shell on the device (instant open, works offline). Skipped in local dev.
if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof location !== 'undefined' && !/localhost|127\.0\.0\.1/.test(location.hostname)) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

/** Shows queued (offline) writes and any save that the server refused later. */
function SyncBanner() {
  const { pending, syncError, clearSyncError } = useStore();
  if (!pending && !syncError) return null;
  const msg = syncError
    ? syncError
    : pending
      ? `${pending} एंट्री इंटरनेट आने पर सेव होगी · ${pending} waiting for internet`
      : 'डेमो मोड · Demo mode (data in this browser only)';
  return (
    <Pressable onPress={clearSyncError} style={[bannerStyles.bar, syncError ? bannerStyles.err : null]} accessibilityRole="alert">
      <Text style={bannerStyles.text}>{msg}</Text>
    </Pressable>
  );
}

const bannerStyles = StyleSheet.create({
  bar: { position: 'absolute', bottom: 90, left: 16, right: 16, zIndex: 10, backgroundColor: colors.foreground, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10 },
  err: { backgroundColor: colors.destructive },
  text: { ...type.small, color: colors.cream, textAlign: 'center' },
});

/** Always on screen while an admin works on the test copy, so it is never mistaken for real data. */
function TestBadge() {
  const { env } = useStore();
  const insets = useSafeAreaInsets();
  if (env !== 'test') return null;
  return (
    <View pointerEvents="none" style={[testStyles.badge, { top: insets.top + 4 }]}>
      <Text style={testStyles.text}>टेस्ट डेटा · TEST</Text>
    </View>
  );
}
const testStyles = StyleSheet.create({
  badge: { position: 'absolute', alignSelf: 'center', zIndex: 20, backgroundColor: colors.warning, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 },
  text: { color: '#ffffff', fontSize: 11, lineHeight: 15, fontWeight: '600' },
});

function MainTabs() {
  const { width } = useWindowDimensions();
  const { skin } = useMood();
  const { phase, info } = useAuth();
  const here = usePathname();
  useEffect(() => {
    if (phase === 'in' && info?.uid) void notePage(info.uid, here);
  }, [phase, info?.uid, here]);

  return (
    <SheetHost>
      <StatusBar style="dark" />
      {phase === 'in' ? <SyncBanner /> : null}
      {phase === 'in' ? <TestBadge /> : null}
      <Tabs
        tabBar={(props) => (phase === 'in' ? <TabBar {...props} /> : null)}
        backBehavior="history"
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: skin?.bg ?? colors.background },
          tabBarPosition: width >= WIDE ? 'left' : 'bottom',
          animation: 'fade',
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'होम' }} />
        <Tabs.Screen name="trials" options={{ title: 'ट्रायल' }} />
        <Tabs.Screen name="stock" options={{ title: 'स्टॉक' }} />
        <Tabs.Screen name="sales" options={{ title: 'बिक्री' }} />
        <Tabs.Screen name="approvals" options={{ title: 'सूचना' }} />
        <Tabs.Screen name="accounts" options={{ title: 'हिसाब' }} />
        <Tabs.Screen name="reports" options={{ title: 'रिपोर्ट' }} />
        <Tabs.Screen name="more" options={{ title: 'और' }} />
        {/* sub-pages: real routes, not shown in the tab bar */}
        <Tabs.Screen name="customers" options={{ title: 'ग्राहक' }} />
        <Tabs.Screen name="activity" options={{ title: 'गतिविधि' }} />
        <Tabs.Screen name="drivers" options={{ title: 'ड्राइवर' }} />
        <Tabs.Screen name="prices" options={{ title: 'रेट' }} />
        <Tabs.Screen name="products" options={{ title: 'उत्पाद' }} />
        <Tabs.Screen name="showcase" options={{ title: 'उत्पाद' }} />
        <Tabs.Screen name="materials" options={{ title: 'कच्चा माल' }} />
        <Tabs.Screen name="recipes" options={{ title: 'अनुपात' }} />
        <Tabs.Screen name="orders" options={{ title: 'ऑर्डर' }} />
        <Tabs.Screen name="bags" options={{ title: 'बैग' }} />
        <Tabs.Screen name="invoice" options={{ title: 'बिल' }} />
        <Tabs.Screen name="billing" options={{ title: 'GST' }} />
        <Tabs.Screen name="salesmap" options={{ title: 'नक्शा' }} />
        <Tabs.Screen name="machines" options={{ title: 'मशीन' }} />
        <Tabs.Screen name="statement" options={{ title: 'स्टेटमेंट' }} />
        <Tabs.Screen name="company" options={{ title: 'कंपनी' }} />
        <Tabs.Screen name="ledger" options={{ title: 'खाता' }} />
        <Tabs.Screen name="cash" options={{ title: 'नकद' }} />
        <Tabs.Screen name="jobs" options={{ title: 'जॉब वर्क' }} />
      </Tabs>
      {phase === 'in' && !VIVID ? <ApprovalBar /> : null}
    </SheetHost>
  );
}

/** Shown for the split second while Firebase restores the login: looks like the app, not a blank page. */
function BootSkeleton() {
  return (
    <View style={bootStyles.root}>
      <Skeleton width={120} height={12} />
      <Skeleton width={220} height={28} style={bootStyles.gap} />
      <Skeleton height={180} radius={22} style={bootStyles.gapLg} />
      <View style={bootStyles.row}>
        <Skeleton height={96} radius={18} style={bootStyles.flex} />
        <Skeleton height={96} radius={18} style={bootStyles.flex} />
      </View>
      <Skeleton height={140} radius={18} style={bootStyles.gap} />
    </View>
  );
}

const bootStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, padding: 20, paddingTop: 56, maxWidth: 720, width: '100%', alignSelf: 'center' },
  gap: { marginTop: 12 },
  gapLg: { marginTop: 24 },
  row: { flexDirection: 'row', gap: 12, marginTop: 16 },
  flex: { flex: 1 },
});

/**
 * The navigator is ALWAYS mounted (expo-router needs it for page addresses and deep links);
 * the loading skeleton and the sign-in screens are laid over it until the person is in.
 */
function Gate() {
  const { phase } = useAuth();

  useEffect(() => {
    if (phase !== 'booting') SplashScreen.hideAsync().catch(() => {});
  }, [phase]);

  // every visitor counts once a day (sign-in page and showcase too); the number shows only after login
  useEffect(() => {
    if (phase !== 'booting') countVisitOnce();
  }, [phase]);

  return (
    <StoreProvider>
      <MoodProvider>
        <MainTabs />
        {phase === 'in' ? <FestiveLayer /> : null}
        <Overlay phase={phase} />
      </MoodProvider>
    </StoreProvider>
  );
}

/**
 * Everything laid over the app until the person is in: the boot skeleton, the sign-in screens,
 * then (right after signing in) a branded "opening" screen that fades away once the data is ready,
 * so the switch from login to dashboard is smooth instead of a jump. /showcase is public: no overlay.
 */
function Overlay({ phase }: { phase: ReturnType<typeof useAuth>['phase'] }) {
  const { ready } = useStore();
  const path = usePathname();
  const [opening, setOpening] = useState(false); // showing the "opening" screen
  const fade = useRef(new Animated.Value(1)).current;
  const wasIn = useRef(phase === 'in');
  const shownAt = useRef(0);

  // came in from the sign-in screen (or a reload) → show the opening screen
  useEffect(() => {
    if (phase === 'in' && !wasIn.current) {
      shownAt.current = Date.now();
      fade.setValue(1);
      setOpening(true);
    }
    if (phase !== 'in') {
      fade.setValue(1);
      setOpening(false);
    }
    wasIn.current = phase === 'in';
  }, [phase, fade]);

  // data ready → keep it at least 0.7 s (no flicker), then fade out
  useEffect(() => {
    if (!opening || !ready) return;
    const wait = Math.max(0, 700 - (Date.now() - shownAt.current));
    const t = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 450, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }).start(() => setOpening(false));
    }, wait);
    return () => clearTimeout(t);
  }, [opening, ready, fade]);

  if (path === '/showcase') return null;
  if (phase === 'in' && !opening) return null;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
      {phase === 'booting' ? <BootSkeleton /> : phase === 'in' ? <Opening /> : <FadeInView><AuthScreen /></FadeInView>}
    </Animated.View>
  );
}

function FadeInView({ children }: { children: React.ReactNode }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 300, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [a]);
  return <Animated.View style={[StyleSheet.absoluteFill, { opacity: a }]}>{children}</Animated.View>;
}

/** Branded loading screen between login and dashboard: logo, name and a moving bar. */
function Opening() {
  const { member } = useAuth();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(x, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [x]);
  const first = (member?.name ?? '').split(' ')[0];
  return (
    <View style={openStyles.root}>
      {VIVID ? (
        <View style={openStyles.logo}>
          <Text style={openStyles.logoText}>{BRAND.letter}</Text>
        </View>
      ) : (
        <BrandLogo size={96} radius={26} style={{ marginBottom: 18 }} />
      )}
      <Text style={openStyles.name}>{BRAND.name}</Text>
      <Text style={openStyles.sub}>{first ? `नमस्ते ${first} · Welcome ${first}` : 'नमस्ते · Welcome'}</Text>
      <View style={openStyles.track}>
        <Animated.View style={[openStyles.bar, { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [-90, 190] }) }] }]} />
      </View>
      <Text style={openStyles.small}>आपका डैशबोर्ड खुल रहा है… · Opening your dashboard…</Text>
    </View>
  );
}

const openStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', padding: 24 },
  logo: { width: 76, height: 76, borderRadius: 24, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  logoText: { fontSize: 38, fontWeight: '900', color: colors.primary },
  name: { ...type.hTitle, color: colors.cream, textAlign: 'center' },
  sub: { ...type.body, color: colors.cream78, marginTop: 6, textAlign: 'center' },
  track: { width: 180, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.15)', overflow: 'hidden', marginTop: 28 },
  bar: { width: 80, height: 5, borderRadius: 3, backgroundColor: colors.lime },
  small: { ...type.small, color: colors.cream78, marginTop: 12 },
});

export default function RootLayout() {
  useWebPolish();
  return (
    <SafeAreaProvider>
      <LangProvider>
        <AuthProvider>
          <Gate />
        </AuthProvider>
      </LangProvider>
    </SafeAreaProvider>
  );
}
