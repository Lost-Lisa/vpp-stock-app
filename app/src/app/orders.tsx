// Orders: check an order before accepting it (stock, ETD, raw material, cost and profit), keep the
// order book, and turn open orders into daily production targets.
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { ProductPicker } from '../components/ProductPicker';
import { FieldLabel, TextField } from '../components/Fields';
import { Icon } from '../components/Icon';
import { ColourArt } from '../components/ProductArt';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, FadeIn, Hairline, Label, SkeletonCard } from '../components/ui';
import { enMonth, groupIN, hiDateShort, parseAmount, rupee } from '../lib/format';
import { BagChoice, BagPicker } from '../components/BagPicker';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { Bag, bagId, baggedBy, isContainer, lockedBy, releaseOps, useBagActions, useBags, useLockRepair } from '../store/bags';
import { colourById, groupOf, productById, productGroupById, visibleGroups, productTitle } from '../store/catalog';
import { useMaterialRates, useMaterials, qtyText, UNIT_TEXT } from '../store/materials';
import { useSeePrices } from '../store/money';
import { OrderDiff } from '../components/OrderDiff';
import { materialLabel, materialNeed, Order, OrderLine, orderTotal, useCancelledOrders, pieceCost, useCapacity, useOpenOrders, useOpenSales, useOrderActions, useWorkWeek } from '../store/orders';
import { addWorkDays, Commitment, dayStr, health, Health, LinePlan, parseDay, plan, Plan } from '../store/planner';
import { useRecipes } from '../store/recipes';
import { capMap, commitmentsOf, todayTarget } from '../store/targets';
import { computeTotal, stockOf, todayFlow } from '../store/selectors';
import { useNow, useStore } from '../store/store';
import { Customer } from '../store/types';
import { colors, radius, type } from '../theme/tokens';
import { CustomerPicker } from '../components/CustomerPicker';

type Tab = 'check' | 'open' | 'targets' | 'cancelled';
const DAY_NAMES = [
  { hi: 'रवि', en: 'Sun' },
  { hi: 'सोम', en: 'Mon' },
  { hi: 'मंगल', en: 'Tue' },
  { hi: 'बुध', en: 'Wed' },
  { hi: 'गुरु', en: 'Thu' },
  { hi: 'शुक्र', en: 'Fri' },
  { hi: 'शनि', en: 'Sat' },
];

const dayLabel = (s: string | undefined, bi: (h: string, e: string) => string) => {
  if (!s) return '—';
  const d = parseDay(s);
  return bi(hiDateShort(d), `${d.getDate()} ${enMonth(d)}`);
};

/** Everything planning needs, loaded once for the whole screen. */
function usePlanning() {
  const { can } = useAuth();
  const seeSales = can('sales') || can('seeMoney') || can('payments');
  const money = useSeePrices();
  const orders = useOpenOrders(seeSales);
  const sales = useOpenSales(seeSales);
  const capacity = useCapacity();
  const { offDays, save: saveOffDays } = useWorkWeek();
  const recipes = useRecipes();
  const { materials, stock: matStock } = useMaterials();
  const rates = useMaterialRates(money);
  const { bags } = useBags();
  useLockRepair(bags);
  const locked = useMemo(() => lockedBy(bags ?? []), [bags]);
  return { bags: bags ?? [], locked, orders, sales, capacity, offDays, saveOffDays, recipes: recipes ?? [], materials, matStock: matStock ?? {}, rates, money, seeSales, ready: !!orders && !!sales && !!capacity && !!bags };
}
type Planning = ReturnType<typeof usePlanning>;


export default function OrdersScreen() {
  const bi = useBi();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'open' ? 'open' : params.tab === 'targets' ? 'targets' : 'check');
  const [editing, setEditing] = useState<Order | undefined>(undefined);
  const P = usePlanning();
  const { can } = useAuth();
  if (!can('orders'))
    return (
      <Screen header={<ScreenHeader back eyebrow="ऑर्डर · Orders" title={bi('ऑर्डर', 'Orders')} />}>
        <Card style={styles.gap}>
          <EmptyNote hi="आपको ऑर्डर देखने की अनुमति नहीं" en="You don't have access to orders" />
        </Card>
      </Screen>
    );
  return (
    <Screen header={<ScreenHeader back eyebrow="ऑर्डर · Orders" title={bi('ऑर्डर और उत्पादन लक्ष्य', 'Orders & production targets')} subtitle={bi('ऑर्डर जाँचें, बुक करें, रोज़ का लक्ष्य देखें', 'Check an order, book it, see the daily target')} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        <Chip label={bi('ऑर्डर बुक करें', 'Book order')} tone={tab === 'check' ? 'ok' : 'neutral'} selected={tab === 'check'} onPress={() => setTab('check')} />
        <Chip label={bi(`खुले ऑर्डर${P.orders ? ` (${P.orders.length})` : ''}`, `Open orders${P.orders ? ` (${P.orders.length})` : ''}`)} tone={tab === 'open' ? 'ok' : 'neutral'} selected={tab === 'open'} onPress={() => setTab('open')} />
        <Chip label={bi('उत्पादन लक्ष्य', 'Production targets')} tone={tab === 'targets' ? 'ok' : 'neutral'} selected={tab === 'targets'} onPress={() => setTab('targets')} />
        <Chip label={bi('रद्द ऑर्डर', 'Cancelled')} tone={tab === 'cancelled' ? 'ok' : 'neutral'} selected={tab === 'cancelled'} onPress={() => setTab('cancelled')} />
      </ScrollView>
      {!P.seeSales ? (
        <Card style={styles.gap}>
          <EmptyNote hi="ऑर्डर देखने की अनुमति नहीं" en="You are not allowed to see orders" />
        </Card>
      ) : !P.ready ? (
        <SkeletonCard lines={5} style={styles.gap} />
      ) : tab === 'check' ? (
        <CheckTab key={editing ? editing.id || `copy-${editing.at}` : 'new'} P={P} editing={editing} onSaved={() => { setEditing(undefined); setTab('open'); }} onCancelEdit={() => setEditing(undefined)} />
      ) : tab === 'open' ? (
        <OpenTab P={P} onEdit={(o) => { setEditing(o); setTab('check'); }} />
      ) : tab === 'cancelled' ? (
        <CancelledTab onCopy={(o) => { setEditing({ ...o, id: '', no: '', approvedSnap: null }); setTab('check'); }} />
      ) : (
        <TargetsTab key={P.offDays.join()} P={P} />
      )}
    </Screen>
  );
}

// ───────────────────────────── Cancelled ─────────────────────────────

