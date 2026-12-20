// Approvals: each approver sees only the kinds they may approve. Approve, turn down, or leave it:
// an item with no decision stays "under approval". The list refreshes by itself.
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
import { AP_KINDS, ApKind, useApprovals, useCanApprove } from '../store/approvals';
import { useBagActions, useBags } from '../store/bags';
import { useBillActions } from '../store/billing';
import { CASH_PURPOSES } from '../store/cash';
import { productById } from '../store/catalog';
import { qtyText } from '../store/materials';
import { orderPieces, orderTotal, useOrderActions } from '../store/orders';
import { roundLabel, useTrials } from '../store/trials';
import { colors, type } from '../theme/tokens';

const dt = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
type Tab = 'all' | ApKind;
const TAB_TEXT: Record<ApKind, { hi: string; en: string }> = {
  apProduction: { hi: 'उत्पादन', en: 'Production' },
  apOrders: { hi: 'ऑर्डर', en: 'Orders' },
  apSales: { hi: 'बिक्री', en: 'Sales' },
  apAmount: { hi: 'रकम', en: 'Amounts' },
  apStock: { hi: 'कच्चा माल', en: 'Stock orders' },
  apTrials: { hi: 'ट्रायल', en: 'Trials' },
};

interface Item {
  key: string;
  kind: ApKind;
  title: string;
  sub: string;
  open?: () => void;
  proof?: string;
  yesLabel?: string;
  noLabel?: string;
  /** the second tap on turn-down says what happens */
  noSure?: string;
  yes: () => Promise<void>;
  no: () => Promise<void>;
}

