// Everything waiting for the signed-in approver, as one list of items with approve / turn-down actions.
// Used by the Approvals page and by the bar shown on a page opened from it ("Open").
import { useRouter } from 'expo-router';
import { groupIN, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { AP_KINDS, ApKind, useApprovals, useCanApprove } from '../store/approvals';
import { releaseOps, useBagActions, useBags } from '../store/bags';
import { useBillActions } from '../store/billing';
import { CASH_PURPOSES } from '../store/cash';
import { productById } from '../store/catalog';
import { qtyText } from '../store/materials';
import { orderChanges, orderPieces, orderTotal, useOrderActions } from '../store/orders';
import { useSeePrices } from '../store/money';
import { usePaymentDecisions } from '../store/paycheck';
import { useJobs } from '../store/jobs';
import { roundLabel, useTrials } from '../store/trials';

const dt = (iso?: string) => (iso ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');

export interface Item {
  key: string;
  kind: ApKind;
  title: string;
  sub: string;
  /** an edited order: what changed against the approved version */
  changes?: string[];
  open?: () => void;
  proof?: string;
  yesLabel?: string;
  noLabel?: string;
  /** the second tap on turn-down says what happens */
  noSure?: string;
  yes: () => Promise<void>;
  no: () => Promise<void>;
}

export function useApprovalItems(enabled = true) {
  const bi = useBi();
  const router = useRouter();
  const ok = useCanApprove();
  const mine = AP_KINDS.filter(ok);
  const allowed = enabled && mine.length > 0;
  const ap = useApprovals(allowed);
  const orders = useOrderActions();
  const bagActions = useBagActions();
  const { decideBill } = useBillActions();
  const trials = useTrials(allowed && ok('apTrials'));
  const jobs = useJobs(false);
  const { bags } = useBags();
  const money = useSeePrices();
  const pay = usePaymentDecisions();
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
            open: () => router.push({ pathname: '/stock', params: { product: m.productId, ap: `m${m.id}` } }),
            noSure: bi('पक्का? स्टॉक घटेगा', 'Sure? Stock goes down'),
            yes: () => ap.decideProduction(m, true),
            no: () => ap.decideProduction(m, false),
          };
        }),
        ...p.newOrders.map((o): Item => ({
          key: `n${o.id}`,
          kind: 'apOrders',
          title: o.approvedSnap ? bi(`ऑर्डर में बदलाव · ${o.no} · ${o.customer}`, `Order changed · ${o.no} · ${o.customer}`) : bi(`नया ऑर्डर · ${o.no} · ${o.customer}`, `New order · ${o.no} · ${o.customer}`),
          sub: `${groupIN(orderPieces(o))} pcs · ${rupee(orderTotal(o))} · ${o.byName} · ${dt(o.at)}`,
          open: () => router.push({ pathname: '/orders', params: { tab: 'open', ap: `n${o.id}` } }),
          changes: o.approvedSnap ? orderChanges(o, (id) => productById(id).nameEn) : undefined,
          noLabel: o.approvedSnap ? bi('बदलाव नामंज़ूर', 'Turn down changes') : undefined,
          noSure: o.approvedSnap ? bi('पक्का? पुराना ऑर्डर वापस', 'Sure? The approved order comes back') : bi('पक्का? ऑर्डर रद्द होगा', 'Sure? The order is cancelled'),
          yes: () => orders.decideOrder(o, true),
          no: async () => {
            await orders.decideOrder(o, false, releaseOps(bagActions.actor(), { kind: 'order', id: o.id }, bags ?? [], 'new order turned down'));
          },
        })),
        ...p.cancels.map((o): Item => ({
          key: `x${o.id}`,
          kind: 'apOrders',
          title: bi(`ऑर्डर रद्द करने की माँग · ${o.no} · ${o.customer}`, `Cancel request · ${o.no} · ${o.customer}`),
          sub: `${o.cancelRequest?.by} · ${dt(o.cancelRequest?.at)}${o.cancelRequest?.reason ? ` · ${o.cancelRequest.reason}` : ''}`,
          open: () => router.push({ pathname: '/orders', params: { tab: 'open', ap: `x${o.id}` } }),
          yesLabel: bi('रद्द मंज़ूर', 'Approve cancel'),
          noLabel: bi('ऑर्डर चालू रखें', 'Keep order'),
          yes: async () => {
            await orders.cancel(o, releaseOps(bagActions.actor(), { kind: 'order', id: o.id }, bags ?? [], 'order cancelled'));
          },
          no: () => orders.keepOrder(o),
        })),
        ...p.sales.map((inv): Item => ({
          key: `s${inv.id}`,
          kind: 'apSales',
          title: bi(`बिक्री · ${inv.no} · ${inv.customer} · ${rupee(inv.total)}`, `Sale · ${inv.no} · ${inv.customer} · ${rupee(inv.total)}`),
          sub: `${inv.lines.map((l) => `${l.name} × ${groupIN(l.qty)}`).join(', ')} · ${inv.byName ?? ''} · ${dt(inv.at)}`,
          open: () => router.push({ pathname: '/invoice', params: { id: inv.id, ap: `s${inv.id}` } }),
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
            open: () => router.push({ pathname: '/cash', params: { ap: `c${u.id}` } }),
            proof: u.proofId,
            yes: () => ap.decideCash(u, true),
            no: () => ap.decideCash(u, false),
          };
        }),
        ...p.payments.map((x): Item => ({
          key: `y${x.id}`,
          kind: 'apAmount',
          title: x.reversalRequest
            ? bi(`भुगतान वापसी की माँग · ${x.customer} · ${rupee(x.amount)}`, `Reverse payment? · ${x.customer} · ${rupee(x.amount)}`)
            : bi(`भुगतान जाँच · ${x.customer} · ${rupee(x.amount)}`, `Payment check · ${x.customer} · ${rupee(x.amount)} ${x.mode.toUpperCase()}`),
          sub: [x.reversalRequest ? `${x.reversalRequest.by}: ${x.reversalRequest.reason}` : (x.issues ?? []).join(' · '), x.ref && `UTR ${x.ref}`, x.byName, dt(x.at)].filter(Boolean).join(' · '),
          open: () => router.push({ pathname: '/statement', params: { ap: `y${x.id}` } }),
          proof: x.proofId,
          yesLabel: bi('सही है, रखें', 'Correct, keep'),
          noLabel: bi('वापस करें (रिवर्स)', 'Reverse'),
          noSure: bi('पक्का? ग्राहक का बकाया फिर बढ़ेगा', 'Sure? The customer owes it again'),
          yes: () => pay.decide(x, true),
          no: () => pay.decide(x, false),
        })),
        ...p.purchases.map((x): Item => ({
          key: `p${x.id}`,
          kind: 'apStock',
          title: bi(`माल ख़रीद · ${x.materialName} · ${rupee(x.total)}`, `Purchase · ${x.materialName.split(' · ').pop()} · ${rupee(x.total)}`),
          sub: `${qtyText(x.qty)} ${x.unit} × ${rupee(x.rate)} · ${x.supplier} · ${x.byName ?? ''} · ${dt(x.at)}`,
          open: () => router.push({ pathname: '/materials', params: { view: 'purchases', ap: `p${x.id}` } }),
          yes: () => ap.decidePurchase(x, true),
          no: () => ap.decidePurchase(x, false),
        })),
        ...p.supplierPays.map((x): Item => ({
          key: `q${x.id}`,
          kind: 'apStock',
          title: bi(`सप्लायर भुगतान · ${x.supplier} · ${rupee(x.amount)}`, `Supplier payment · ${x.supplier} · ${rupee(x.amount)}`),
          sub: [x.mode, x.ref && `UTR ${x.ref}`, x.byName, dt(x.at)].filter(Boolean).join(' · '),
          open: () => router.push({ pathname: '/materials', params: { view: 'dues', ap: `q${x.id}` } }),
          proof: x.proofId,
          yes: () => ap.decideSupplierPay(x, true),
          no: () => ap.decideSupplierPay(x, false),
        })),
        ...p.trials.map((t): Item => ({
          key: `t${t.id}`,
          kind: 'apTrials',
          title: bi(`ट्रायल बुकिंग · ${t.mouldName} · ${roundLabel(t.round)}`, `Trial booking · ${t.mouldName} · ${roundLabel(t.round)}`),
          sub: `${t.party} · ${t.machineName} · ${dt(t.plannedStart)} · ${t.plannedHours} h${money ? ` × ₹${t.ratePerHour}` : ''}`,
          open: () => router.push({ pathname: '/trials', params: { ap: `t${t.id}` } }),
          yes: () => trials.decideTrial(t, true),
          no: () => trials.decideTrial(t, false),
        })),
        ...p.trialInvoices.map((inv): Item => ({
          key: `i${inv.id}`,
          kind: 'apTrials',
          title: bi(`ट्रायल बिल · ${inv.no} · ${inv.party} · ${rupee(inv.total)}`, `Trial invoice · ${inv.no} · ${inv.party} · ${rupee(inv.total)}`),
          sub: `${inv.trialIds.length} trial(s) · ${dt(inv.at)}`,
          open: () => router.push({ pathname: '/trials', params: { ap: `i${inv.id}` } }),
          yes: () => trials.decideInvoice(inv, true),
          no: () => trials.decideInvoice(inv, false),
        })),
        ...(p.jobOrders ?? []).map((j): Item => ({
          key: `j${j.id}`,
          kind: 'apTrials',
          title: bi(`जॉब ऑर्डर · ${j.no} · ${j.party} · ${j.item}`, `Job order · ${j.no} · ${j.party} · ${j.item}`),
          sub: [`${j.planned} pcs`, money ? `${j.basis === 'pieces' ? `₹${j.rate}/pc` : `₹${j.rate}/h`}` : '', j.byName, dt(j.at)].filter(Boolean).join(' · '),
          open: () => router.push('/jobs'),
          yes: () => jobs.decide(j, true),
          no: () => jobs.decide(j, false),
        })),
      ];
  return { items, mine, allowed, loaded: !!p };
}