/** Cancelled orders: who asked, who approved, why, which bags went back. "Book again" copies it into a new order. */
function CancelledTab({ onCopy }: { onCopy: (o: Order) => void }) {
  const bi = useBi();
  const { can } = useAuth();
  const list = useCancelledOrders(true);
  const money = useSeePrices();
  if (!list) return <SkeletonCard lines={4} style={styles.gap} />;
  if (!list.length)
    return (
      <Card style={styles.gap}>
        <EmptyNote hi="कोई रद्द ऑर्डर नहीं" en="No cancelled orders" />
      </Card>
    );
  return (
    <>
      {list.map((o) => {
        const c = o.cancelInfo;
        return (
          <Card key={o.id} style={styles.gap}>
            <Text style={type.bodySemi}>{`${o.no} · ${o.customer}`}</Text>
            <Text style={type.small}>{o.lines.map((l) => `${productById(l.productId).nameEn} × ${groupIN(l.qty)}`).join(', ')}{money ? ` · ${rupee(orderTotal(o))}` : ''}</Text>
            <Text style={type.small}>
              {c
                ? bi(`रद्द ${new Date(c.at).toLocaleDateString('en-IN')} · माँगा ${c.askedBy} · मंज़ूर ${c.approvedBy}`, `Cancelled ${new Date(c.at).toLocaleDateString('en-IN')} · asked by ${c.askedBy} · approved by ${c.approvedBy}`)
                : bi(`रद्द · ${o.statusBy ?? ''}`, `Cancelled · ${o.statusBy ?? ''}`)}
            </Text>
            {c?.reason ? <Text style={type.small}>{bi(`कारण: ${c.reason}`, `Reason: ${c.reason}`)}</Text> : null}
            {c?.bags?.length ? <Text style={type.small}>{bi(`बैग वापस: ${c.bags.join(', ')}`, `Bags back to stock: ${c.bags.join(', ')}`)}</Text> : null}
            {can('sales') ? <View style={styles.gapS}><Chip label={bi('फिर से बुक करें', 'Book again')} onPress={() => onCopy(o)} /></View> : null}
          </Card>
        );
      })}
    </>
  );
}

// ───────────────────────────── Order check ─────────────────────────────

interface DraftLine {
  key: string;
  groupId: string;
  productId: string;
  qty: string;
  rate: string;
}

