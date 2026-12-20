// Approvals (approver users): production entries, order cancel requests and cash spending wait here.
// Approve, turn down, or leave it: an item with no decision stays pending.
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Card, Chip, EmptyNote, ErrorNote, Label, SkeletonCard } from '../components/ui';
import { groupIN, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { openProof } from '../lib/proof';
import { useSubmit } from '../lib/useSubmit';
import { useApprovals } from '../store/approvals';
import { useAuth } from '../store/auth';
import { useBagActions, useBags } from '../store/bags';
import { CASH_PURPOSES } from '../store/cash';
import { productById } from '../store/catalog';
import { orderPieces, useOrderActions } from '../store/orders';
import { colors, type } from '../theme/tokens';

const dt = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
type Tab = 'all' | 'production' | 'orders' | 'cash';

export default function ApprovalsScreen() {
  const bi = useBi();
  const router = useRouter();
  const { can, isAdmin } = useAuth();
  const allowed = isAdmin || can('approve');
  const { pending, decideProduction, decideCash } = useApprovals(allowed);
  const orders = useOrderActions();
  const bagActions = useBagActions();
  const { bags } = useBags();
  const submit = useSubmit();
  const [tab, setTab] = useState<Tab>('all');
  const [sure, setSure] = useState('');

  if (!allowed)
    return (
      <Screen header={<ScreenHeader back eyebrow="मंज़ूरी · Approvals" title={bi('मंज़ूरी', 'Approvals')} />}>
        <Card style={styles.gap}>
          <EmptyNote hi="यह पेज मंज़ूरी देने वालों के लिए है" en="This page is for approvers" />
        </Card>
      </Screen>
    );

  const n = pending ? { production: pending.production.length, orders: pending.cancels.length, cash: pending.cash.length } : { production: 0, orders: 0, cash: 0 };
  const show = (t: Tab) => tab === 'all' || tab === t;
  // two taps on "Turn down": nothing is undone by a stray tap
  const twice = (key: string, fn: () => Promise<void>) => (sure === key ? void submit.run(fn).then(() => setSure('')) : setSure(key));

  return (
    <Screen header={<ScreenHeader eyebrow="मंज़ूरी · Approvals" title={bi('मंज़ूरी के लिए', 'Waiting for approval')} subtitle={bi('मंज़ूर करें, नामंज़ूर करें, या छोड़ दें (बाकी रहेगा)', 'Approve, turn down, or leave it (it stays pending)')} />}>
      <View style={[styles.chips, styles.gap]}>
        <Chip label={bi(`सब (${n.production + n.orders + n.cash})`, `All (${n.production + n.orders + n.cash})`)} selected={tab === 'all'} tone={tab === 'all' ? 'ok' : 'neutral'} onPress={() => setTab('all')} />
        <Chip label={bi(`उत्पादन (${n.production})`, `Production (${n.production})`)} selected={tab === 'production'} tone={tab === 'production' ? 'ok' : 'neutral'} onPress={() => setTab('production')} />
        <Chip label={bi(`ऑर्डर रद्द (${n.orders})`, `Order cancel (${n.orders})`)} selected={tab === 'orders'} tone={tab === 'orders' ? 'ok' : 'neutral'} onPress={() => setTab('orders')} />
        <Chip label={bi(`नकद ख़र्च (${n.cash})`, `Cash spent (${n.cash})`)} selected={tab === 'cash'} tone={tab === 'cash' ? 'ok' : 'neutral'} onPress={() => setTab('cash')} />
      </View>
      <ErrorNote message={submit.error} />
      {!pending ? (
        <SkeletonCard lines={5} style={styles.gap} />
      ) : (
        <>
          {show('production') ? (
            <Card style={styles.gap}>
              <Label>{bi(`उत्पादन (${n.production})`, `Production (${n.production})`)}</Label>
              <Text style={type.small}>{bi('स्टॉक में जुड़ चुका है; नामंज़ूर करने पर वापस घटेगा।', 'Already counted in stock; turning it down takes it back out.')}</Text>
              {pending.production.length ? (
                pending.production.map((m) => {
                  const p = productById(m.productId);
                  return (
                    <View key={m.id} style={styles.item}>
                      <View style={styles.flex}>
                        <Text style={type.bodySemi}>{`${p.nameEn} · ${groupIN(m.qty)} ${p.unit}`}</Text>
                        <Text style={type.small}>{[m.forName || m.byName, m.machineName, dt(m.at), m.note].filter(Boolean).join(' · ')}</Text>
                      </View>
                      <Chip label={bi('देखें', 'Open')} onPress={() => router.push({ pathname: '/stock', params: { product: m.productId } })} />
                      <Chip tone="ok" selected label={bi('मंज़ूर', 'Approve')} onPress={() => void submit.run(() => decideProduction(m, true))} />
                      <Chip tone={sure === `p${m.id}` ? 'due' : 'neutral'} label={sure === `p${m.id}` ? bi('पक्का? स्टॉक घटेगा', 'Sure? Stock goes down') : bi('नामंज़ूर', 'Turn down')} onPress={() => twice(`p${m.id}`, () => decideProduction(m, false))} />
                    </View>
                  );
                })
              ) : (
                <Text style={type.small}>{bi('कुछ बाकी नहीं', 'Nothing waiting')}</Text>
              )}
            </Card>
          ) : null}

          {show('orders') ? (
            <Card style={styles.gap}>
              <Label>{bi(`ऑर्डर रद्द करने की माँग (${n.orders})`, `Order cancel requests (${n.orders})`)}</Label>
              {pending.cancels.length ? (
                pending.cancels.map((o) => (
                  <View key={o.id} style={styles.item}>
                    <View style={styles.flex}>
                      <Text style={type.bodySemi}>{`${o.no} · ${o.customer} · ${groupIN(orderPieces(o))} pcs`}</Text>
                      <Text style={type.small}>{bi(`${o.cancelRequest?.by} ने माँगा · ${dt(o.cancelRequest?.at)}`, `Asked by ${o.cancelRequest?.by} · ${dt(o.cancelRequest?.at)}`)}{o.cancelRequest?.reason ? ` · ${o.cancelRequest.reason}` : ''}</Text>
                    </View>
                    <Chip label={bi('देखें', 'Open')} onPress={() => router.push({ pathname: '/orders', params: { tab: 'open' } })} />
                    <Chip
                      tone={sure === `o${o.id}` ? 'due' : 'ok'}
                      selected
                      label={sure === `o${o.id}` ? bi('पक्का रद्द? बैग वापस', 'Sure? Cancel, bags go back') : bi('रद्द मंज़ूर', 'Approve cancel')}
                      onPress={() =>
                        twice(`o${o.id}`, async () => {
                          await bagActions.release({ kind: 'order', id: o.id }, bags ?? []);
                          await orders.cancel(o);
                        })
                      }
                    />
                    <Chip label={bi('ऑर्डर चालू रखें', 'Keep order')} onPress={() => void submit.run(() => orders.keepOrder(o))} />
                  </View>
                ))
              ) : (
                <Text style={type.small}>{bi('कुछ बाकी नहीं', 'Nothing waiting')}</Text>
              )}
            </Card>
          ) : null}

          {show('cash') ? (
            <Card style={styles.gap}>
              <Label>{bi(`नकद ख़र्च (${n.cash})`, `Cash spent (${n.cash})`)}</Label>
              {pending.cash.length ? (
                pending.cash.map((u) => {
                  const p = CASH_PURPOSES.find((x) => x.id === u.purpose);
                  return (
                    <View key={u.id} style={styles.item}>
                      <View style={styles.flex}>
                        <Text style={type.bodySemi}>{`${u.holderName} · ${rupee(u.amount)}`}</Text>
                        <Text style={type.small}>{[p ? bi(p.hi, p.en) : u.purpose, u.note, dt(u.at)].filter(Boolean).join(' · ')}</Text>
                      </View>
                      {u.proofId ? <Chip label={bi('🧾 बिल', '🧾 Bill')} onPress={() => openProof(u.proofId!)} /> : null}
                      <Chip label={bi('देखें', 'Open')} onPress={() => router.push('/cash')} />
                      <Chip tone="ok" selected label={bi('मंज़ूर', 'Approve')} onPress={() => void submit.run(() => decideCash(u, true))} />
                      <Chip tone={sure === `c${u.id}` ? 'due' : 'neutral'} label={sure === `c${u.id}` ? bi('पक्का?', 'Sure?') : bi('नामंज़ूर', 'Turn down')} onPress={() => twice(`c${u.id}`, () => decideCash(u, false))} />
                    </View>
                  );
                })
              ) : (
                <Text style={type.small}>{bi('कुछ बाकी नहीं', 'Nothing waiting')}</Text>
              )}
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flex: { flex: 1, minWidth: 180, gap: 2 },
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
