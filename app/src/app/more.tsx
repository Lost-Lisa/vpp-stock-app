import React from 'react';
import { useModules } from '../store/trials';
import { Pressable, StyleSheet, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { DemoNote } from '../components/AuthScreen';
import { DownloadApp } from '../components/DownloadApp';
import { LangSwitch } from '../components/LangSwitch';
import { ListLink } from '../components/ListLink';
import { useRouter } from 'expo-router';
import { VIVID } from '../theme/design';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { Button, Card, Chip, Hairline, Label, SectionHeader } from '../components/ui';
import { APP_SCHEMA, APP_VERSION } from '../config/firebase';
import { setEnv } from '../lib/env';
import { useAuth } from '../store/auth';
import { groupById } from '../store/catalog';
import { useStore } from '../store/store';
import { Member } from '../store/types';
import { colors, type } from '../theme/tokens';
import { usePageUsage } from '../lib/usage';

function MemberRow({ m, me }: { m: Member; me: boolean }) {
  const sheets = useSheets();
  const g = groupById(m.group);
  const tone = m.status === 'pending' ? 'pending' : m.status === 'disabled' ? 'due' : m.role === 'admin' ? 'ok' : 'neutral';
  const label = m.status === 'pending' ? 'मंज़ूरी बाकी · Pending' : m.status === 'disabled' ? 'बंद · Disabled' : m.role === 'admin' ? 'Admin' : `${g.hi} · ${g.en}`;
  return (
    <Pressable
      onPress={() => sheets.open({ kind: 'user', user: m })}
      accessibilityRole="button"
      accessibilityLabel={`Edit ${m.name}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Avatar name={m.name} photo={m.photo} />
      <View style={styles.flex}>
        <Text style={type.bodySemi} numberOfLines={1}>{`${m.name}${me ? ' (आप)' : ''}`}</Text>
        <Text style={type.small} numberOfLines={1}>{m.email || (m.username ? `@${m.username}` : '')}</Text>
      </View>
      <Chip tone={tone} label={label} />
    </Pressable>
  );
}

function People() {
  const { data } = useStore();
  const { member } = useAuth();
  const sheets = useSheets();
  const order = { pending: 0, active: 1, disabled: 2 } as const;
  const list = data.members.slice().sort((a, b) => order[a.status] - order[b.status] || a.name.localeCompare(b.name));
  const waiting = list.filter((m) => m.status === 'pending').length;
  return (
    <>
      <SectionHeader hi="लोग और अनुमति" en={waiting ? `People · ${waiting} waiting` : 'People & permissions'} />
      <Card flush style={styles.cardGap}>
        {list.map((m, i) => (
          <View key={m.id}>
            {i > 0 ? <Hairline inset /> : null}
            <MemberRow m={m} me={m.id === member?.id} />
          </View>
        ))}
      </Card>
      <Button variant="accent" hi="PIN वाला यूज़र जोड़ें" en="Add username + PIN user" style={styles.cardGap} onPress={() => sheets.open({ kind: 'user' })} />
      <Label style={styles.note}>
        Gmail से लॉगिन करने वाले खुद आते हैं, यहाँ मंज़ूर करें · People who sign in with Google or sign up appear here to approve.
      </Label>
    </>
  );
}

function Partners() {
  const { data } = useStore();
  const sheets = useSheets();
  return (
    <>
      <SectionHeader hi="साझेदार" en="Partners" />
      <Card flush style={styles.cardGap}>
        {data.partners
          .slice()
          .sort((a, b) => a.id.localeCompare(b.id))
          .map((p, i) => (
            <View key={p.id}>
              {i > 0 ? <Hairline inset /> : null}
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={type.bodySemi}>{p.nameHi}</Text>
                  <Text style={type.small}>{`${p.roleHi} · ${p.roleEn}`}</Text>
                </View>
                <Chip tone="neutral" label="नाम बदलें" onPress={() => sheets.open({ kind: 'partner', partnerId: p.id })} />
              </View>
            </View>
          ))}
      </Card>
    </>
  );
}

export default function MoreScreen() {
  const { member, info, isAdmin, logout, demo, can } = useAuth();
  const trialsOn = !!useModules().modules?.trials;
  const router = useRouter();
  const seeSales = can('seeMoney') || can('sales') || can('payments');
  const { data, live, setLive, env } = useStore();
  const sheets = useSheets();
  const g = member ? groupById(member.group) : null;

  return (
    <Screen header={<ScreenHeader eyebrow="Settings · सेटिंग" title={VIVID ? "अधिक" : "और"} subtitle="More · account & settings" />}>
      {demo ? <DemoNote /> : null}
      {!VIVID ? <QuickPages uid={info?.uid} /> : null}
      <SectionHeader hi="आपका खाता" en="Your account" />
      <Card style={styles.cardGap}>
        <Pressable onPress={() => sheets.open({ kind: 'profile' })} accessibilityRole="button" accessibilityLabel="Edit profile" style={styles.me}>
          <Avatar name={member?.name ?? ''} photo={member?.photo} size={56} />
          <View style={styles.flex}>
            <Text style={type.bodySemi}>{member?.name}</Text>
            <Text style={type.small}>{info?.email || (member?.username ? `@${member.username}` : '')}</Text>
            <Text style={type.small}>{isAdmin ? 'Admin' : g ? `${g.hi} · ${g.en}` : ''}</Text>
          </View>
          {/* plain label: the whole row is already the button (a button inside a button is invalid on web) */}
          <Chip tone="neutral" label="बदलें" />
        </Pressable>
        <Button variant="secondary" hi="लॉग आउट" en="Log out" style={styles.gapLg} onPress={logout} />
      </Card>

      <MoreGroup hi="बिक्री और पैसा" en="Sales & money" items={[
            { show: VIVID && seeSales, node: <ListLink icon="shopping-cart" title="बिक्री और ऑर्डर · Sales & orders" sub="नई बिक्री, डिलीवरी, ग्राहक खाता" onPress={() => router.navigate('/sales')} /> },
            { show: !VIVID && seeSales && can('orders'), node: <ListLink icon="target" title="ऑर्डर बुक करें और उत्पादन लक्ष्य · Book orders & targets" sub="स्टॉक, ETD, लागत, मुनाफ़ा, रोज़ का लक्ष्य · Stock, ETD, cost, profit, daily target" onPress={() => router.push('/orders')} /> },
            { show: seeSales, node: <ListLink icon="users" title="ग्राहक · Customers" sub="नाम या नंबर से खोजें · search by name or number" onPress={() => router.push('/customers')} /> },
            { show: seeSales, node: <ListLink icon="receipt" title="ग्राहक खाता · Customer ledger" sub="ग्राहक, महीना, बिक्री, भुगतान, रसीद · By customer and month" onPress={() => router.push('/ledger')} /> },
            { show: !VIVID && seeSales, node: <ListLink icon="wallet" title="हाथ में नकद · Cash in hand" sub="किसके पास कितना नकद, जमा, ख़र्च की मंज़ूरी · Who holds cash, deposits, approvals" onPress={() => router.push('/cash')} /> },
            { show: !VIVID && seeSales && (can('payments') || can('seeMoney')), node: <ListLink icon="currency-inr" title="स्टेटमेंट · Bank & cash statement" sub="बिक्री, भुगतान, नकद जमा, रसीदें · Sales, payments, deposits, proofs" onPress={() => router.push('/statement')} /> },
            { show: can('seeMoney') || can('expenses') || can('settle'), node: <ListLink icon="wallet" title="खर्च और साझेदार · Expenses & partners" sub="साझेदारों का देय, खर्च सूची" onPress={() => router.navigate('/accounts')} /> },
            { show: !VIVID && seeSales, node: <ListLink icon="clipboard-text" title="बिल और GST · Billing & GST" sub="हमारा GSTIN, GST दर, बैंक, शर्तें · Our GSTIN, rate, bank, terms" onPress={() => router.push('/billing')} /> },
            { show: seeSales, node: <ListLink icon="tag" title="रेट सूची · Price list" sub={can('setPrices') ? 'रेट बदलें · edit prices' : 'सिर्फ़ देखें · view only'} onPress={() => router.push('/prices')} /> },
            { show: !VIVID && seeSales, node: <ListLink icon="target" title="बिक्री का नक्शा · Sales map" sub="तुरंत बिक्री कहाँ हुई · Where quick sales happened" onPress={() => router.push('/salesmap')} /> },
          ]} />
      <MoreGroup hi="उत्पादन और माल" en="Production & stock" items={[
            { show: !VIVID && seeSales, node: <ListLink icon="barcode" title="बैग और टैग · Bags & tags" sub="बैग में भरें, टैग छापें, स्कैन करें · Pack, print tags, scan" onPress={() => router.push('/bags')} /> },
            { show: true, node: <ListLink icon="shipping-container" title="कच्चा माल · Raw material" sub="दाना (PP, HDPE), मास्टरबैच, पैकिंग · Granules, masterbatch, packing, suppliers" onPress={() => router.push('/materials')} /> },
            { show: true, node: <ListLink icon="flask" title="कच्चा माल प्रति उत्पाद · Raw material per product" sub="प्रति पीस ग्राम, मास्टरबैच %, मज़दूर, ख़र्च · Grams per piece, masterbatch, labour, cost" onPress={() => router.push('/recipes')} /> },
            { show: !VIVID && seeSales && trialsOn && can('trials'), node: <ListLink icon="factory" title="मोल्ड ट्रायल · Mould trials" sub="मशीन बुकिंग, मोल्ड, सुधार, बिल · Booking, moulds, corrections, invoices" onPress={() => router.push('/trials')} /> },
            { show: !VIVID && (isAdmin || can('trials') || can('production') || can('apTrials')), node: <ListLink icon="factory" title="जॉब वर्क · Job work" sub="पार्टी का मोल्ड और माल, हमारी मशीन · Vendor mould & material, our machine" onPress={() => router.push('/jobs')} /> },
            { show: !VIVID && seeSales, node: <ListLink icon="factory" title="मशीनें · Machines" sub="उत्पादन किस मशीन पर · Which machine made the production" onPress={() => router.push('/machines')} /> },
            { show: isAdmin, node: <ListLink icon="cube" title="उत्पाद · Products" sub="नया उत्पाद, नाम, विवरण, आइकन, फ़ोटो · New product, name, details, icon, photo" onPress={() => router.push('/products')} /> },
          ]} />
      <MoreGroup hi="रिपोर्ट" en="Reports & activity" items={[
            { show: can('reports'), node: <ListLink icon="chart-line-up" title="रिपोर्ट और ग्राफ़ · Reports" sub="दैनिक, साप्ताहिक, मासिक, वार्षिक" onPress={() => router.push('/reports')} /> },
            { show: true, node: <ListLink icon="clock-counter-clockwise" title="हाल की गतिविधि · Recent activity" sub="तारीख से छाँटें · filter by date range" onPress={() => router.push('/activity')} /> },
          ]} />
      <MoreGroup hi="फ़र्म सेटिंग" en="Firm setup" items={[
            { show: !VIVID && seeSales && isAdmin, node: <ListLink icon="house" title="कंपनी · Company name & logo" sub="नाम, छोटा नाम, लोगो · Name, short name, logo" onPress={() => router.push('/company')} /> },
            { show: true, node: <ListLink icon="steering-wheel" title="ड्राइवर · Drivers" sub="नाम, मोबाइल, गाड़ी नंबर" onPress={() => router.push('/drivers')} /> },
            { show: isAdmin, node: <ListLink icon="cloud-sun" title="मौसम की जगह · Weather place" sub="होम पर दिखने वाला मौसम · Town for the weather on Home" onPress={() => sheets.open({ kind: 'weather' })} /> },
            { show: isAdmin, node: <ListLink icon="storefront" title="शोकेस पेज · Showcase page" sub="सबके लिए उत्पाद और टेस्ट रिपोर्ट · Public products and test reports" onPress={() => sheets.open({ kind: 'showcase' })} /> },
          ]} />
      <View style={styles.section}>
        <SectionHeader hi="डेटा बचत" en="Data saver" />
        <Card style={styles.cardGap}>
          <Pressable onPress={() => setLive(!live)} accessibilityRole="switch" accessibilityState={{ checked: live }} accessibilityLabel="Live updates" style={styles.me}>
            <View style={styles.flex}>
              <Text style={type.bodySemi}>लाइव अपडेट · Live updates</Text>
              <Text style={type.small}>
                {live
                  ? 'चालू: दूसरों की एंट्री तुरंत दिखती है, ज़्यादा डेटा · On: others’ entries appear instantly, uses more data'
                  : 'बंद (कम डेटा): खोलने, नीचे खींचने या सेव करने पर सिर्फ़ नई एंट्री आती है · Off (low data): only new entries are fetched when you open, pull down or save'}
              </Text>
            </View>
            <View style={[styles.track, live && styles.trackOn]}>
              <View style={[styles.knob, live && styles.knobOn]} />
            </View>
          </Pressable>
        </Card>
      </View>

      <View style={styles.section}>
        <SectionHeader hi="भाषा" en="Language" />
        <Card style={styles.cardGap}>
          <LangSwitch />
        </Card>
      </View>

      {isAdmin ? (
        <>
          <View style={styles.section}>
            <People />
          </View>
          <View style={styles.section}>
            <Partners />
          </View>
          <View style={styles.section}>
            <SectionHeader hi="डेटा" en="Data" />
            <Card style={styles.cardGap}>
              <Text style={type.body}>{`डेटा इस तारीख से गिना जा रहा है: ${data.meta?.dataStartDate ?? ''}`}</Text>
              <Label style={styles.gap}>Counting data from this day. Test entries before it are ignored, never deleted.</Label>
              <Button variant="secondary" hi="तारीख बदलें" en="Change start date" style={styles.gapLg} onPress={() => sheets.open({ kind: 'startDate' })} />
            </Card>
          </View>
          <View style={styles.section}>
            <SectionHeader hi="असली या टेस्ट डेटा" en="Real or test data" />
            <Card style={styles.cardGap}>
              <View style={styles.envRow}>
                {(['live', 'test'] as const).map((e) => (
                  <Pressable
                    key={e}
                    onPress={() => setEnv(e)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: env === e }}
                    style={[styles.envOpt, env === e && (e === 'test' ? styles.envTest : styles.envLive)]}
                  >
                    <Text style={[type.bodySemi, env === e && { color: e === 'test' ? colors.white : colors.primaryForeground }]}>
                      {e === 'live' ? 'असली · Real' : 'टेस्ट · Test'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Label style={styles.gap}>
                {env === 'test'
                  ? 'टेस्ट डेटा: सिर्फ़ आपके (admin) लिए अलग कॉपी, असली स्टॉक/बिक्री पर असर नहीं · Test: a separate copy only admins see; real stock and sales are not touched'
                  : 'असली डेटा: सब यही देखते हैं · Real: the data everyone works on'}
              </Label>
              <Button
                variant="danger"
                hi={env === 'test' ? 'टेस्ट डेटा रीसेट करें' : 'असली डेटा रीसेट करें'}
                en={env === 'test' ? 'Reset test data' : 'Reset real data'}
                style={styles.gapLg}
                onPress={() => sheets.open({ kind: 'reset' })}
              />
            </Card>
          </View>
        </>
      ) : null}

      <DownloadApp />
      <Label style={styles.note}>
        {`App ${APP_VERSION} · DB v${data.meta?.schemaVersion ?? APP_SCHEMA} · ${demo ? 'Demo' : 'Firebase'}`}
      </Label>
    </Screen>
  );
}

/** A titled card of links; hidden links are skipped and the dividers follow the visible ones. */
function MoreGroup({ hi, en, items }: { hi: string; en: string; items: { show: boolean; node: React.ReactElement }[] }) {
  const shown = items.filter((x) => x.show);
  if (!shown.length) return null;
  return (
    <View style={styles.section}>
      <SectionHeader hi={hi} en={en} />
      <Card flush style={styles.cardGap}>
        {shown.map((x, i) => (
          <React.Fragment key={i}>
            {i > 0 ? <Hairline inset /> : null}
            {x.node}
          </React.Fragment>
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  flex: { flex: 1, minWidth: 0 },
  section: { marginTop: 24 },
  cardGap: { marginTop: 12 },
  gap: { marginTop: 8 },
  gapLg: { marginTop: 16 },
  note: { marginTop: 16, color: colors.mutedForeground },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.75 },
  track: { width: 46, height: 28, borderRadius: 14, backgroundColor: colors.muted, padding: 3, borderWidth: 1, borderColor: colors.border },
  trackOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.card },
  knobOn: { transform: [{ translateX: 18 }] },
  envRow: { flexDirection: 'row', gap: 8 },
  envOpt: { flex: 1, minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
  envLive: { backgroundColor: colors.primary, borderColor: colors.primary },
  envTest: { backgroundColor: colors.warning, borderColor: colors.warning },
});

/** Names for pages that can show in "Recently used" / "Most used". */
const PAGE_NAMES: Record<string, string> = {
  '/sales': 'बिक्री · Sales', '/orders': 'ऑर्डर · Orders', '/stock': 'स्टॉक · Stock', '/bags': 'बैग · Bags', '/materials': 'कच्चा माल · Raw material',
  '/recipes': 'रेसिपी · Recipes', '/customers': 'ग्राहक · Customers', '/ledger': 'खाता · Ledger', '/statement': 'स्टेटमेंट · Statement', '/cash': 'नकद · Cash',
  '/accounts': 'खर्च · Expenses', '/billing': 'बिल · Billing', '/prices': 'रेट · Prices', '/machines': 'मशीनें · Machines', '/trials': 'ट्रायल · Trials',
  '/reports': 'रिपोर्ट · Reports', '/jobs': 'जॉब वर्क · Job work', '/activity': 'गतिविधि · Activity', '/drivers': 'ड्राइवर · Drivers', '/products': 'उत्पाद · Products', '/salesmap': 'नक्शा · Sales map',
};

function QuickPages({ uid }: { uid?: string }) {
  const router = useRouter();
  const { recent, most } = usePageUsage(uid);
  const r = recent.filter((p) => PAGE_NAMES[p]).slice(0, 4);
  const m = most.filter((p) => PAGE_NAMES[p] && !r.includes(p)).slice(0, 4);
  if (!r.length && !m.length) return null;
  const row = (list: string[]) => (
    <View style={styles.quick}>
      {list.map((p) => (
        <Chip key={p} tone="neutral" label={PAGE_NAMES[p]} onPress={() => router.push(p as never)} />
      ))}
    </View>
  );
  return (
    <Card style={styles.cardGap}>
      {r.length ? <Text style={type.small}>हाल में · Recently used</Text> : null}
      {r.length ? row(r) : null}
      {m.length ? <Text style={[type.small, r.length ? styles.gapLg : null]}>सबसे ज़्यादा · Most used</Text> : null}
      {m.length ? row(m) : null}
    </Card>
  );
}