function CheckTab({ P, editing, onSaved, onCancelEdit }: { P: Planning; editing?: Order; onSaved: () => void; onCancelEdit: () => void }) {
  const bi = useBi();
  const { data, findCustomers } = useStore();
  const { can } = useAuth();
  const now = useNow();
  const actions = useOrderActions();
  const submit = useSubmit();
  const groups = visibleGroups();
  const rateOf = (pid: string) => data.prices.prices[pid] ?? productById(pid).defaultRate ?? 0;
  const newLine = (n: number): DraftLine => {
    const g = groups[0];
    const p = g?.products[0];
    return { key: `l${n}-${Date.now()}`, groupId: g?.group.id ?? '', productId: p?.id ?? '', qty: '', rate: p ? String(rateOf(p.id) || '') : '' };
  };
  const [customer, setCustomer] = useState(editing?.customer ?? '');
  const [phone, setPhone] = useState(editing?.phone ?? '');
  const [due, setDue] = useState(editing?.dueDate ?? '');
  const [prio, setPrio] = useState<'urgent' | 'normal' | 'low'>(editing?.priority ?? 'normal');
  const [fee, setFee] = useState(editing ? String(editing.deliveryFee || '') : '');
  const [note, setNote] = useState(editing?.note ?? '');
  const [lines, setLines] = useState<DraftLine[]>(() =>
    editing ? editing.lines.map((l, n) => ({ key: `e${n}`, groupId: groupOf(l.productId).id, productId: l.productId, qty: String(l.qty), rate: String(l.rate) })) : [],
  );
  const [suggest, setSuggest] = useState<Customer[]>([]);
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [draftPid, setDraftPid] = useState<string>(groups[0]?.products[0]?.id ?? '');
  const [draftQty, setDraftQty] = useState('');
  const addToCart = () => {
    const q = Math.round(parseAmount(draftQty));
    if (q <= 0 || !draftPid) return;
    const same = lines.find((l) => l.productId === draftPid);
    if (same) setLine(same.key, { qty: String(Math.round(parseAmount(same.qty)) + q) });
    else setLines((ls) => [...ls, { ...newLine(ls.length), groupId: groupOf(draftPid).id, productId: draftPid, qty: String(q), rate: String(rateOf(draftPid) || '') }]);
    setDraftQty('');
  };
  const [err, setErr] = useState('');
  const [placed, setPlaced] = useState(false);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => findCustomers(customer).then((c) => alive && setSuggest(c.slice(0, 5))).catch(() => {}), 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [customer, findCustomers]);

  const setLine = (key: string, patch: Partial<DraftLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const valid: OrderLine[] = lines.filter((l) => l.productId && parseAmount(l.qty) > 0).map((l) => ({ productId: l.productId, qty: Math.round(parseAmount(l.qty)), rate: parseAmount(l.rate) }));
  const dueOk = !due || /^\d{4}-\d{2}-\d{2}$/.test(due);
  const validKey = JSON.stringify(valid);

  const result = useMemo(() => {
    if (!valid.length) return null;
    const others = commitmentsOf(P.orders ?? [], P.sales ?? [], editing?.id, P.locked);
    const at = (editing?.id && editing.at) || new Date().toISOString();
    const draft: Commitment[] = valid.map((l, n) => ({ key: `d:${n}`, kind: 'draft', label: customer || 'New order', productId: l.productId, qty: l.qty, due: dueOk && due ? due : undefined, at }));
    const p = plan({ stock: data.totals.stock, commitments: [...others, ...draft], capacity: capMap(P.capacity), offDays: P.offDays, today: now });
    const mine = p.lines.filter((l) => l.kind === 'draft');
    // raw material: what the other open orders still need comes first
    const othersNeed = materialNeed(p.lines.filter((l) => l.kind !== 'draft').map((l) => ({ productId: l.productId, qty: l.toProduce })), P.recipes).need;
    const mineNeed = materialNeed(mine.map((l) => ({ productId: l.productId, qty: l.toProduce })), P.recipes);
    const material = Object.entries(mineNeed.need).map(([key, need]) => {
      const left = Math.max(0, (P.matStock[key] ?? 0) - (othersNeed[key] ?? 0));
      return { key, need, left, short: Math.max(0, need - left) };
    });
    // money
    let revenue = valid.reduce((s, l) => s + computeTotal(l.productId, l.qty, l.rate), 0);
    const goods = revenue;
    revenue += parseAmount(fee);
    let cost = 0;
    const noCost: string[] = [];
    let partial = false;
    for (const l of valid) {
      const c = pieceCost(l.productId, P.recipes, P.rates);
      if (!c) noCost.push(l.productId);
      else {
        cost += c.cost * l.qty;
        partial ||= c.partial;
      }
    }
    return { p, mine, h: health(mine), material, noRecipe: mineNeed.noRecipe, revenue, goods, cost: Math.round(cost), noCost, partial };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validKey, due, fee, data.totals.stock, P.orders, P.sales, P.capacity, P.offDays, P.recipes, P.matStock, P.rates]);

  const place = async () => {
    if (!customer.trim()) return setErr(bi('ग्राहक का नाम लिखें', 'Enter the customer name'));
    if (!valid.length) return setErr(bi('कम से कम एक लाइन में मात्रा लिखें', 'Enter a quantity on at least one line'));
    if (!dueOk) return setErr(bi('तारीख YYYY-MM-DD में लिखें', 'Write the date as YYYY-MM-DD'));
    setErr('');
    const ok = await submit.run(() => actions.place({ customer, phone, dueDate: due || undefined, priority: prio, lines: valid, deliveryFee: parseAmount(fee), note }, editing?.id));
    if (ok) {
      setPlaced(true);
      onSaved();
    }
  };

  const shareQuote = () => {
    if (!result) return;
    const head = `${customer || 'Quotation'}${due ? ` · required by ${dayLabel(due, (_h, e) => e)}` : ''}`;
    const body = valid.map((l) => `${productById(l.productId).nameEn}: ${groupIN(l.qty)} pcs × ₹${l.rate} = ${rupee(computeTotal(l.productId, l.qty, l.rate))}`).join('\n');
    const etd = result.h.status === 'ready' ? 'Ready to dispatch now' : result.h.etd ? `Estimated dispatch: ${dayLabel(result.h.etd, (_h, e) => e)}` : '';
    Share.share({ message: `${head}\n${body}${parseAmount(fee) ? `\nDelivery: ${rupee(parseAmount(fee))}` : ''}\nTotal: ${rupee(result.revenue)}\n${etd}` }).catch(() => {});
  };

  const dueChips = [3, 7, 15, 30].map((n) => ({ n, day: dayStr(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n)) }));

  return (
    <>
      {editing ? (
        <Card style={[styles.gap, styles.editNote]}>
          <Text style={type.bodySemi}>{editing.id ? bi(`ऑर्डर ${editing.no} बदल रहे हैं`, `Editing order ${editing.no}`) : bi('रद्द ऑर्डर से नया ऑर्डर', 'New order copied from a cancelled one')}</Text>
          <Chip tone="neutral" label={bi('रद्द', 'Stop editing')} onPress={onCancelEdit} />
        </Card>
      ) : null}
      <View style={[styles.wrap, styles.gap]}>
        <Chip label={bi(`1 कार्ट (${valid.length})`, `1 Cart (${valid.length})`)} selected={step === 'cart'} tone={step === 'cart' ? 'ok' : 'neutral'} onPress={() => setStep('cart')} />
        <Chip label={bi('2 ग्राहक और बुकिंग', '2 Customer & book')} selected={step === 'checkout'} tone={step === 'checkout' ? 'ok' : 'neutral'} onPress={() => valid.length && setStep('checkout')} />
      </View>
      {step === 'cart' ? (
        <>
          <Card style={styles.gap}>
            <Text style={type.h2}>{bi('माल चुनें', 'Add to cart')}</Text>
            <ProductPicker value={draftPid} onChange={setDraftPid} stock={(id) => stockOf(data, id)} />
            <View style={styles.two}>
              <View style={styles.flex}>
                <TextField label="मात्रा · Qty (pcs)" value={draftQty} onChangeText={setDraftQty} numeric />
              </View>
              <View style={[styles.flex, styles.addCol]}>
                <Button hi="कार्ट में डालें" en="Add to cart" onPress={addToCart} disabled={Math.round(parseAmount(draftQty)) <= 0} />
              </View>
            </View>
          </Card>
          <Card style={styles.gap}>
            <Text style={type.h2}>{bi(`कार्ट · ${valid.length} माल`, `Cart · ${valid.length} item(s)`)}</Text>
            {!lines.length ? <Text style={type.small}>{bi('कार्ट ख़ाली है', 'The cart is empty')}</Text> : null}
            {lines.map((l, i) => {
              const p = productById(l.productId);
              const g = groupOf(l.productId);
              return (
                <View key={l.key} style={[styles.line, i > 0 && styles.lineTop]}>
                  <View style={styles.lineHead}>
                    <ColourArt category={g.category} colour={p.colour} size={36} />
                    <Text style={[type.bodySemi, styles.flex]} numberOfLines={1}>{bi(productTitle(p, true), productTitle(p))}</Text>
                    <Text style={type.small}>{bi(`स्टॉक ${groupIN(stockOf(data, l.productId))}`, `Stock ${groupIN(stockOf(data, l.productId))}`)}</Text>
                    <Pressable onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} accessibilityRole="button" accessibilityLabel="Remove line" hitSlop={8}>
                      <Icon name="x" size={18} color={colors.destructive} />
                    </Pressable>
                  </View>
                  <View style={styles.two}>
                    <View style={styles.flex}>
                      <TextField label="मात्रा · Qty (pcs)" value={l.qty} onChangeText={(t) => setLine(l.key, { qty: t })} numeric />
                    </View>
                    <View style={styles.flex}>
                      <TextField label={p.rateUnit === 'per1000' ? 'रेट ₹ / 1000' : 'रेट ₹ / पीस · per pc'} value={l.rate} onChangeText={(t) => setLine(l.key, { rate: t })} numeric />
                    </View>
                  </View>
                </View>
              );
            })}
            {valid.length ? <Button hi="आगे: ग्राहक →" en="Next: customer →" onPress={() => setStep('checkout')} style={styles.gapS} /> : null}
          </Card>
          {result ? <Analysis result={result} due={due && dueOk ? due : undefined} P={P} /> : null}
        </>
      ) : (
        <>
      <Card style={styles.gap}>
        <Text style={type.h2}>{bi('ग्राहक और तारीख', 'Customer & date')}</Text>
        <View style={styles.form}>
          <CustomerPicker value={customer} onPick={(c) => { setCustomer(c.name.slice(0, 80)); if (c.phone) setPhone(c.phone); }} />
          {suggest.length && !suggest.some((c) => c.name === customer) ? (
            <View style={styles.wrap}>
              {suggest.map((c) => (
                <Chip key={c.id} tone="neutral" label={c.name} onPress={() => { setCustomer(c.name); if (c.phone) setPhone(c.phone); }} />
              ))}
            </View>
          ) : null}
          <TextField label="मोबाइल (ज़रूरी नहीं) · Phone (optional)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={15} />
          <View style={styles.field}>
            <FieldLabel>{bi('कब तक चाहिए · Required by', 'Required by')}</FieldLabel>
            <View style={styles.wrap}>
              <Chip tone={!due ? 'ok' : 'neutral'} label={bi('कोई तारीख नहीं', 'No date')} onPress={() => setDue('')} />
              {dueChips.map((c) => (
                <Chip key={c.n} tone={due === c.day ? 'ok' : 'neutral'} label={`+${c.n} ${bi('दिन', 'days')} · ${dayLabel(c.day, bi)}`} onPress={() => setDue(c.day)} />
              ))}
            </View>
            <FieldLabel>{bi('ज़रूरत · Priority', 'Priority')}</FieldLabel>
            <View style={styles.wrap}>
              {(['urgent', 'normal', 'low'] as const).map((p) => (
                <Chip key={p} tone={prio === p ? (p === 'urgent' ? 'due' : 'ok') : 'neutral'} selected={prio === p} label={p === 'urgent' ? bi('ज़रूरी', 'Urgent') : p === 'low' ? bi('बाद में', 'Low') : bi('सामान्य', 'Normal')} onPress={() => setPrio(p)} />
              ))}
            </View>
            <TextField label="या तारीख · or date (YYYY-MM-DD)" value={due} onChangeText={setDue} maxLength={10} error={dueOk ? undefined : 'YYYY-MM-DD'} />
          </View>
        </View>
      </Card>

      <Card style={styles.gap}>
        <View style={[styles.two, styles.gapS]}>
          <View style={styles.flex}>
            <TextField label="भाड़ा ₹ · Delivery fee" value={fee} onChangeText={setFee} numeric />
          </View>
          <View style={styles.flex}>
            <TextField label="टिप्पणी · Note" value={note} onChangeText={setNote} maxLength={200} />
          </View>
        </View>
      </Card>

      {result ? <Analysis result={result} due={due && dueOk ? due : undefined} P={P} /> : null}

      <ErrorNote message={err || submit.error} />
      <View style={styles.actions}>
        {result ? <Button variant="secondary" hi="कोटेशन भेजें" en="Share quote" onPress={shareQuote} style={styles.flex} /> : null}
        {can('sales') ? <Button hi={editing?.id ? 'बदलाव सेव करें' : 'ऑर्डर बुक करें'} en={editing?.id ? 'Save order' : 'Place order'} onPress={place} disabled={submit.busy || placed} style={styles.flex} /> : null}
      </View>
      <Text style={[type.small, styles.foot]}>
        {bi(
          'बुक किया ऑर्डर पैसे या स्टॉक नहीं बदलता; यह उत्पादन लक्ष्य में जुड़ता है। "बिक्री में बदलें" करने पर ग्राहक के खाते में जाएगा।',
          'A booked order changes no money or stock; it is added to the production targets. "Confirm as sale" puts it on the customer\'s account.',
        )}
      </Text>
        </>
      )}
    </>
  );
}

