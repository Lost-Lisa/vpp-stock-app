import { useMood } from '../store/mood';
import { useBrand } from '../store/brand';
import { useModules } from '../store/trials';
import { useApprovals } from '../store/approvals';
import { BrandLogo } from './BrandLogo';
import { FestiveHat } from './FestiveLayer';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../store/auth';
import { PhIconName } from '../theme/phIcons';
import { colors, radius, type } from '../theme/tokens';
import { Avatar } from './Avatar';
import { VIVID } from '../theme/design';
import { Icon } from './Icon';
import { Text } from './Text';
import { BRAND } from '../config/brand';
import { dataAttr } from './WebPolish';

const TABS: Record<string, { label: string; icon: PhIconName }> = {
  index: { label: 'होम', icon: 'house' },
  trials: { label: 'ट्रायल', icon: 'factory' },
  stock: { label: 'स्टॉक', icon: 'stack' },
  sales: { label: 'बिक्री', icon: 'shopping-cart' },
  approvals: { label: 'सूचना', icon: 'bell' },
  more: { label: 'और', icon: 'dots-three' },
};

export const WIDE = 900;

// Vivid design (mockup): four tabs; Sales and Accounts open from the home tiles / More.
const VIVID_TABS: Record<string, { label: string; icon: PhIconName }> = {
  index: { label: 'होम', icon: 'house' },
  stock: { label: 'स्टॉक', icon: 'cube' },
  reports: { label: 'रिपोर्ट्स', icon: 'chart-bar' },
  more: { label: 'अधिक', icon: 'dots-three' },
};

/** Bottom navigation on phones, left sidebar on wide screens. Hidden while the keyboard is open. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const brand = useBrand();
  const { skin } = useMood();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const { can, member, meta, isAdmin } = useAuth();
  const trialsOn = !!useModules().modules?.trials;
  const approver = !VIVID && (isAdmin || (['approve', 'apProduction', 'apOrders', 'apSales', 'apAmount', 'apStock', 'apTrials'] as const).some((k) => can(k)));
  const waiting = useApprovals(approver).count;
  const hidden: Record<string, boolean> = {
    sales: !(can('seeMoney') || can('sales') || can('payments')),
    accounts: !(can('seeMoney') || can('expenses')),
    // Trials sits next to Home only when the firm has it turned on (Company page)
    trials: !(trialsOn && can('trials')),
    // Notifications: approvals and flags for approvers, low stock for everyone (classic site only)
    approvals: VIVID,
  };
  const [keyboardOpen, setKeyboardOpen] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardOpen && !wide) return null;

  const items = state.routes.map((route, index) => {
    const tab = (VIVID ? VIVID_TABS : TABS)[route.name];
    if (!tab || hidden[route.name]) return null;
    const focused = state.index === index;
    const onPress = () => {
      const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
      if (!focused && !event.defaultPrevented) navigateToTab(route.key);
    };
    const color = wide ? (focused ? skin?.sideText ?? colors.primary : colors.cream78) : focused ? colors.primary : colors.mutedForeground;
    return (
      <Pressable
        key={route.key}
        onPress={onPress}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={tab.label}
        {...(wide && !focused ? dataAttr({ sideItem: '' }) : {})}
        style={({ pressed }) => [
          wide ? styles.sideItem : styles.item,
          focused && (wide ? styles.sideActive : VIVID ? styles.activeVivid : styles.active),
          focused && wide && skin ? { backgroundColor: skin.sideActive } : null,
          pressed && styles.pressed,
        ]}
      >
        <View>
          <Icon name={tab.icon} size={wide ? 20 : 22} color={color} />
          {route.name === 'approvals' && waiting > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{waiting > 99 ? '99+' : String(waiting)}</Text>
            </View>
          ) : null}
        </View>
        <Text style={[type.tab, wide && styles.sideLabel, { color }]}>{tab.label}</Text>
      </Pressable>
    );
  });

  if (wide) {
    return (
      <View style={[styles.sidebar, { paddingTop: insets.top + 24 }, skin ? { backgroundColor: skin.side } : null]} accessibilityRole="tablist" {...dataAttr({ side: '' })}>
        <View style={styles.brand}>
          {VIVID ? (
            <View style={styles.mark}>
              <Text style={styles.markText}>{BRAND.letter}</Text>
            </View>
          ) : (
            <BrandLogo size={44} radius={12} />
          )}
          <View style={styles.flex}>
            <Text style={styles.brandName} numberOfLines={1}>{meta?.firmName || BRAND.name}</Text>
            <Text style={styles.brandSub}>{brand.short}</Text>
          </View>
        </View>
        <View style={styles.sideList}>{items}</View>
        <View style={styles.sideUser}>
          <FestiveHat size={34}>
            <Avatar name={member?.name ?? ''} photo={member?.photo} size={34} />
          </FestiveHat>
          <Text style={styles.sideUserName} numberOfLines={1}>{member?.name}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.bar, { paddingBottom: 8 + insets.bottom }, skin ? { borderTopColor: skin.accent, borderTopWidth: 3 } : null]} accessibilityRole="tablist">
      {items}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', top: -6, right: -10, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, backgroundColor: colors.destructive, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  flex: { flex: 1, minWidth: 0 },
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 8,
    paddingHorizontal: 10,
    gap: 4,
  },
  item: { flex: 1, minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 14 },
  active: { backgroundColor: colors.sage },
  activeVivid: { backgroundColor: colors.sage },
  pressed: { opacity: 0.7 },
  sidebar: { width: 240, backgroundColor: colors.primary, paddingHorizontal: 16, paddingBottom: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, marginBottom: 32 },
  mark: { width: 40, height: 40, borderRadius: VIVID ? 10 : 13, backgroundColor: VIVID ? colors.cream : colors.gold, alignItems: 'center', justifyContent: 'center' },
  markText: { color: colors.primary, fontSize: 22, lineHeight: 28, fontWeight: VIVID ? '600' : '900' },
  brandName: { color: colors.cream, fontSize: 15, lineHeight: 20, fontWeight: VIVID ? '600' : '800' },
  brandSub: VIVID ? { color: colors.cream70, fontSize: 12, lineHeight: 16 } : { color: colors.cream70, fontSize: 10, lineHeight: 14, fontWeight: '700', letterSpacing: 2 },
  sideList: { gap: 6 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, minHeight: 46, borderRadius: radius.md },
  sideActive: { backgroundColor: colors.lime },
  sideLabel: { fontSize: 14, lineHeight: 20 },
  sideUser: {
    marginTop: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.12)',
    paddingTop: 16,
    paddingHorizontal: 6,
  },
  sideUserName: { color: colors.cream, fontSize: 13, fontWeight: '700', flex: 1 },
});
