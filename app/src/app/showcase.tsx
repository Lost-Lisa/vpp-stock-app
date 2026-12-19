// Public product showcase: opened from the sign-in page ("View our products"), no login needed.
// Content comes from public/showcase (admin edits it: More → Showcase page). Nothing here is
// invented: quality / test results appear only when the admin has entered them.
import { useRouter } from 'expo-router';
import { BrandLogo } from '../components/BrandLogo';
import { VIVID } from '../theme/design';
import React, { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon } from '../components/Icon';
import { LangSwitch } from '../components/LangSwitch';
import { ProductPhoto } from '../components/ProductPhoto';
import { Text } from '../components/Text';
import { Button, Card } from '../components/ui';
import { liveBackend } from '../lib/backend';
import { useBi } from '../lib/lang';
import { BUILTIN_PRODUCTS, PRODUCT_CATEGORIES } from '../store/catalog';
import { colors, radius, type } from '../theme/tokens';
import { BRAND } from '../config/brand';

export interface ShowcaseCert {
  title: string;
  grade?: string;
  detail?: string;
}
export interface ShowcaseProduct {
  id: string;
  nameHi: string;
  nameEn: string;
  note?: string;
  category?: string;
}
export interface Showcase {
  about?: string;
  phone?: string;
  address?: string;
  certs?: ShowcaseCert[];
  products?: ShowcaseProduct[];
}