type Result = NonNullable<ReturnType<typeof useResultType>>;
// helper only for the type of the analysis result
function useResultType() {
  return null as null | {
    p: Plan;
    mine: LinePlan[];
    h: ReturnType<typeof health>;
    material: { key: string; need: number; left: number; short: number }[];
    noRecipe: string[];
    revenue: number;
    goods: number;
    cost: number;
    noCost: string[];
    partial: boolean;
  };
}

const LOOK: Record<Health, { bg: string; fg: string; icon: 'check-circle' | 'clock' | 'warning' | 'question' }> = {
  packed: { bg: colors.success, fg: colors.white, icon: 'check-circle' },
  ready: { bg: colors.success, fg: colors.white, icon: 'check-circle' },
  ontime: { bg: colors.primary, fg: colors.white, icon: 'clock' },
  late: { bg: colors.destructive, fg: colors.white, icon: 'warning' },
  unknown: { bg: colors.warning, fg: colors.white, icon: 'question' },
};

function Analysis({ result, due, P }: { result: Result; due?: string; P: Planning }) {
  const bi = useBi();
  const now = useNow();
  const { h, mine, p } = result;
  const groupIds = [...new Set(mine.map((l) => groupOf(l.productId).id))];
  const toMake = mine.reduce((s, l) => s + l.toProduce, 0);
  const fromStock = mine.reduce((s, l) => s + l.fromStock, 0);
  const total = toMake + fromStock;
  const short = result.material.filter((m) => m.short > 0);
  const look = LOOK[h.status];
  const title =
    h.status === 'ready'
      ? bi('पूरा माल स्टॉक में है', 'Everything is in stock')
      : h.status === 'unknown'
        ? bi('रोज़ का उत्पादन पता नहीं', 'Daily output not known')
        : bi(`ETD ${dayLabel(h.etd, bi)}`, `ETD ${dayLabel(h.etd, bi)}`);
  const sub =
    h.status === 'ready'
      ? bi('अभी भेज सकते हैं', 'Can be dispatched now')
      : h.status === 'unknown'
        ? bi('"समूह बदलें" में रोज़ का उत्पादन लिखें, या कुछ दिन उत्पादन दर्ज करें', 'Set planned output in Edit group, or record a few days of production')
        : h.status === 'late'
          ? bi(`${dayLabel(due, bi)} तक नहीं हो पाएगा · ${h.lateDays} दिन देर`, `Misses ${dayLabel(due, (_h, e) => e)} by ${h.lateDays} day(s)`)
          : due
            ? bi(`${dayLabel(due, bi)} से पहले तैयार`, `Ready before ${dayLabel(due, (_h, e) => e)}`)
            : bi('पहले के ऑर्डर के बाद', 'After the orders already in the queue');
  return (
    <FadeIn>
      <View style={[styles.verdict, { backgroundColor: look.bg }]}>
        <Icon name={look.icon} size={26} color={look.fg} />
        <View style={styles.flex}>
          <Text style={[type.h2, { color: look.fg }]}>{title}</Text>
          <Text style={[type.small, { color: look.fg, opacity: 0.9 }]}>{sub}</Text>
          {short.length ? <Text style={[type.chip, { color: look.fg, marginTop: 4 }]}>{bi('⚠ कच्चा माल कम है (नीचे देखें)', '⚠ Raw material is short (see below)')}</Text> : null}
        </View>
      </View>

      <Card style={styles.gap}>
        <Label>{bi('स्टॉक से / बनाना है', 'From stock / to make')}</Label>
        <View style={styles.meterRow}>
          <View style={styles.meter}>
            <View style={[styles.meterFill, { width: `${total ? Math.round((fromStock / total) * 100) : 0}%` }]} />
          </View>
          <Text style={type.num}>{`${total ? Math.round((fromStock / total) * 100) : 0}%`}</Text>
        </View>
        {mine.map((l) => {
          const pr = productById(l.productId);
          return (
            <View key={l.key} style={styles.row}>
              <View style={[styles.dot, { backgroundColor: colourById(pr.colour)?.hex ?? colors.faint }]} />
              <Text style={[type.body, styles.flex]} numberOfLines={1}>{bi(pr.nameHi, pr.nameEn)}</Text>
              <Text style={[type.num, styles.colNum]}>{groupIN(l.qty)}</Text>
              <Text style={[type.num, styles.colNum, { color: colors.success }]}>{groupIN(l.fromStock)}</Text>
              <Text style={[type.num, styles.colNum, { color: l.toProduce ? colors.warning : colors.faint }]}>{groupIN(l.toProduce)}</Text>
            </View>
          );
        })}
        <View style={styles.row}>
          <View style={styles.dotSpace} />
          <Text style={[type.small, styles.flex]} />
          <Text style={[type.small, styles.colNum]}>{bi('ऑर्डर', 'order')}</Text>
          <Text style={[type.small, styles.colNum]}>{bi('स्टॉक से', 'stock')}</Text>
          <Text style={[type.small, styles.colNum]}>{bi('बनाना', 'make')}</Text>
        </View>
        <Text style={type.small}>{bi('स्टॉक पहले के ऑर्डर और बुक बिक्री को देने के बाद गिना गया है', 'Stock counted after earlier orders and booked sales are served')}</Text>
      </Card>

      {toMake > 0 ? (
        <Card style={styles.gap}>
          <Label>{bi('उत्पादन योजना', 'Production plan')}</Label>
          {groupIds.map((gid) => {
            const g = productGroupById(gid);
            const load = p.groups[gid];
            const cap = P.capacity?.[gid];
            const mineG = mine.filter((l) => groupOf(l.productId).id === gid).reduce((s, l) => s + l.toProduce, 0);
            if (!g || !mineG) return null;
            const ahead = Math.max(0, (load?.toProduce ?? 0) - mineG);
            const need = due ? load?.neededPerDay ?? 0 : 0;
            const extra = cap && cap.perDay > 0 && need > cap.perDay ? Math.round(((need - cap.perDay) / cap.perDay) * 100) : 0;
            return (
              <View key={gid} style={styles.planBlock}>
                <Text style={type.bodyBold}>{bi(g.nameHi, g.nameEn)}</Text>
                <Stat label={bi('इस ऑर्डर के लिए बनाना', 'To make for this order')} value={`${groupIN(mineG)} pcs`} />
                <Stat label={bi('पहले के ऑर्डर का बाकी', 'Queued before it')} value={`${groupIN(ahead)} pcs`} />
                <Stat
                  label={bi('रोज़ का उत्पादन', 'Output per working day')}
                  value={cap && cap.perDay > 0 ? `${groupIN(cap.perDay)} pcs · ${cap.source === 'planned' ? bi('तय', 'planned') : bi(`पिछले ${cap.days} दिन का औसत`, `avg of ${cap.days} days`)}` : bi('पता नहीं', 'unknown')}
                />
                {need > 0 ? <Stat label={bi(`${dayLabel(due, bi)} के लिए रोज़ चाहिए`, `Needed per day for ${dayLabel(due, (_h, e) => e)}`)} value={`${groupIN(need)} pcs`} tone={extra ? colors.destructive : colors.success} /> : null}
                {extra ? <Text style={[type.small, { color: colors.destructive }]}>{bi(`समय पर देने के लिए उत्पादन ${extra}% बढ़ाना होगा (ओवरटाइम / दूसरी शिफ़्ट)`, `Output must rise ${extra}% to make the date (overtime / extra shift)`)}</Text> : null}
              </View>
            );
          })}
          <Text style={type.small}>{bi(`छुट्टी: ${P.offDays.map((d) => DAY_NAMES[d].hi).join(', ') || 'कोई नहीं'} · काम अगले कार्य-दिवस से`, `Off: ${P.offDays.map((d) => DAY_NAMES[d].en).join(', ') || 'none'} · work starts the next working day`)}</Text>
        </Card>
      ) : null}

      {toMake > 0 ? (
        <Card style={styles.gap}>
          <Label>{bi('कच्चा माल (बनाने के लिए)', 'Raw material (for the pieces to make)')}</Label>
          {result.material.length === 0 && !result.noRecipe.length ? <Text style={type.small}>—</Text> : null}
          {result.material.map((m) => {
            const unit = P.materials.find((x) => x.id === m.key.split('__')[0])?.unit ?? 'kg';
            const u = UNIT_TEXT[unit];
            return (
              <View key={m.key} style={styles.row}>
                <Icon name={m.short ? 'warning' : 'check-circle'} size={16} color={m.short ? colors.destructive : colors.success} />
                <Text style={[type.body, styles.flex]} numberOfLines={1}>{materialLabel(m.key, P.materials, bi)}</Text>
                <Text style={type.small}>{bi(`चाहिए ${qtyText(m.need)} ${u.hi} · है ${qtyText(m.left)}`, `need ${qtyText(m.need)} ${u.en} · have ${qtyText(m.left)}`)}</Text>
                {m.short ? <Text style={[type.chip, { color: colors.destructive }]}>{bi(`खरीदें ${qtyText(m.short)}`, `buy ${qtyText(m.short)}`)}</Text> : null}
              </View>
            );
          })}
          {result.noRecipe.length ? (
            <Text style={[type.small, { color: colors.warning }]}>
              {bi('इनका अनुपात नहीं बना: ', 'No raw-material recipe for: ')}
              {result.noRecipe.map((id) => productById(id).nameEn).join(', ')}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {P.money ? (
        <Card style={styles.gap}>
          <Label>{bi('लागत और मुनाफ़ा', 'Cost & profit')}</Label>
          <Stat label={bi('माल का कुल', 'Goods value')} value={rupee(result.goods)} />
          {result.revenue !== result.goods ? <Stat label={bi('भाड़ा मिलाकर', 'With delivery fee')} value={rupee(result.revenue)} /> : null}
          <Stat label={bi('अनुमानित लागत', 'Estimated cost')} value={result.noCost.length === mine.length ? '—' : rupee(result.cost)} />
          {result.noCost.length === mine.length ? null : (
            <>
              <Hairline />
              <View style={styles.profitRow}>
                <Text style={type.bodyBold}>{bi('मुनाफ़ा', 'Profit')}</Text>
                <Text style={[type.midNum, { color: result.goods - result.cost >= 0 ? colors.success : colors.destructive }]}>{rupee(result.goods - result.cost)}</Text>
              </View>
              <Text style={type.small}>
                {bi(
                  `मार्जिन ${result.goods ? Math.round(((result.goods - result.cost) / result.goods) * 100) : 0}% · प्रति पीस लागत ${rupee(Math.round((result.cost / Math.max(1, mine.reduce((n, l) => n + l.qty, 0))) * 100) / 100)}`,
                  `Margin ${result.goods ? Math.round(((result.goods - result.cost) / result.goods) * 100) : 0}% · cost per piece ${rupee(Math.round((result.cost / Math.max(1, mine.reduce((n, l) => n + l.qty, 0))) * 100) / 100)}`,
                )}
              </Text>
            </>
          )}
          {result.noCost.length ? <Text style={[type.small, { color: colors.warning }]}>{bi('लागत नहीं गिनी (अनुपात नहीं): ', 'Cost not counted (no recipe): ')}{result.noCost.map((id) => productById(id).nameEn).join(', ')}</Text> : null}
          {result.partial ? <Text style={[type.small, { color: colors.warning }]}>{bi('कुछ माल का खरीद रेट नहीं मिला; लागत कम दिख सकती है', 'Some materials have no purchase rate yet; cost may show low')}</Text> : null}
          <Text style={type.small}>{bi('लागत = अनुपात से माल (खरीद रेट) + मज़दूरी + अन्य ख़र्च', 'Cost = recipe materials at purchase rates + labour + other cost')}</Text>
        </Card>
      ) : null}
      <Text style={[type.small, styles.foot]}>{bi(`आज ${dayLabel(dayStr(now), bi)} की स्थिति`, `As of ${dayLabel(dayStr(now), (_h, e) => e)}`)}</Text>
    </FadeIn>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[type.small, styles.flex]}>{label}</Text>
      <Text style={[type.num, tone ? { color: tone } : null]}>{value}</Text>
    </View>
  );
}

// ───────────────────────────── Open orders ─────────────────────────────

const STATUS: Record<Health, { hi: string; en: string; tone: 'ok' | 'pending' | 'due' | 'neutral' }> = {
  packed: { hi: 'बैग में पैक · ग्राहक के लिए रखा', en: 'Packed & reserved', tone: 'ok' },
  ready: { hi: 'स्टॉक में है · पैक नहीं', en: 'In stock · not packed yet', tone: 'pending' },
  ontime: { hi: 'उत्पादन में · समय पर', en: 'In production · on time', tone: 'neutral' },
  late: { hi: 'देर होगी', en: 'At risk · late', tone: 'due' },
  unknown: { hi: 'उत्पादन पता नहीं', en: 'Output unknown', tone: 'pending' },
};

function OpenTab({ P, onEdit }: { P: Planning; onEdit: (o: Order) => void }) {
  const bi = useBi();
  const router = useRouter();
  const { data } = useStore();
  const { can } = useAuth();
  const now = useNow();
  const actions = useOrderActions();
  const bagActions = useBagActions();
  const submit = useSubmit();
  const [sure, setSure] = useState<string>('');
  const [whyCancel, setWhyCancel] = useState('');
  const [packing, setPacking] = useState<string>('');
  const p = useMemo(
    () => plan({ stock: data.totals.stock, commitments: commitmentsOf(P.orders ?? [], P.sales ?? [], undefined, P.locked), capacity: capMap(P.capacity), offDays: P.offDays, today: now }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.totals.stock, P.orders, P.sales, P.capacity, P.offDays, P.locked],
  );
  const rank = (o: Order) => (o.priority === 'urgent' ? 0 : o.priority === 'low' ? 2 : 1);
  const orders = (P.orders ?? []).slice().sort((a, b) => rank(a) - rank(b) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || a.at.localeCompare(b.at));
  const booked = p.lines.filter((l) => l.kind === 'sale');
  return (
    <>
      {orders.length === 0 ? (
        <Card style={styles.gap}>
          <EmptyNote hi="कोई खुला ऑर्डर नहीं" en="No open orders" />
        </Card>
      ) : null}
      {orders.map((o, i) => {
        const lines = p.lines.filter((l) => l.key.startsWith(`o:${o.id}:`));
        const h = health(lines);
        const st = STATUS[h.status];
        const qty = lines.reduce((s, l) => s + l.qty, 0);
        const ready = lines.reduce((s, l) => s + l.fromStock, 0);
        const packed = lines.reduce((s, l) => s + l.packed, 0);
        const pct = qty ? Math.round((ready / qty) * 100) : 100;
        const myBags = P.bags.filter((b) => b.status === 'filled' && b.lockedFor?.kind === 'order' && b.lockedFor.id === o.id);
        const box = myBags.find(isContainer);
        return (
          <FadeIn key={o.id} delay={40 * i}>
            <Card style={styles.gap}>
              <View style={styles.orderHead}>
                <View style={styles.flex}>
                  <Text style={type.eyebrow}>{`${o.no} · ${dayLabel(dayStr(new Date(o.at)), bi)}`}</Text>
                  <Text style={[type.h2, o.priority === 'urgent' && { color: colors.destructive }]} numberOfLines={1}>{`${o.priority === 'urgent' ? '🔴 ' : o.priority === 'low' ? '▽ ' : ''}${o.customer}`}</Text>
                  <Text style={type.small}>{bi(`चाहिए: ${dayLabel(o.dueDate, bi)} · ETD ${h.status === 'ready' ? 'अभी' : dayLabel(h.etd, bi)}`, `Required: ${dayLabel(o.dueDate, (_h, e) => e)} · ETD ${h.status === 'ready' ? 'now' : dayLabel(h.etd, (_h, e) => e)}`)}</Text>
                </View>
                <Chip tone={st.tone} label={bi(st.hi, st.en)} />
              </View>
              <View style={styles.meterRow}>
                <View style={styles.meter}>
                  <View style={[styles.meterFill, { width: `${pct}%` }]} />
                </View>
                <Text style={type.num}>{`${pct}%`}</Text>
              </View>
              <Text style={type.small}>
                {bi(`बैग में पैक (रखा): ${groupIN(packed)} · स्टॉक में और: ${groupIN(ready - packed)} · कुल ${groupIN(qty)}`, `Packed & reserved: ${groupIN(packed)} · more in stock: ${groupIN(ready - packed)} · of ${groupIN(qty)} pcs`)}
              </Text>
              {myBags.length ? (
                <View style={styles.bagRow}>
                  <Icon name="tote" size={16} color={colors.primary} />
                  <Text style={[type.small, styles.flex]}>
                    {box ? bi(`कंटेनर ${bagId(box.no)} · `, `Container ${bagId(box.no)} · `) : ''}
                    {bi('बैग ', 'Bags ')}
                    {myBags.filter((b) => !isContainer(b)).map((b) => `${bagId(b.no)} (${b.qty})`).join('  ')}
                  </Text>
                </View>
              ) : null}
              <Text style={[type.small, { color: colors.mutedForeground }]}>{bi('बिक्री (बिल) बनने तक माल नहीं गया', 'Nothing has gone out: it is not a sale until the bill is made')}</Text>
              {o.lines.map((l, n) => {
                const pl = lines.find((x) => x.key === `o:${o.id}:${n}`);
                const pr = productById(l.productId);
                return (
                  <View key={n} style={styles.row}>
                    <View style={[styles.dot, { backgroundColor: colourById(pr.colour)?.hex ?? colors.faint }]} />
                    <Text style={[type.body, styles.flex]} numberOfLines={1}>{bi(pr.nameHi, pr.nameEn)}</Text>
                    <Text style={type.num}>{groupIN(l.qty)}</Text>
                    {o.bookedLines?.includes(n) ? <Chip tone="neutral" label={bi('बिक्री बनी', 'booked')} /> : pl?.toProduce ? <Text style={[type.chip, { color: colors.warning }]}>{bi(`बनाना ${groupIN(pl.toProduce)}`, `make ${groupIN(pl.toProduce)}`)}</Text> : <Icon name="check-circle" size={16} color={colors.success} />}
                  </View>
                );
              })}
              {P.money ? <Text style={[type.bodySemi, styles.gapS]}>{bi(`कुल ${rupee(orderTotal(o))}`, `Total ${rupee(orderTotal(o))}`)}</Text> : null}
              {o.note ? <Text style={type.small}>{o.note}</Text> : null}
              {packing === o.id ? <PackPanel order={o} P={P} onDone={() => setPacking('')} /> : null}
              <View style={styles.actions}>
                {can('sales') || can('production') ? (
                  <Button variant="secondary" hi="बैग पैक करें" en="Pack bags" onPress={() => setPacking(packing === o.id ? '' : o.id)} style={styles.flex} />
                ) : null}
                <Button variant="secondary" hi="ऑर्डर PDF" en="Order PDF" onPress={() => router.push({ pathname: '/invoice', params: { order: o.id } })} style={styles.flex} />
              </View>
              {o.approval === 'pending' ? (
                <>
                  <Text style={[type.bodySemi, { color: colors.warning, marginTop: 8 }]}>
                    {o.approvedSnap ? bi('⏳ बदलाव मंज़ूरी के लिए · मंज़ूरी तक पुराना ऑर्डर ही सही', '⏳ Changes under approval · the approved order stays until then') : bi('⏳ मंज़ूरी बाकी · बिल / डिलीवरी मंज़ूरी के बाद', '⏳ Under approval · bill and delivery after approval')}
                  </Text>
                  {o.approvedSnap ? <OrderDiff o={o} /> : null}
                </>
              ) : null}
              {o.cancelRequest ? (
                <Text style={[type.bodySemi, { color: colors.warning, marginTop: 8 }]}>
                  {bi(`⏳ ${o.cancelRequest.by} ने रद्द करने को कहा · मंज़ूरी बाकी`, `⏳ ${o.cancelRequest.by} asked to cancel · waiting for approval`)}
                </Text>
              ) : null}
              {can('sales') && sure === `x:${o.id}` ? (
                <TextField label={bi('रद्द करने का कारण', 'Why cancel? (needed)')} value={whyCancel} onChangeText={setWhyCancel} maxLength={200} />
              ) : null}
              {can('sales') ? (
                <View style={styles.actions}>
                  <Button variant="secondary" hi="बदलें" en="Edit" onPress={() => onEdit(o)} style={styles.flex} />
                  <Button hi="बिल बनाएँ" en="Make bill" disabled={o.approval === 'pending'} onPress={() => router.push({ pathname: '/sales', params: { order: o.id } })} style={styles.flex} />
                  {o.cancelRequest && !(can('approve') || can('apOrders')) ? null : (
                    <Button
                      variant={sure === `x:${o.id}` ? 'danger' : 'secondary'}
                      hi={sure === `x:${o.id}` ? ((can('approve') || can('apOrders')) ? 'पक्का रद्द? बैग वापस' : 'मंज़ूरी माँगें?') : (can('approve') || can('apOrders')) ? 'रद्द' : 'रद्द करवाएँ'}
                      en={sure === `x:${o.id}` ? ((can('approve') || can('apOrders')) ? 'Sure? Bags go back' : 'Ask approver?') : (can('approve') || can('apOrders')) ? 'Cancel' : 'Request cancel'}
                      disabled={submit.busy}
                      onPress={() =>
                        sure === `x:${o.id}`
                          ? submit
                              .run(async () => {
                                if (whyCancel.trim().length < 3) throw new Error('कारण लिखें · Write why it is cancelled');
                                if (!(can('approve') || can('apOrders'))) return actions.requestCancel(o, whyCancel);
                                await actions.cancel(o, releaseOps(bagActions.actor(), { kind: 'order', id: o.id }, P.bags, `order cancelled: ${whyCancel.trim()}`), whyCancel);
                              })
                              .then((ok) => {
                                if (ok) {
                                  setSure('');
                                  setWhyCancel('');
                                }
                              })
                          : setSure(`x:${o.id}`)
                      }
                    />
                  )}
                </View>
              ) : null}
            </Card>
          </FadeIn>
        );
      })}
      <ErrorNote message={submit.error} />

      {booked.length ? (
        <Card style={styles.gap}>
          <Label>{bi('बुक बिक्री, डिलीवरी बाकी', 'Booked sales waiting for delivery')}</Label>
          {booked.map((l) => {
            const pr = productById(l.productId);
            return (
              <View key={l.key} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: colourById(pr.colour)?.hex ?? colors.faint }]} />
                <View style={styles.flex}>
                  <Text style={type.body} numberOfLines={1}>{l.label}</Text>
                  <Text style={type.small} numberOfLines={1}>{bi(pr.nameHi, pr.nameEn)}</Text>
                </View>
                <Text style={type.num}>{groupIN(l.qty)}</Text>
                {l.toProduce ? <Text style={[type.chip, { color: colors.warning }]}>{bi(`बनाना ${groupIN(l.toProduce)}`, `make ${groupIN(l.toProduce)}`)}</Text> : <Icon name="check-circle" size={16} color={colors.success} />}
              </View>
            );
          })}
          <Text style={type.small}>{bi('डिलीवरी बिक्री पेज से करें', 'Record deliveries on the Sales page')}</Text>
        </Card>
      ) : null}
    </>
  );
}

