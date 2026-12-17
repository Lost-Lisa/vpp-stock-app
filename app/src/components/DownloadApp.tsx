import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, type } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

export const APK_PATH = '/download/vpp-stock.apk';

/** Website only: link to the latest Android app built by GitHub Actions. */
export function DownloadApp() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    // Shown only when the APK is actually hosted on this site (needs Firebase Blaze plan).
    fetch('/download/latest.json', { cache: 'no-store' })
      .then((r) => (r.ok && (r.headers.get('content-type') ?? '').includes('json') ? r.json() : null))
      .then((j) => setAvailable(!!j?.url))
      .catch(() => {});
  }, []);
  if (Platform.OS !== 'web' || !available) return null;
  return (
    <Pressable onPress={() => Linking.openURL(APK_PATH)} accessibilityRole="link" accessibilityLabel="Download Android app" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.icon}>
        <Icon name="arrow-down-left" size={18} color={colors.white} />
      </View>
      <View style={styles.flex}>
        <Text style={type.bodyBold}>Android ऐप डाउनलोड करें · Download Android app</Text>
        <Text style={type.small}>फ़ोन में खोलें, "अनजान ऐप" की अनुमति दें · Open on the phone and allow install from this source</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, marginTop: 16 },
  icon: { width: 38, height: 38, borderRadius: 12, backgroundColor: colors.tileGreen, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '0deg' }] },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.8 },
});