export default function ShowcaseScreen() {
  const router = useRouter();
  const bi = useBi();
  const insets = useSafeAreaInsets();
  const winW = useWindowDimensions().width;
  const wide = winW >= 760;
  // photo fills its card: 3 cards a row on wide screens, 2 on phones
  const cardW = Math.floor(wide ? (Math.min(980, winW) - 40 - 24) / 3 : (winW - 40 - 12) / 2);
  const [s, setS] = useState<Showcase | null>(null);

  useEffect(() => {
    liveBackend.getDoc('public', 'showcase').then((d) => setS((d as Showcase) ?? {})).catch(() => setS({}));
  }, []);

  const products: ShowcaseProduct[] = s?.products?.length ? s.products : BUILTIN_PRODUCTS.filter((p) => !p.hidden);
  const certs = s?.certs ?? [];

  return (
    <ScrollView style={styles.root} contentContainerStyle={{ paddingBottom: 24 }}>
      <View style={[styles.band, { paddingTop: insets.top + 18 }]}>
        <View style={styles.page}>
          <View style={styles.topRow}>
            <Pressable onPress={() => router.replace('/')} accessibilityRole="button" accessibilityLabel="Back to log in" style={styles.back}>
              <Icon name="arrow-left" size={20} color={colors.cream} />
            </Pressable>
            <View style={styles.flex} />
            <LangSwitch compact />
          </View>
          {VIVID ? (
            <View style={styles.logo}>
              <Text style={styles.logoText}>{BRAND.letter}</Text>
            </View>
          ) : (
            <BrandLogo size={84} radius={22} style={{ marginBottom: 12 }} />
          )}
          <Text style={styles.title}>{BRAND.name}</Text>
          <Text style={styles.tagline}>
            {s?.about || (VIVID ? bi(BRAND.about.hi, BRAND.about.en) : bi(BRAND.tagline.hi, BRAND.tagline.en))}
          </Text>
          {VIVID ? null : (
            <View style={styles.ranges}>
              {BRAND.ranges.map((r) => (
                <View key={r.en} style={styles.range}>
                  <Text style={styles.rangeText}>{bi(r.hi, r.en)}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>

      <View style={styles.page}>
        <Text style={[type.h2, styles.h]}>{bi('गुणवत्ता और टेस्ट रिपोर्ट', 'Quality and test reports')}</Text>
        {certs.length ? (
          <View style={styles.certs}>
            {certs.map((c, i) => (
              <Card key={i} style={[styles.cert, wide && styles.certWide]}>
                <View style={styles.certHead}>
                  <Icon name="seal-check" size={22} color={colors.success} />
                  <Text style={[type.bodyBold, styles.flex]}>{c.title}</Text>
                  {c.grade ? (
                    <View style={styles.grade}>
                      <Text style={styles.gradeText}>{c.grade}</Text>
                    </View>
                  ) : null}
                </View>
                {c.detail ? <Text style={type.small}>{c.detail}</Text> : null}
              </Card>
            ))}
          </View>
        ) : (
          <Card>
            <Text style={type.small}>{bi('लैब और सरकारी टेस्ट रिपोर्ट जल्द यहाँ दिखेंगी', 'Lab and government test reports will be shown here soon')}</Text>
          </Card>
        )}

        <Text style={[type.h2, styles.h]}>{bi('हमारे उत्पाद', 'Our products')}</Text>
        <View style={styles.grid}>
          {products.map((p) => {
            const cat = PRODUCT_CATEGORIES.find((c) => c.id === p.category);
            return (
              <Card key={p.id} style={[styles.prod, { width: cardW }]} flush>
                <ProductPhoto productId={p.id} width={cardW} height={Math.round(cardW * 0.68)} />
                <View style={styles.prodText}>
                  <Text style={type.bodyBold} numberOfLines={2}>{bi(p.nameHi, p.nameEn)}</Text>
                  {cat ? <Text style={type.small}>{bi(cat.hi, cat.en)}</Text> : null}
                  {p.note ? <Text style={type.small} numberOfLines={2}>{p.note}</Text> : null}
                </View>
              </Card>
            );
          })}
        </View>

        {!VIVID ? (
          <>
            <Text style={[type.h2, styles.h]}>{bi('संपर्क करें', 'Contact us')}</Text>
            <Card style={styles.contact}>
              {BRAND.contact.people.map((c) => (
                <Pressable key={c.phone} onPress={() => Linking.openURL(`tel:${c.phone.replace(/\s/g, '')}`)} style={styles.contactRow} accessibilityRole="link">
                  <Icon name="phone" size={20} color={colors.primary} />
                  <Text style={[type.bodySemi, styles.flex]}>{c.name}</Text>
                  <Text style={type.bodySemi}>{c.phone}</Text>
                </Pressable>
              ))}
              <Pressable onPress={() => Linking.openURL(`mailto:${BRAND.contact.email}`)} style={styles.contactRow} accessibilityRole="link">
                <Icon name="receipt" size={20} color={colors.primary} />
                <Text style={[type.body, styles.flex]}>{BRAND.contact.email}</Text>
              </Pressable>
              <Pressable onPress={() => Linking.openURL(BRAND.contact.map)} style={styles.contactRow} accessibilityRole="link">
                <Icon name="map-pin" size={20} color={colors.primary} />
                <Text style={[type.body, styles.flex]}>{s?.address || BRAND.contact.address}</Text>
                <Text style={[type.chip, { color: colors.primary }]}>{bi('नक्शा', 'Map')}</Text>
              </Pressable>
            </Card>
          </>
        ) : s?.phone || s?.address ? (
          <>
            <Text style={[type.h2, styles.h]}>{bi('संपर्क करें', 'Contact us')}</Text>
            <Card style={styles.contact}>
              {s.phone ? (
                <Pressable onPress={() => Linking.openURL(`tel:${s.phone}`)} style={styles.contactRow} accessibilityRole="link">
                  <Icon name="phone" size={20} color={colors.primary} />
                  <Text style={type.bodySemi}>{s.phone}</Text>
                </Pressable>
              ) : null}
              {s.address ? (
                <View style={styles.contactRow}>
                  <Icon name="map-pin" size={20} color={colors.primary} />
                  <Text style={[type.body, styles.flex]}>{s.address}</Text>
                </View>
              ) : null}
            </Card>
          </>
        ) : null}

        <Button hi="लॉगिन करें" en="Log in" style={styles.h} onPress={() => router.replace('/')} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  band: { backgroundColor: colors.primary, paddingBottom: 28 },
  page: { width: '100%', maxWidth: 980, alignSelf: 'center', paddingHorizontal: 20 },
  topRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 16 },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  flex: { flex: 1, minWidth: 0 },
  logo: { width: 60, height: 60, borderRadius: 18, backgroundColor: colors.lime, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  logoText: { fontSize: 30, fontWeight: '900', color: colors.primary },
  title: { ...type.hTitle, color: colors.cream },
  tagline: { ...type.body, color: colors.cream78, marginTop: 6 },
  ranges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  range: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)' },
  rangeText: { ...type.chip, color: colors.cream },
  h: { marginTop: 24, marginBottom: 10 },
  certs: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cert: { width: '100%', gap: 6 },
  certWide: { width: '48.5%' },
  certHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grade: { backgroundColor: colors.success, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 4 },
  gradeText: { color: colors.white, fontWeight: '900', fontSize: 15 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  prod: { overflow: 'hidden' },
  prodText: { padding: 12, gap: 2 },
  contact: { gap: 12 },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
});