/** Reserve bags for an order: per line, bags locked for this customer (optionally in one container). */
function PackPanel({ order, P, onDone }: { order: Order; P: Planning; onDone: () => void }) {
  const bi = useBi();
  const { data } = useStore();
  const bagActions = useBagActions();
  const submit = useSubmit();
  const owner = { kind: 'order' as const, id: order.id, customer: order.customer };
  const [choices, setChoices] = useState<Record<number, BagChoice>>({});
  const [container, setContainer] = useState(true);
  const bagged = baggedBy(P.bags);
  // only earlier lines' bags are excluded, so two lines never keep re-suggesting each other
  const used = (n: number) => Object.entries(choices).filter(([k]) => Number(k) < n).flatMap(([, c]) => c.picks.map((p) => p.bag.id));
  const picks = Object.values(choices).flatMap((c) => c.picks).filter((p) => !(p.bag.lockedFor?.kind === 'order' && p.bag.lockedFor.id === order.id) || p.topUp);
  return (
    <View style={styles.packBox}>
      <Text style={type.bodyBold}>{bi(`${order.customer} के लिए बैग रखें`, `Reserve bags for ${order.customer}`)}</Text>
      <Text style={type.small}>{bi('रखे बैग किसी और को नहीं जाएँगे; ऑर्डर रद्द होने पर वापस स्टॉक में।', 'Reserved bags go to nobody else; if the order is cancelled they return to stock.')}</Text>
      {order.lines.map((l, n) => {
        if (order.bookedLines?.includes(n)) return null;
        const pr = productById(l.productId);
        const loose = Math.max(0, (data.totals.stock[l.productId] ?? 0) - (bagged[l.productId] ?? 0));
        return (
          <View key={n} style={styles.packLine}>
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: colourById(pr.colour)?.hex ?? colors.faint }]} />
              <Text style={[type.bodySemi, styles.flex]}>{bi(pr.nameHi, pr.nameEn)}</Text>
              <Text style={type.num}>{groupIN(l.qty)}</Text>
            </View>
            <BagPicker
              bags={P.bags}
              productId={l.productId}
              qty={l.qty}
              owner={owner}
              loose={loose}
              allowLoose={false}
              exclude={used(n)}
              mode="reserve"
              value={choices[n] ?? { picks: [], loose: 0 }}
              onChange={(c) => setChoices((x) => ({ ...x, [n]: c }))}
            />
          </View>
        );
      })}
      <Chip tone={container ? 'ok' : 'neutral'} selected={container} label={bi('सब बैग एक कंटेनर में (अपना टैग)', 'Put the bags in one container (own tag)')} onPress={() => setContainer(!container)} />
      <ErrorNote message={submit.error} />
      <View style={styles.actions}>
        <Button variant="secondary" hi="बंद" en="Close" onPress={onDone} style={styles.flex} />
        <Button
          hi="बैग रखें"
          en="Reserve bags"
          disabled={submit.busy || !picks.length}
          onPress={() =>
            submit.run(async () => {
              await bagActions.reserve(owner, picks, P.bags, container);
              onDone();
            })
          }
          style={styles.flex}
        />
      </View>
    </View>
  );
}