export default function ApprovalsScreen() {
  const bi = useBi();
  const router = useRouter();
  const ok = useCanApprove();
  const mine = AP_KINDS.filter(ok);
  const allowed = mine.length > 0;
  const ap = useApprovals(allowed);
  const orders = useOrderActions();
  const bagActions = useBagActions();
  const { decideBill } = useBillActions();
  const trials = useTrials(allowed && ok('apTrials'));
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

  const p = ap.pending;
  const items: Item[] = !p
    ? []
    : [
        ...p.production.map((m): Item => {
          const pr = productById(m.productId);
          return {
            key: `m${m.id}`,
            kind: 'apProduction',
            title: bi(`उत्पादन · ${pr.nameHi} · ${groupIN(m.qty)}`, `Production · ${pr.nameEn} · ${groupIN(m.qty)} ${pr.unit}`),
            sub: [m.forName || m.byName, m.machineName, dt(m.at), m.note].filter(Boolean).join(' · '),
            open: () => router.push({ pathname: '/stock', params: { product: m.productId } }),
            noSure: bi('पक्का? स्टॉक घटेगा', 'Sure? Stock goes down'),
            yes: () => ap.decideProduction(m, true),
            no: () => ap.decideProduction(m, false),
          };
        }),
        ...p.newOrders.map((o): Item => ({
          key: `n${o.id}`,
          kind: 'apOrders',
          title: bi(`नया ऑर्डर · ${o.no} · ${o.customer}`, `New order · ${o.no} · ${o.customer}`),
          sub: `${groupIN(orderPieces(o))} pcs · ${rupee(orderTotal(o))} · ${o.byName} · ${dt(o.at)}`,
          open: () => router.push({ pathname: '/orders', params: { tab: 'open' } }),
          noSure: bi('पक्का? ऑर्डर रद्द होगा', 'Sure? The order is cancelled'),
          yes: () => orders.decideOrder(o, true),
          no: async () => {
            await bagActions.release({ kind: 'order', id: o.id }, bags ?? []);
            await orders.decideOrder(o, false);
          },
        })),
        ...p.cancels.map((o): Item => ({
          key: `x${o.id}`,
          kind: 'apOrders',
          title: bi(`ऑर्डर रद्द करने की माँग · ${o.no} · ${o.customer}`, `Cancel request · ${o.no} · ${o.customer}`),
          sub: `${o.cancelRequest?.by} · ${dt(o.cancelRequest?.at)}${o.cancelRequest?.reason ? ` · ${o.cancelRequest.reason}` : ''}`,
          open: () => router.push({ pathname: '/orders', params: { tab: 'open' } }),
          yesLabel: bi('रद्द मंज़ूर', 'Approve cancel'),
          noLabel: bi('ऑर्डर चालू रखें', 'Keep order'),
          yes: async () => {
            await bagActions.release({ kind: 'order', id: o.id }, bags ?? []);
            await orders.cancel(o);
          },
          no: () => orders.keepOrder(o),
        })),
        ...p.sales.map((inv): Item => ({
          key: `s${inv.id}`,
          kind: 'apSales',
          title: bi(`बिक्री · ${inv.no} · ${inv.customer} · ${rupee(inv.total)}`, `Sale · ${inv.no} · ${inv.customer} · ${rupee(inv.total)}`),
          sub: `${inv.lines.map((l) => `${l.name} × ${groupIN(l.qty)}`).join(', ')} · ${inv.byName ?? ''} · ${dt(inv.at)}`,
          open: () => router.push({ pathname: '/invoice', params: { id: inv.id } }),
          noSure: bi('पक्का? बिल रद्द होगा', 'Sure? The bill is voided'),
          yes: () => decideBill(inv, true, bags ?? []),
          no: () => decideBill(inv, false, bags ?? []),
        })),
        ...p.cash.map((u): Item => {
          const pu = CASH_PURPOSES.find((x) => x.id === u.purpose);
          return {
            key: `c${u.id}`,
            kind: 'apAmount',
            title: bi(`नकद ख़र्च · ${u.holderName} · ${rupee(u.amount)}`, `Cash spent · ${u.holderName} · ${rupee(u.amount)}`),
            sub: [pu ? bi(pu.hi, pu.en) : u.purpose, u.note, dt(u.at)].filter(Boolean).join(' · '),
            open: () => router.push('/cash'),
            proof: u.proofId,
            yes: () => ap.decideCash(u, true),
            no: () => ap.decideCash(u, false),
          };
        }),
        ...p.purchases.map((x): Item => ({
          key: `p${x.id}`,
          kind: 'apStock',
          title: bi(`माल ख़रीद · ${x.materialName} · ${rupee(x.total)}`, `Purchase · ${x.materialName.split(' · ').pop()} · ${rupee(x.total)}`),
          sub: `${qtyText(x.qty)} ${x.unit} × ${rupee(x.rate)} · ${x.supplier} · ${x.byName ?? ''} · ${dt(x.at)}`,
          open: () => router.push({ pathname: '/materials', params: { view: 'purchases' } }),
          yes: () => ap.decidePurchase(x, true),
          no: () => ap.decidePurchase(x, false),
        })),
        ...p.supplierPays.map((x): Item => ({
          key: `q${x.id}`,
          kind: 'apStock',
          title: bi(`सप्लायर भुगतान · ${x.supplier} · ${rupee(x.amount)}`, `Supplier payment · ${x.supplier} · ${rupee(x.amount)}`),
          sub: [x.mode, x.ref && `UTR ${x.ref}`, x.byName, dt(x.at)].filter(Boolean).join(' · '),
          open: () => router.push({ pathname: '/materials', params: { view: 'dues' } }),
          proof: x.proofId,
          yes: () => ap.decideSupplierPay(x, true),
          no: () => ap.decideSupplierPay(x, false),
        })),
        ...p.trials.map((t): Item => ({
          key: `t${t.id}`,
          kind: 'apTrials',
          title: bi(`ट्रायल बुकिंग · ${t.mouldName} · ${roundLabel(t.round)}`, `Trial booking · ${t.mouldName} · ${roundLabel(t.round)}`),
          sub: `${t.party} · ${t.machineName} · ${dt(t.plannedStart)} · ${t.plannedHours} h × ₹${t.ratePerHour}`,
          open: () => router.push('/trials'),
          yes: () => trials.decideTrial(t, true),
          no: () => trials.decideTrial(t, false),
        })),
        ...p.trialInvoices.map((inv): Item => ({
          key: `i${inv.id}`,
          kind: 'apTrials',
          title: bi(`ट्रायल बिल · ${inv.no} · ${inv.party} · ${rupee(inv.total)}`, `Trial invoice · ${inv.no} · ${inv.party} · ${rupee(inv.total)}`),
          sub: `${inv.trialIds.length} trial(s) · ${dt(inv.at)}`,
          open: () => router.push('/trials'),
          yes: () => trials.decideInvoice(inv, true),
          no: () => trials.decideInvoice(inv, false),
        })),
      ];
  const count = (k: ApKind) => items.filter((x) => x.kind === k).length;
  const shown = items.filter((x) => tab === 'all' || x.kind === tab);
  const decide = (it: Item, yes: boolean) => {
    if (!yes && sure !== it.key) return setSure(it.key);
    void submit.run(yes ? it.yes : it.no).then(() => setSure(''));
  };

  return (
    <Screen header={<ScreenHeader eyebrow="मंज़ूरी · Approvals" title={bi('मंज़ूरी के लिए', 'Waiting for approval')} subtitle={bi('मंज़ूर करें, नामंज़ूर करें, या छोड़ दें (बाकी रहेगा) · अपने-आप ताज़ा होता है', 'Approve, turn down, or leave it (it stays pending) · refreshes by itself')} />}>
      <View style={[styles.chips, styles.gap]}>
        <Chip label={bi(`सब (${items.length})`, `All (${items.length})`)} selected={tab === 'all'} tone={tab === 'all' ? 'ok' : 'neutral'} onPress={() => setTab('all')} />
        {mine.map((k) => (
          <Chip key={k} label={`${bi(TAB_TEXT[k].hi, TAB_TEXT[k].en)} (${count(k)})`} selected={tab === k} tone={tab === k ? 'ok' : 'neutral'} onPress={() => setTab(k)} />
        ))}
      </View>
      <ErrorNote message={submit.error} />
      {!p ? (
        <SkeletonCard lines={5} style={styles.gap} />
      ) : (
        <Card style={styles.gap}>
          <Label>{bi(`मंज़ूरी बाकी (${shown.length})`, `Under approval (${shown.length})`)}</Label>
          {shown.length ? (
            shown.map((it) => (
              <View key={it.key} style={styles.item}>
                <View style={styles.flex}>
                  <Text style={type.bodySemi}>{it.title}</Text>
                  <Text style={type.small} numberOfLines={3}>{it.sub}</Text>
                </View>
                {it.proof ? <Chip label={bi('🧾 सबूत', '🧾 Proof')} onPress={() => openProof(it.proof!)} /> : null}
                {it.open ? <Chip label={bi('देखें', 'Open')} onPress={it.open} /> : null}
                <Chip tone="ok" selected label={it.yesLabel ?? bi('मंज़ूर', 'Approve')} onPress={() => decide(it, true)} />
                <Chip tone={sure === it.key ? 'due' : 'neutral'} label={sure === it.key ? it.noSure ?? bi('पक्का?', 'Sure?') : it.noLabel ?? bi('नामंज़ूर', 'Turn down')} onPress={() => decide(it, false)} />
              </View>
            ))
          ) : (
            <Text style={type.small}>{bi('कुछ बाकी नहीं', 'Nothing waiting')}</Text>
          )}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  flex: { flex: 1, minWidth: 200, gap: 2 },
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
});
