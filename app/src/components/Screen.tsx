import { useMood } from '../store/mood';
import React from 'react';
import { KeyboardAvoidingView, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SyncLine } from './SyncLine';
import { colors as c } from '../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store/store';
import { colors, spacing } from '../theme/tokens';
import { FadeIn, Skeleton, SkeletonCard } from './ui';
import { Icon } from './Icon';
import { Text } from './Text';
import { useOnline } from '../lib/online';
import { type } from '../theme/tokens';
import { LinearGradient } from 'expo-linear-gradient';
import { VIVID } from '../theme/design';

/** Placeholder that has the same shape as a screen, shown until the first data arrives. */
function ScreenSkeleton() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.skel, { paddingTop: insets.top + 16 }]} accessibilityLabel="Loading">
      <Skeleton width={110} height={11} />
      <Skeleton width={200} height={26} style={styles.g8} />
      <Skeleton height={170} radius={22} style={styles.g20} />
      <View style={styles.row}>
        <Skeleton height={92} radius={18} style={styles.flex} />
        <Skeleton height={92} radius={18} style={styles.flex} />
      </View>
      <SkeletonCard />
      <SkeletonCard lines={2} />
    </View>
  );
}

/** Standard tab screen: header + scrolling body. Shows a skeleton until data is ready, then fades in. */
export function Screen({ header, children }: { header: React.ReactNode; children: React.ReactNode }) {
  const { skin } = useMood();
  const { ready, refresh, syncing } = useStore();
  const online = useOnline();
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.root, skin ? { backgroundColor: skin.bg } : null]}>
      {VIVID ? null : (
        <LinearGradient
          pointerEvents="none"
          colors={[skin ? `${skin.accent}2e` : 'rgba(216, 230, 183, 0.55)', skin ? `${skin.accent}00` : 'rgba(216, 230, 183, 0)']}
          style={styles.glow}
        />
      )}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => refresh()} tintColor={c.primary} colors={[c.primary]} />}
      >
        <View style={[styles.page, skin ? { paddingTop: 22 } : null]}>
          {!online ? (
            <View style={styles.offline} accessibilityRole="alert">
              <Icon name="wifi-slash" size={18} color={colors.white} />
              <Text style={[type.bodySemi, styles.offlineText]}>इंटरनेट नहीं है, कुछ भी अपडेट या सेव नहीं होगा · No internet. Nothing will update or save.</Text>
            </View>
          ) : null}
          {ready ? (
            <FadeIn>
              {header}
              <View style={styles.body}>
                <SyncLine />
                {children}
              </View>
            </FadeIn>
          ) : (
            <ScreenSkeleton />
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 340 },
  offline: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.destructive, paddingHorizontal: 16, paddingVertical: 10, marginHorizontal: 12, marginTop: 10, borderRadius: 12 },
  offlineText: { color: colors.white, flex: 1 },
  scroll: { paddingBottom: 32 },
  page: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  body: { paddingHorizontal: spacing.gutter, paddingTop: 24 },
  skel: { paddingHorizontal: spacing.gutter },
  g8: { marginTop: 8 },
  g20: { marginTop: 20 },
  row: { flexDirection: 'row', gap: 12, marginTop: 16 },
  flex: { flex: 1 },
});