// ───────────────────────────── Production targets ─────────────────────────────

function TargetsTab({ P }: { P: Planning }) {
  const bi = useBi();
  const router = useRouter();
  const { data } = useStore();
  const { isAdmin } = useAuth();
  const now = useNow();
  const submit = useSubmit();
  const [off, setOff] = useState<number[]>(P.offDays);
  const commitments = useMemo(() => commitmentsOf(P.orders ?? [], P.sales ?? [], undefined, P.locked), [P.orders, P.sales, P.locked]);
  const p = useMemo(
    () => plan({ stock: data.totals.stock, commitments, capacity: capMap(P.capacity), offDays: P.offDays, today: now }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.totals.stock, commitments, P.capacity, P.offDays],
  );
  const groups = visibleGroups();
  const changed = off.slice().sort().join() !== P.offDays.slice().sort().join();
  return (
    <>
      {groups.map(({ group, products }, gi) => {
        const load = p.groups[group.id];
        const cap = P.capacity?.[group.id];
        const madeToday = products.reduce((s, x) => s + todayFlow(data, x.id, now).produced, 0);
        const toMake = load?.toProduce ?? 0;
        const target = todayTarget(load, cap);
        const pct = target ? Math.min(100, Math.round((madeToday / target) * 100)) : 0;
        const over = cap && cap.perDay > 0 && (load?.neededPerDay ?? 0) > cap.perDay;
        const clear = load && load.capacity > 0 && toMake ? dayStr(addWorkDays(now, load.daysToClear, P.offDays)) : undefined;
        return (
          <FadeIn key={group.id} delay={50 * gi}>
            <Card style={styles.gap}>
              <View style={styles.orderHead}>
                <ColourArt category={group.category} colour={products[0]?.colour} size={48} />
                <View style={styles.flex}>
                  <Text style={type.h2}>{bi(group.nameHi, group.nameEn)}</Text>
                  <Text style={type.small}>
                    {cap && cap.perDay > 0
                      ? bi(`रोज़ ${groupIN(cap.perDay)} pcs (${cap.source === 'planned' ? 'तय' : `${cap.days} दिन का औसत`})`, `${groupIN(cap.perDay)} pcs/day (${cap.source === 'planned' ? 'planned' : `avg of ${cap.days} days`})`)
                      : bi('रोज़ का उत्पादन पता नहीं: "समूह बदलें" में लिखें', 'Output per day unknown: set it in Edit group')}
                  </Text>
                </View>
              </View>
              {toMake ? (
                <>
                  <View style={styles.targetRow}>
                    <View style={styles.flex}>
                      <Text style={type.small}>{bi('आज का लक्ष्य', "Today's target")}</Text>
                      <Text style={type.bigNum}>{groupIN(target)}</Text>
                    </View>
                    <View style={styles.flex}>
                      <Text style={type.small}>{bi('आज बना', 'Made today')}</Text>
                      <Text style={[type.bigNum, { color: madeToday >= target ? colors.success : colors.foreground }]}>{groupIN(madeToday)}</Text>
                    </View>
                  </View>
                  <View style={styles.meterRow}>
                    <View style={styles.meter}>
                      <View style={[styles.meterFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={type.num}>{`${pct}%`}</Text>
                  </View>
                  <Stat label={bi('ऑर्डर के लिए कुल बनाना', 'Total still to make for orders')} value={`${groupIN(toMake)} pcs`} />
                  {load?.neededPerDay ? <Stat label={bi('सभी तारीखें निभाने को रोज़', 'Per day to meet every date')} value={`${groupIN(load.neededPerDay)} pcs`} tone={over ? colors.destructive : colors.success} /> : null}
                  {clear ? <Stat label={bi('सब ऑर्डर का माल तैयार', 'All orders made by')} value={dayLabel(clear, bi)} /> : null}
                  {over ? <Text style={[type.small, { color: colors.destructive }]}>{bi('रोज़ का उत्पादन कम है: ओवरटाइम / दूसरी शिफ़्ट या ग्राहक से नई तारीख', 'Output is below what the dates need: overtime / extra shift, or agree new dates')}</Text> : null}
                </>
              ) : (
                <Text style={[type.bodySemi, { color: colors.success, marginTop: 8 }]}>{bi('सभी ऑर्डर स्टॉक से पूरे हो सकते हैं', 'All orders can be served from stock')}</Text>
              )}
              <Hairline />
              {products.map((x) => {
                const need = commitments.filter((c) => c.productId === x.id).reduce((s, c) => s + c.qty, 0);
                const make = p.lines.filter((l) => l.productId === x.id).reduce((s, l) => s + l.toProduce, 0);
                if (!need) return null;
                return (
                  <View key={x.id} style={styles.row}>
                    <View style={[styles.dot, { backgroundColor: colourById(x.colour)?.hex ?? colors.faint }]} />
                    <Text style={[type.body, styles.flex]} numberOfLines={1}>{colourById(x.colour) ? bi(colourById(x.colour)!.hi, colourById(x.colour)!.en) : bi(x.nameHi, x.nameEn)}</Text>
                    <Text style={[type.small, styles.colWide]}>{bi(`ऑर्डर ${groupIN(need)} · स्टॉक ${groupIN(stockOf(data, x.id))}`, `orders ${groupIN(need)} · stock ${groupIN(stockOf(data, x.id))}`)}</Text>
                    <Text style={[type.num, styles.colNum, { color: make ? colors.warning : colors.success }]}>{make ? groupIN(make) : '✓'}</Text>
                  </View>
                );
              })}
              {products.every((x) => !commitments.some((c) => c.productId === x.id)) ? <Text style={type.small}>{bi('कोई खुला ऑर्डर नहीं', 'No open orders')}</Text> : null}
              {isAdmin ? <Chip tone="neutral" label={bi('रोज़ का उत्पादन तय करें', 'Set planned output')} onPress={() => router.push('/products')} /> : null}
            </Card>
          </FadeIn>
        );
      })}

      <Card style={styles.gap}>
        <Label>{bi('कार्य-दिवस', 'Working days')}</Label>
        <View style={styles.wrap}>
          {DAY_NAMES.map((d, n) => {
            const isOff = off.includes(n);
            return (
              <Chip
                key={n}
                tone={isOff ? 'neutral' : 'ok'}
                label={bi(d.hi, d.en)}
                selected={!isOff}
                onPress={isAdmin ? () => setOff((o) => (isOff ? o.filter((x) => x !== n) : [...o, n])) : undefined}
              />
            );
          })}
        </View>
        <Text style={type.small}>{bi('हरे दिन उत्पादन होता है; ETD और लक्ष्य इन्हीं से गिने जाते हैं', 'Green days have production; ETD and targets count only these')}</Text>
        {isAdmin && changed ? <Button hi="सेव करें" en="Save working days" onPress={() => submit.run(() => P.saveOffDays(off))} disabled={submit.busy || off.length >= 7} style={styles.gapS} /> : null}
        <ErrorNote message={submit.error} />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  addCol: { justifyContent: 'flex-end' },
  bagRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, padding: 8, borderRadius: radius.md, backgroundColor: colors.sage },
  packBox: { gap: 10, marginTop: 12, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  packLine: { gap: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border },
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  gapS: { marginTop: 10 },
  tabs: { gap: 8, paddingBottom: 4 },
  form: { gap: 12, marginTop: 10 },
  field: { gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  editNote: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.sage },
  line: { gap: 10, paddingVertical: 12 },
  lineTop: { borderTopWidth: 1, borderTopColor: colors.border },
  lineHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sw: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.card },
  swDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  two: { flexDirection: 'row', gap: 10 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' },
  foot: { marginTop: 12 },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: radius.lg, padding: 18, marginTop: 14 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 },
  meter: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.muted, overflow: 'hidden' },
  meterFill: { height: 10, borderRadius: 5, backgroundColor: colors.success },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
  dotSpace: { width: 14 },
  colNum: { width: 64, textAlign: 'right' },
  colWide: { width: 150, textAlign: 'right' },
  planBlock: { gap: 4, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 3 },
  profitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  orderHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  targetRow: { flexDirection: 'row', gap: 12, marginTop: 12 },
});
