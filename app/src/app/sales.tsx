import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { ChoiceRow, SelectField, TextField } from '../components/Fields';
import { ProductPicker } from '../components/ProductPicker';
import { ProofPicker } from '../components/ProofPicker';
import { useAreas } from '../store/storage';
import { WaBadge } from '../components/Glyphs';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Button, Card, Chip, Chit, EmptyNote, ErrorNote, Hairline, Label, Pair, SectionHeader, SkeletonCard } from '../components/ui';
import { groupIN, hiDateShort, parseAmount, rupee, timeLabel } from '../lib/format';
import { useSubmit } from '../lib/useSubmit';
import { BagChoice, BagPicker } from '../components/BagPicker';
import { backend } from '../lib/backend';
import { openProof } from '../lib/proof';
import { SERVER_TIME } from '../lib/backend/types';
import { useBi } from '../lib/lang';
import { baggedBy, useBags, bagTagNo } from '../store/bags';
import { billMath, gstinValid, SaleType, STATES, stateName, stateOfGstin, useBillActions, useBilling } from '../store/billing';
import { Order } from '../store/orders';
import { PAY_MODES, PRODUCTS, VEHICLES, productById, productTitle, vehicleLabel } from '../store/catalog';
import {
  computeTotal,
  customers,
  LedgerEntry,
  ledgerEntries,
  saleBalance,
  saleReceived,
  saleTotal,
  salesToday,
  stockOf,
} from '../store/selectors';
import { useAuth } from '../store/auth';
import { deliveredOf, useNow, useStore } from '../store/store';
import { Customer, PayMode, ProductId, Sale, SaleStatus, Vehicle } from '../store/types';
import { VIVID } from '../theme/design';
import { colors, radius, type } from '../theme/tokens';

/** One group per customer; open work first, then delivered, finished last. */
function clubbed(list: Sale[]): Sale[][] {
  const m = new Map<string, Sale[]>();
  for (const s of list) m.set(s.customerId, [...(m.get(s.customerId) ?? []), s]);
  const rank = (g: Sale[]) => (g.every((s) => s.finished) ? 2 : g.every((s) => deliveredOf(s) >= s.qty) ? 1 : 0);
  return [...m.values()].sort((a, b) => rank(a) - rank(b) || b[0].at.localeCompare(a[0].at));
}

const STATUS: Record<SaleStatus, { label: string; tone: 'ok' | 'pending' }> = {
  delivered: { label: 'पूरा डिलीवर · Delivered', tone: 'ok' },
  partial: { label: 'आंशिक · Part delivered', tone: 'pending' },
  pending: { label: 'डिलीवरी बाकी · Pending', tone: 'pending' },
  transit: { label: 'रास्ते में · In transit', tone: 'pending' },
};

function orderLine(sale: Sale): string {
  const p = productById(sale.productId);
  const base = `${p.nameHi} · ${groupIN(sale.qty)} ${p.unit} × ₹${groupIN(sale.rate)}`;
  return p.rateUnit === 'per1000' ? `${base} प्रति हज़ार` : base;
}

/** All of one customer's bills today in one card: items, delivery, money, and Finish when paid. */
function CustomerCard({ sales }: { sales: Sale[] }) {
  const { data, refresh } = useStore();
  const { member, info, can } = useAuth();
  const sheets = useSheets();
  const router = useRouter();
  const submit = useSubmit();
  const canWrite = can('sales');
  const first = sales[0];
  const [due, setDue] = useState<number | undefined>(data.customers.find((c) => c.id === first.customerId)?.due);
  useEffect(() => {
    if (due !== undefined) return;
    backend.getDoc('customers', first.customerId).then((c) => setDue(((c as { due?: number } | null)?.due) ?? 0)).catch(() => setDue(0));
  }, [due, first.customerId]);
  const total = sales.reduce((x, s) => x + saleTotal(s), 0);
  const atSale = sales.reduce((x, s) => x + saleReceived(data, s), 0);
  // newest bills carry the customer's outstanding first; older dues sit on older bills
  const owing = Math.max(0, Math.min(total - atSale, due ?? total));
  const paid = total - owing;
  const qty = sales.reduce((x, s) => x + s.qty, 0);
  const delivered = sales.reduce((x, s) => x + deliveredOf(s), 0);
  const allOut = delivered >= qty;
  const finished = sales.every((s) => s.finished);
  const invoices = [...new Set(sales.map((s) => s.invoiceId).filter(Boolean))] as string[];
  const status = finished ? { label: 'पूरा · Finished', tone: 'ok' as const } : STATUS[allOut ? 'delivered' : delivered > 0 ? 'partial' : 'pending'];
  const finish = () =>
    submit.run(async () => {
      await backend.commit(sales.map((s) => ({ kind: 'update' as const, col: 'sales', id: s.id, data: { finished: true, finishedAt: new Date().toISOString(), finishedBy: info?.uid ?? member?.name ?? '', updatedAt: SERVER_TIME } })));
      await refresh?.();
    });
  return (
    <Card flush style={[styles.cardGap, finished && styles.faded]}>
      <View style={styles.orderHead}>
        <View style={styles.flex}>
          <Text style={type.bodySemi}>{first.customer}</Text>
          {sales.map((s) => (
            <Text key={s.id} style={type.small}>{`${orderLine(s)}${deliveredOf(s) < s.qty ? ` · बाकी ${groupIN(s.qty - deliveredOf(s))}` : ' ✓'}`}</Text>
          ))}
          {invoices.length ? <Text style={type.small}>{sales.filter((s) => s.invoiceNo).map((s) => s.invoiceNo).filter((v, i, a) => a.indexOf(v) === i).join(', ')}</Text> : null}
        </View>
        <Chip tone={status.tone} label={status.label} />
      </View>
      <View style={styles.progressWrap}>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${Math.min(100, Math.round((delivered / Math.max(1, qty)) * 100))}%` }]} />
        </View>
        <Text style={type.small}>{`भेजा · Delivered ${groupIN(delivered)} / ${groupIN(qty)}`}</Text>
      </View>
      <View style={styles.threeCol}>
        <Stat label="कुल" value={rupee(total)} />
        <Stat label="मिला" value={due === undefined ? '…' : rupee(paid)} />
        <Stat label="बकाया" value={due === undefined ? '…' : rupee(owing)} color={owing > 0 ? colors.destructive : undefined} />
      </View>
      <ErrorNote message={submit.error} />
      <View style={[styles.orderFoot, styles.wrapRow]}>
        {can('deliver') && !allOut
          ? sales
              .filter((s) => deliveredOf(s) < s.qty && s.approval !== 'pending' && s.approval !== 'rejected')
              .slice(0, 3)
              .map((s) => <Button key={s.id} variant="secondary" hi={`भेजें ${productById(s.productId).nameHi}`} en={`Deliver ${productById(s.productId).nameEn}`} onPress={() => sheets.open({ kind: 'delivery', saleId: s.id })} style={styles.footBtn} />)
          : null}
        {invoices.map((id) => (
          <Button key={id} variant="secondary" hi="बिल PDF" en="Bill PDF" onPress={() => router.push({ pathname: '/invoice', params: { id } })} style={styles.footBtn} />
        ))}
        {canWrite && !finished && owing > 0 && due !== undefined ? (
          <Button variant="secondary" hi={`पैसा लें ${rupee(owing)}`} en={`Take payment ${rupee(owing)}`} onPress={() => sheets.open({ kind: 'payment', customer: first.customer, amount: owing })} style={styles.footBtn} />
        ) : null}
        {canWrite && !finished && allOut && owing <= 0 && due !== undefined ? <Button hi="पूरा करें" en="Finish" onPress={finish} disabled={submit.busy} style={styles.footBtn} /> : null}
      </View>
    </Card>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.flex}>
      <Text style={type.small}>{label}</Text>
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[type.midNum, styles.statValue, styles.statSmall, color ? { color } : null]}>
        {value}
      </Text>
    </View>
  );
}

/** Customer name with live suggestions (top 10 matches, searched on the server). */
function CustomerPicker({ value, onPick, error }: { value: string; onPick: (c: { name: string; phone?: string; address?: string }) => void; error?: string }) {
  const { findCustomers } = useStore();
  const [hits, setHits] = useState<Customer[]>([]);
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) return;
    const t = setTimeout(() => {
      findCustomers(value).then(setHits).catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [value, focus, findCustomers]);
  const exact = hits.some((h) => h.name.toLowerCase() === value.trim().toLowerCase());
  return (
    <View>
      <View onFocus={() => setFocus(true)}>
        <TextField label="ग्राहक का नाम · Customer name" value={value} onChangeText={(t) => onPick({ name: t })} error={error} placeholder="नाम या नंबर · name or number" />
      </View>
      {focus && hits.length && !exact ? (
        <View style={styles.suggest}>
          {hits.map((h) => (
            <Pressable
              key={h.id}
              onPress={() => {
                onPick({ name: h.name, phone: h.phone, address: h.address });
                setFocus(false);
              }}
              style={({ pressed }) => [styles.suggestRow, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={type.bodySemi} numberOfLines={1}>{h.name}</Text>
              <Text style={type.small} numberOfLines={1}>{[h.phone, h.address].filter(Boolean).join(' · ') || ' '}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function AddSaleForm() {
  const { data, addSale } = useStore();
  const { can } = useAuth();
  const canPrice = can('setPrices');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [productId, setProductId] = useState<ProductId>(PRODUCTS[0]?.id ?? '');
  const [qty, setQty] = useState('');
  const [rateEdit, setRateEdit] = useState<string | null>(null);
  const [received, setReceived] = useState('');
  const [deliverNow, setDeliverNow] = useState<string | null>(null);
  const [trips, setTrips] = useState('1');
  const [fee, setFee] = useState<string | null>(null);
  const [vehicle, setVehicle] = useState<Vehicle>('tempo');
  const [driverId, setDriverId] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = useSubmit();

  const product = productById(productId);
  const listRate = data.prices.prices[productId] ?? product.defaultRate;
  const qtyN = Math.round(parseAmount(qty));
  // Rate comes from the price list set by admin/manager; only "set prices" people may override it here.
  const rateN = rateEdit !== null && canPrice ? parseAmount(rateEdit) : listRate;
  const tripsN = Math.max(1, Math.round(parseAmount(trips)) || 1);
  const feeN = fee !== null ? parseAmount(fee) : (data.prices.deliveryFee ?? 0) * tripsN;
  const goods = computeTotal(productId, qtyN, rateN);
  const total = goods + feeN;
  const receivedN = parseAmount(received);
  const deliverN = deliverNow !== null ? Math.round(parseAmount(deliverNow)) : Math.min(qtyN, Math.max(0, stockOf(data, productId)));
  const balance = Math.max(0, total - receivedN);
  const clear = (k: string) => setErrors((e) => ({ ...e, [k]: '' }));
  const drivers = data.drivers.filter((d) => d.active !== false);

  const pickProduct = (id: ProductId) => {
    setProductId(id);
    setRateEdit(null);
    clear('qty');
  };

  const save = async () => {
    const next: Record<string, string> = {};
    if (!customer.trim()) next.customer = 'ग्राहक का नाम लिखें · Enter the customer name';
    if (qtyN <= 0) next.qty = 'मात्रा लिखें · Enter quantity';
    if (rateN <= 0) next.rate = canPrice ? 'रेट लिखें · Enter rate' : 'इस उत्पाद का रेट तय नहीं · No price set for this product (ask admin)';
    if (deliverN > qtyN) next.deliver = 'ऑर्डर से ज़्यादा · More than ordered';
    else if (deliverN > stockOf(data, productId)) next.deliver = `स्टॉक में सिर्फ़ ${groupIN(stockOf(data, productId))} · Only ${groupIN(stockOf(data, productId))} in stock`;
    if (receivedN > total) next.received = 'कुल से ज़्यादा · More than total';
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;
    const saved = await submit.run(() =>
      addSale({ customer, phone, address, productId, qty: qtyN, rate: rateN, deliveryFee: feeN, received: receivedN, deliverNow: deliverN, vehicle, trips: tripsN, driverId: driverId || undefined }),
    );
    if (!saved) return;
    setCustomer('');
    setPhone('');
    setAddress('');
    setQty('');
    setRateEdit(null);
    setReceived('');
    setDeliverNow(null);
    setTrips('1');
    setFee(null);
    setErrors({});
  };

  return (
    <Card style={styles.formCard}>
      <View style={styles.sectionRow}>
        <Pair hi="नई बिक्री" en="Add Sale" />
      </View>
      <View style={styles.form}>
        <CustomerPicker
          value={customer}
          error={errors.customer}
          onPick={(c) => {
            setCustomer(c.name);
            if (c.phone !== undefined) setPhone(c.phone ?? '');
            if (c.address !== undefined) setAddress(c.address ?? '');
            clear('customer');
          }}
        />
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <TextField label="मोबाइल · Phone" value={phone} onChangeText={(t) => setPhone(t.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad" placeholder="98XXXXXXXX" />
          </View>
        </View>
        <TextField label="पता · Address" value={address} onChangeText={setAddress} multiline maxLength={50} hint={`${address.length}/50`} placeholder="गाँव / मोहल्ला, शहर · Village / area, town" />
        <ProductPicker value={productId} onChange={pickProduct} stock={(id) => stockOf(data, id)} />
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <TextField
              label={`मात्रा · Quantity (${product.unit})`}
              value={qty}
              onChangeText={(t) => {
                setQty(t);
                setDeliverNow(null);
                clear('qty');
              }}
              numeric
              error={errors.qty}
            />
          </View>
          <View style={styles.col}>
            <TextField
              label={product.rateUnit === 'per1000' ? 'रेट प्रति हज़ार · Rate /1000' : 'रेट प्रति नग · Rate /pc'}
              value={rateEdit ?? (rateN ? String(rateN) : '')}
              onChangeText={(t) => {
                setRateEdit(t);
                clear('rate');
              }}
              numeric
              editable={canPrice}
              error={errors.rate}
              hint={canPrice ? undefined : 'रेट सूची से · from price list'}
            />
          </View>
        </View>
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <TextField label="खेप · Loads / trips" value={trips} onChangeText={(t) => { setTrips(t); }} numeric />
          </View>
          <View style={styles.col}>
            <TextField label="भाड़ा · Delivery fee (₹)" value={fee ?? String(feeN || '')} onChangeText={setFee} numeric placeholder="0" />
          </View>
        </View>
        <View style={styles.totalBox}>
          <View style={styles.totalRow}>
            <Text style={type.small}>माल · Goods</Text>
            <Text style={type.num}>{rupee(goods)}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={type.small}>भाड़ा · Delivery</Text>
            <Text style={type.num}>{rupee(feeN)}</Text>
          </View>
          <View style={[styles.totalRow, styles.totalLine]}>
            <Text style={type.bodyBold}>कुल रकम · Total</Text>
            <Text style={type.midNum}>{rupee(total)}</Text>
          </View>
        </View>
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <TextField label="अभी मिला · Received now" value={received} onChangeText={(t) => { setReceived(t); clear('received'); }} numeric error={errors.received} />
          </View>
          <View style={styles.col}>
            <TextField
              label="अभी भेजा · Loaded now"
              value={deliverNow ?? (qtyN ? String(deliverN) : '')}
              onChangeText={(t) => { setDeliverNow(t); clear('deliver'); }}
              numeric
              error={errors.deliver}
              hint="बाकी बाद में · rest later"
            />
          </View>
        </View>
        <View style={styles.vehicleChips}>
          {VEHICLES.map((v) => (
            <Chip key={v.id} label={v.hi} tone={vehicle === v.id ? 'ok' : 'neutral'} selected={vehicle === v.id} onPress={() => setVehicle(v.id)} />
          ))}
        </View>
        {drivers.length ? (
          <SelectField
            label="ड्राइवर · Driver"
            value={driverId}
            onChange={setDriverId}
            options={[{ value: '', label: '— कोई नहीं · None' }, ...drivers.map((d) => ({ value: d.id, label: d.name, sub: [d.phone, d.vehicleNo].filter(Boolean).join(' · ') }))]}
          />
        ) : null}
        <View style={styles.balanceRow}>
          <Text style={type.small}>बाकी · Balance due</Text>
          <Text style={[type.midNum, balance > 0 ? { color: colors.destructive } : null]}>{rupee(balance)}</Text>
        </View>
        <ErrorNote message={submit.error} />
        <Button hi="बिक्री सेव करें" en="Save sale" onPress={save} disabled={submit.busy} />
      </View>
    </Card>
  );
}

// ───────────── GST bill (classic): several items, bags, B2B / B2C ─────────────

interface BillLine {
  key: string;
  productId: ProductId;
  qty: string;
  rate: string | null;
  choice: BagChoice;
}
let lineSeq = 0;
const newLine = (productId: ProductId, qty = '', rate: string | null = null): BillLine => ({ key: `l${++lineSeq}`, productId, qty, rate, choice: { picks: [], loose: 0 } });

function BillForm() {
  const bi = useBi();
  const router = useRouter();
  const params = useLocalSearchParams<{ order?: string }>();
  const { data } = useStore();
  const { can } = useAuth();
  const canPrice = can('setPrices');
  const { settings } = useBilling();
  const { bags } = useBags();
  const { createBill } = useBillActions();
  const submit = useSubmit();
  const [kind, setKind] = useState<SaleType>('b2b');
  const [customer, setCustomer] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState<string | null>(null);
  const [lines, setLines] = useState<BillLine[]>([]);
  const [step, setStep] = useState<'cart' | 'checkout'>('cart');
  const [draftPid, setDraftPid] = useState<ProductId>(PRODUCTS[0]?.id ?? '');
  const [draftQty, setDraftQty] = useState('');
  const [openLine, setOpenLine] = useState<string | null>(null);
  const [payMode, setPayMode] = useState<PayMode>('cash');
  const [payRef, setPayRef] = useState('');
  const [payProof, setPayProof] = useState<string | null>(null);
  const { nameOf } = useAreas();
  const saleOk = can('approve') || can('apSales');
  const [now, setNow] = useState(saleOk);
  const [fee, setFee] = useState('');
  const [received, setReceived] = useState('');
  const [vehicle, setVehicle] = useState<Vehicle>('tempo');
  const [trips, setTrips] = useState('1');
  const [driverId, setDriverId] = useState('');
  const [gstRate, setGstRate] = useState<string | null>(null);
  const [order, setOrder] = useState<Order | null>(null);

  // "Make bill" on an order: fill everything from it; its reserved bags are suggested first
  useEffect(() => {
    if (!params.order) return;
    let alive = true;
    backend.getDoc('orders', params.order).then(async (d) => {
      const o = d as unknown as Order | null;
      if (!alive || !o || o.status !== 'open' || o.approval === 'pending') return;
      setOrder(o);
      setCustomer(o.customer);
      setPhone(o.phone ?? '');
      setFee(o.deliveryFee ? String(o.deliveryFee) : '');
      setLines(o.lines.filter((_l, n) => !o.bookedLines?.includes(n)).map((l) => newLine(l.productId, String(l.qty), String(l.rate))));
      const c = (await backend.getDoc('customers', o.customerId).catch(() => null)) as (Customer & { gstin?: string; billAddress?: string; stateCode?: string }) | null;
      if (!alive || !c) return;
      if (c.gstin) setGstin(c.gstin);
      setAddress(c.billAddress ?? c.address ?? '');
      if (!c.gstin && c.stateCode) setStateCode(c.stateCode);
    });
    return () => {
      alive = false;
    };
  }, [params.order]);

  if (!settings || !bags) return <SkeletonCard lines={6} style={styles.cardGap} />;
  const list = bags;
  const bagged = baggedBy(list);
  const looseOf = (pid: ProductId) => Math.max(0, stockOf(data, pid) - (bagged[pid] ?? 0));
  const rateOf = (l: BillLine) => (l.rate !== null && (canPrice || order) ? parseAmount(l.rate) : data.prices.prices[l.productId] ?? productById(l.productId).defaultRate);
  const gstOk = !gstin || gstinValid(gstin.trim().toUpperCase());
  const buyerState = stateOfGstin(gstin.trim().toUpperCase()) ?? stateCode ?? settings.stateCode;
  const inter = buyerState !== settings.stateCode;
  const rateN = gstRate !== null ? parseAmount(gstRate) : settings.gstRate;
  const amounts = lines.map((l) => computeTotal(l.productId, Math.round(parseAmount(l.qty)), rateOf(l)));
  const feeN = parseAmount(fee);
  const m = billMath(kind, amounts, feeN, rateN, inter);
  const receivedN = parseAmount(received);
  const owner = order ? { kind: 'order', id: order.id } : undefined;
  const setLine = (key: string, patch: Partial<BillLine>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const outOf = (l: BillLine) => l.choice.picks.reduce((s, p) => s + p.take, 0) + l.choice.loose;

  const save = () =>
    submit.run(async () => {
      const id = await createBill(
        {
          type: kind,
          customer,
          phone,
          address,
          gstin: gstin.trim().toUpperCase() || undefined,
          stateCode: buyerState,
          lines: lines.map((l) => ({ productId: l.productId, qty: Math.round(parseAmount(l.qty)), rate: rateOf(l), picks: now ? l.choice.picks : [], loose: now ? l.choice.loose : 0 })),
          deliveryFee: feeN,
          received: receivedN,
          payMode,
          payRef: payRef.trim() || undefined,
          payProof: payMode !== 'cash' ? payProof ?? undefined : undefined,
          vehicle,
          trips: Math.max(1, Math.round(parseAmount(trips)) || 1),
          driverId: driverId || undefined,
          gstRate: rateN,
          order: order ? { id: order.id, no: order.no, lineCount: order.lines.length } : undefined,
        },
        settings,
        list,
      );
      router.push({ pathname: '/invoice', params: { id } });
    });

  const cartTotal = amounts.reduce((x, a) => x + a, 0);
  const addToCart = () => {
    const q = Math.round(parseAmount(draftQty));
    if (q <= 0) return;
    const same = lines.find((l) => l.productId === draftPid);
    if (same) setLine(same.key, { qty: String(Math.round(parseAmount(same.qty)) + q), choice: { picks: [], loose: 0 } });
    else setLines((ls) => [...ls, newLine(draftPid, String(q))]);
    setDraftQty('');
  };

  return (
    <Card style={styles.formCard}>
      <View style={styles.sectionRow}>
        <Pair hi={step === 'cart' ? 'कार्ट' : 'चेकआउट'} en={step === 'cart' ? 'Cart' : 'Checkout'} />
        {order ? <Chip tone="ok" label={bi(`ऑर्डर ${order.no}`, `Order ${order.no}`)} /> : null}
        <View style={styles.vehicleChips}>
          <Chip label={bi(`1 कार्ट (${lines.length})`, `1 Cart (${lines.length})`)} selected={step === 'cart'} tone={step === 'cart' ? 'ok' : 'neutral'} onPress={() => setStep('cart')} />
          <Chip label={bi('2 चेकआउट', '2 Checkout')} selected={step === 'checkout'} tone={step === 'checkout' ? 'ok' : 'neutral'} onPress={() => lines.length && setStep('checkout')} />
        </View>
      </View>
      <View style={styles.form}>
        <View style={styles.vehicleChips}>
          <Chip tone={kind === 'b2b' ? 'ok' : 'neutral'} selected={kind === 'b2b'} label={bi('B2B · दुकानदार (GST ऊपर से)', 'B2B · trader (GST extra)')} onPress={() => setKind('b2b')} />
          <Chip tone={kind === 'b2c' ? 'ok' : 'neutral'} selected={kind === 'b2c'} label={bi('B2C · ग्राहक (GST शामिल)', 'B2C · consumer (GST incl.)')} onPress={() => setKind('b2c')} />
        </View>
        {saleOk ? (
          <View style={styles.vehicleChips}>
            <Chip tone={now ? 'ok' : 'neutral'} selected={now} label={bi('माल अभी जा रहा है (बैग अपने-आप)', 'Goods leave now (bags auto-picked)')} onPress={() => setNow(true)} />
            <Chip tone={!now ? 'ok' : 'neutral'} selected={!now} label={bi('माल बाद में', 'Deliver later')} onPress={() => setNow(false)} />
          </View>
        ) : (
          <Text style={[type.small, { color: colors.warning }]}>{bi('⏳ यह बिल मंज़ूरी के लिए जाएगा; मंज़ूरी के बाद माल भेजें', '⏳ This bill goes for approval; goods leave after a sales approver approves it')}</Text>
        )}

        {step === 'cart' ? (
          <>
            <View style={styles.billLine}>
              <ProductPicker value={draftPid} onChange={setDraftPid} stock={(id) => stockOf(data, id)} extra={(id) => (bagged[id] ? `बैग ${groupIN(bagged[id])}` : '')} />
              <View style={styles.twoCol}>
                <View style={styles.col}>
                  <TextField label={`मात्रा · Qty (${productById(draftPid).unit})`} value={draftQty} onChangeText={setDraftQty} numeric />
                </View>
                <View style={[styles.col, styles.addCol]}>
                  <Button hi="कार्ट में डालें" en="Add to cart" onPress={addToCart} disabled={Math.round(parseAmount(draftQty)) <= 0} />
                </View>
              </View>
            </View>

            {!lines.length ? <Text style={type.small}>{bi('कार्ट ख़ाली है: माल चुनें, मात्रा लिखें, "कार्ट में डालें"', 'Cart is empty: pick a product, type the quantity, Add to cart')}</Text> : null}
            {lines.map((l, n) => {
              const p = productById(l.productId);
              const q = Math.round(parseAmount(l.qty));
              const earlier = lines.slice(0, n).filter((x) => x.productId === l.productId).flatMap((x) => x.choice.picks.map((pk) => pk.bag.id));
              const bagsText = l.choice.picks.length ? l.choice.picks.map((pk) => `${bagTagNo(pk.bag)}${pk.bag.area ? ` 📍${nameOf(pk.bag.area)}` : ''}`).join(', ') : '';
              const expanded = openLine === l.key;
              return (
                <View key={l.key} style={styles.cartLine}>
                  <View style={styles.sectionRow}>
                    <View style={styles.flex}>
                      <Text style={type.bodyBold} numberOfLines={1}>{`${productTitle(p)} × ${groupIN(q)}`}</Text>
                      <Text style={type.small} numberOfLines={2}>
                        {[`${rupee(amounts[n])}`, now ? (bagsText ? bi(`बैग ${bagsText}`, `bags ${bagsText}`) : l.choice.loose ? bi(`${groupIN(l.choice.loose)} खुले`, `${groupIN(l.choice.loose)} loose`) : '') : bi('बाद में', 'later'), now && q > outOf(l) ? bi(`${groupIN(q - outOf(l))} बाकी`, `${groupIN(q - outOf(l))} short`) : ''].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Chip label={expanded ? bi('बंद', 'Close') : bi('बदलें', 'Edit')} onPress={() => setOpenLine(expanded ? null : l.key)} />
                    <Chip tone="neutral" label="✕" onPress={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} />
                  </View>
                  {expanded ? (
                    <View style={styles.twoCol}>
                      <View style={styles.col}>
                        <TextField label={`मात्रा · Qty (${p.unit})`} value={l.qty} onChangeText={(t) => setLine(l.key, { qty: t })} numeric />
                      </View>
                      <View style={styles.col}>
                        <TextField
                          label={`${p.rateUnit === 'per1000' ? 'रेट /1000' : 'रेट /pc'} · ${kind === 'b2b' ? 'GST अलग' : 'GST सहित'}`}
                          value={l.rate ?? String(rateOf(l) || '')}
                          onChangeText={(t) => setLine(l.key, { rate: t })}
                          numeric
                          editable={canPrice || !!order}
                        />
                      </View>
                    </View>
                  ) : null}
                  {now && q > 0 ? (
                    <View style={expanded ? undefined : styles.hidden}>
                      <BagPicker bags={list} productId={l.productId} qty={q} owner={owner} loose={looseOf(l.productId)} allowLoose={kind === 'b2c'} exclude={earlier} value={l.choice} onChange={(c) => setLine(l.key, { choice: c })} />
                    </View>
                  ) : null}
                </View>
              );
            })}
            {lines.length ? (
              <>
                <View style={[styles.totalRow, styles.totalLine]}>
                  <Text style={type.bodyBold}>{bi(`कार्ट · ${lines.length} माल`, `Cart · ${lines.length} item(s)`)}</Text>
                  <Text style={type.midNum}>{rupee(cartTotal)}</Text>
                </View>
                <Button hi="चेकआउट →" en="Checkout →" onPress={() => setStep('checkout')} />
              </>
            ) : null}
          </>
        ) : (
          <>
            <CustomerPicker
              value={customer}
              onPick={(c) => {
                setCustomer(c.name);
                if (c.phone !== undefined) setPhone(c.phone ?? '');
                if (c.address !== undefined) setAddress(c.address ?? '');
                const full = c as typeof c & { gstin?: string; stateCode?: string; billAddress?: string };
                if (full.gstin) setGstin(full.gstin);
                if (full.billAddress) setAddress(full.billAddress);
                if (full.stateCode) setStateCode(full.stateCode);
              }}
            />
            <View style={styles.twoCol}>
              <View style={styles.col}>
                <TextField label="मोबाइल · Phone" value={phone} onChangeText={(t) => setPhone(t.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad" />
              </View>
              <View style={styles.col}>
                <TextField
                  label={kind === 'b2b' ? 'ग्राहक GSTIN · Buyer GSTIN' : 'GSTIN (अगर हो) · if any'}
                  value={gstin}
                  onChangeText={(t) => setGstin(t.toUpperCase())}
                  maxLength={15}
                  error={gstOk ? undefined : bi('GSTIN सही नहीं', 'Not a valid GSTIN')}
                  hint={gstin && gstOk ? `✓ ${stateName(buyerState)}` : undefined}
                />
              </View>
            </View>
            <TextField label="बिल का पता · Billing address" value={address} onChangeText={setAddress} multiline maxLength={160} />
            {!stateOfGstin(gstin.trim().toUpperCase()) ? (
              <SelectField label="ग्राहक का राज्य · Buyer state" value={buyerState} onChange={setStateCode} options={STATES.map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` }))} />
            ) : null}

            {lines.map((l, n) => (
              <View key={l.key} style={styles.totalRow}>
                <Text style={type.small} numberOfLines={1}>{`${productTitle(l.productId)} × ${groupIN(Math.round(parseAmount(l.qty)))}`}</Text>
                <Text style={type.num}>{rupee(amounts[n])}</Text>
              </View>
            ))}

            <View style={styles.twoCol}>
              <View style={styles.col}>
                <TextField label="भाड़ा · Delivery fee (₹)" value={fee} onChangeText={setFee} numeric placeholder="0" />
              </View>
              <View style={styles.col}>
                <TextField label="GST %" value={gstRate ?? String(settings.gstRate)} onChangeText={setGstRate} numeric />
              </View>
            </View>

            <View style={styles.totalBox}>
              <View style={styles.totalRow}>
                <Text style={type.small}>{bi('कर योग्य राशि', 'Taxable value')}</Text>
                <Text style={type.num}>{rupee(m.taxable)}</Text>
              </View>
              {inter ? (
                <View style={styles.totalRow}>
                  <Text style={type.small}>{`IGST ${rateN}%`}</Text>
                  <Text style={type.num}>{rupee(m.igst)}</Text>
                </View>
              ) : (
                <>
                  <View style={styles.totalRow}>
                    <Text style={type.small}>{`CGST ${rateN / 2}%`}</Text>
                    <Text style={type.num}>{rupee(m.cgst)}</Text>
                  </View>
                  <View style={styles.totalRow}>
                    <Text style={type.small}>{`SGST ${rateN / 2}%`}</Text>
                    <Text style={type.num}>{rupee(m.sgst)}</Text>
                  </View>
                </>
              )}
              {m.roundOff ? (
                <View style={styles.totalRow}>
                  <Text style={type.small}>{bi('राउंड ऑफ़', 'Round off')}</Text>
                  <Text style={type.num}>{m.roundOff.toFixed(2)}</Text>
                </View>
              ) : null}
              <View style={[styles.totalRow, styles.totalLine]}>
                <Text style={type.bodyBold}>{bi('कुल बिल', 'Bill total')}</Text>
                <Text style={type.midNum}>{rupee(m.total)}</Text>
              </View>
            </View>

            <Pair hi="भुगतान" en="Payment" />
            <View style={styles.vehicleChips}>
              <Chip label={bi('पूरा मिला', 'Paid in full')} onPress={() => setReceived(String(Math.round(m.total)))} tone={receivedN >= m.total && m.total > 0 ? 'ok' : 'neutral'} selected={receivedN >= m.total && m.total > 0} />
              <Chip label={bi('उधार', 'On credit')} onPress={() => setReceived('')} tone={receivedN === 0 ? 'ok' : 'neutral'} selected={receivedN === 0} />
            </View>
            <TextField label="अभी मिला · Received now (₹)" value={received} onChangeText={setReceived} numeric />
            {receivedN > 0 ? (
              <>
                <View style={styles.vehicleChips}>
                  {PAY_MODES.map((pm) => (
                    <Chip key={pm.id} label={`${pm.hi} · ${pm.en}`} tone={payMode === pm.id ? 'ok' : 'neutral'} selected={payMode === pm.id} onPress={() => setPayMode(pm.id)} />
                  ))}
                </View>
                {payMode !== 'cash' ? (
                  <>
                    <ProofPicker value={payProof} onChange={setPayProof} required onRead={(f) => { if (f.ref) setPayRef(f.ref); if (f.amount && !receivedN) setReceived(String(f.amount)); }} />
                    <TextField label="UTR / रेफ़रेंस · UTR / ref" value={payRef} onChangeText={setPayRef} maxLength={40} />
                  </>
                ) : (
                  <Text style={type.small}>{bi('नकद आपके नाम पर दर्ज होगा (More → Cash in hand)', 'Cash is recorded as held by you (More → Cash in hand)')}</Text>
                )}
              </>
            ) : null}

            <TextField label="खेप · Trips" value={trips} onChangeText={setTrips} numeric />
            {now ? (
              <View style={styles.vehicleChips}>
                {VEHICLES.map((v) => (
                  <Chip key={v.id} label={v.hi} tone={vehicle === v.id ? 'ok' : 'neutral'} selected={vehicle === v.id} onPress={() => setVehicle(v.id)} />
                ))}
              </View>
            ) : null}
            {now && data.drivers.some((d) => d.active !== false) ? (
              <SelectField
                label="ड्राइवर · Driver"
                value={driverId}
                onChange={setDriverId}
                options={[{ value: '', label: '— कोई नहीं · None' }, ...data.drivers.filter((d) => d.active !== false).map((d) => ({ value: d.id, label: d.name }))]}
              />
            ) : null}
            <View style={styles.balanceRow}>
              <Text style={type.small}>बाकी · Balance due</Text>
              <Text style={[type.midNum, m.total - receivedN > 0 ? { color: colors.destructive } : null]}>{rupee(Math.max(0, m.total - receivedN))}</Text>
            </View>
            {!settings.gstin ? (
              <Text style={[type.small, { color: colors.warning }]}>{bi('अपना GSTIN "बिल और GST" सेटिंग में डालें (More → Billing & GST)', 'Add your GSTIN in More → Billing & GST')}</Text>
            ) : null}
            <ErrorNote message={submit.error} />
            <View style={styles.twoCol}>
              <View style={styles.col}>
                <Button variant="secondary" hi="← कार्ट" en="← Cart" onPress={() => setStep('cart')} />
              </View>
              <View style={styles.col}>
                <Button hi="बिल सेव करें" en="Place order & bill" onPress={save} disabled={submit.busy || !gstOk || !customer.trim() || !lines.length || (receivedN > 0 && payMode !== 'cash' && !payProof)} />
              </View>
            </View>
          </>
        )}
      </View>
    </Card>
  );
}

function Ledger() {
  const { data, ledger } = useStore();
  const canWrite = useAuth().can('payments');
  const sheets = useSheets();
  const list = useMemo(() => customers(data), [data]);
  const [picked, setPicked] = useState<string | null>(null);
  const active = list.find((c) => c.name === picked) ?? list.find((c) => c.due > 0) ?? list[0];
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const activeId = active?.id;
  const activeSig = active ? `${active.sales}|${active.paid}` : '';
  useEffect(() => {
    if (!activeId) return;
    let alive = true;
    ledger(activeId)
      .then((r) => alive && setEntries(ledgerEntries(r.sales, r.payments).slice(0, 8)))
      .catch(() => alive && setEntries([]));
    return () => {
      alive = false;
    };
  }, [activeId, activeSig, ledger]);

  if (!active) {
    return (
      <Card style={styles.cardGap}>
        <EmptyNote hi="अभी कोई ग्राहक नहीं" en="No customers yet" />
      </Card>
    );
  }

  return (
    <>
      {list.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.customerChips}
          keyboardShouldPersistTaps="handled"
        >
          {list.map((c) => (
            <Chip
              key={c.name}
              label={c.name}
              tone={c.name === active.name ? 'ok' : 'neutral'}
              selected={c.name === active.name}
              onPress={() => setPicked(c.name)}
            />
          ))}
        </ScrollView>
      ) : null}
      <Card flush style={styles.cardGap}>
        <View style={[styles.ledgerHead, styles.totalRow]}>
          <View style={styles.flex}>
            <Text style={type.bodySemi}>{active.name}</Text>
            {active.phone || active.address ? <Text style={type.small}>{[active.phone, active.address].filter(Boolean).join(' · ')}</Text> : null}
          </View>
          <Chip
            tone="neutral"
            label="विवरण · Details"
            onPress={() => sheets.open({ kind: 'customer', customer: { id: active.id, name: active.name, phone: active.phone, address: active.address, sold: active.sales, paid: active.paid, due: active.due } })}
          />
        </View>
        <View style={styles.threeCol}>
          <Stat label="बिक्री" value={rupee(active.sales)} />
          <Stat label="भुगतान" value={rupee(active.paid)} />
          <Stat
            label="बकाया"
            value={rupee(Math.max(0, active.due))}
            color={active.due > 0 ? colors.destructive : undefined}
          />
        </View>
        <Hairline inset />
        {entries.map((e, i) => {
          const date = hiDateShort(new Date(e.at));
          const wa = (e.kind === 'sale' ? e.sale.via : e.payment.via).channel === 'whatsapp';
          const p = e.kind === 'sale' ? productById(e.sale.productId) : null;
          return (
            <View key={e.id}>
              {i > 0 ? <View style={styles.entryRule} /> : null}
              <View style={styles.entryRow}>
                <View style={styles.flex}>
                  <Text style={type.body}>
                    {e.kind === 'sale' && p
                      ? `${groupIN(e.sale.qty)} ${p.nameHi} · बिक्री`
                      : 'भुगतान · Payment'}
                  </Text>
                  <Text style={type.small}>
                    {e.kind === 'sale'
                      ? `${date} · ${vehicleLabel(e.sale.vehicle)} ${e.sale.trips}`
                      : [`${date} · ${PAY_MODES.find((m) => m.id === e.payment.mode)?.hi ?? ''}`, e.payment.paidOn && `मिला ${e.payment.paidOn}`, e.payment.bank, e.payment.ref && `UTR ${e.payment.ref}`, e.payment.note].filter(Boolean).join(' · ')}
                  </Text>
                  {e.kind === 'payment' && e.payment.proofId ? <View style={styles.proofChip}><Chip label="रसीद देखें · Proof" onPress={() => void openProof(e.payment.proofId!)} /></View> : null}
                </View>
                <Text style={type.num}>
                  {e.kind === 'sale' ? '+' : '−'}
                  {rupee(e.amount)}
                </Text>
                {wa ? <WaBadge /> : null}
              </View>
            </View>
          );
        })}
        {canWrite ? (
          <View style={styles.ledgerFoot}>
            <Button
              variant="secondary"
              hi="भुगतान जोड़ें"
              en="Add payment"
              onPress={() => sheets.open({ kind: 'payment', customer: active.name })}
            />
          </View>
        ) : (
          <View style={styles.ledgerEnd} />
        )}
      </Card>
    </>
  );
}

export default function SalesScreen() {
  const { data } = useStore();
  const { can } = useAuth();
  const canWrite = can('sales');
  const now = useNow();
  const today = salesToday(data, now);
  const router = useRouter();
  const showForm = canWrite && (VIVID || can('billing'));
  const [view, setView] = useState<'new' | 'open'>(showForm ? 'new' : 'open');

  return (
    <Screen
      header={
        <ScreenHeader back={VIVID} eyebrow="Sales · बिक्री" title="बिक्री और ऑर्डर" subtitle="Sales & orders · आज की डिस्पैच">
          <Text style={[type.small, styles.heroLbl]}>आज की बिक्री · Sales today</Text>
          <Text style={[type.bigNum, { color: colors.cream }]}>{rupee(today.total)}</Text>
          <View style={styles.heroRow}>
            <View style={styles.flex}>
              <Text style={[type.small, styles.heroLbl]}>मिला · Received</Text>
              <Text style={[type.midNum, styles.statValue, { color: colors.cream }]}>{rupee(today.received)}</Text>
            </View>
            <View style={styles.flex}>
              <Text style={[type.small, styles.heroLbl]}>बाकी · Balance</Text>
              <Text style={[type.midNum, styles.statValue, { color: colors.gold }]}>{rupee(today.balance)}</Text>
            </View>
          </View>
        </ScreenHeader>
      }
    >
      {!VIVID ? (
        <View style={[styles.viewRow, styles.cardGap]}>
          {showForm ? <Chip label="नई बिक्री · New sale" selected={view === 'new'} tone={view === 'new' ? 'ok' : 'neutral'} onPress={() => setView('new')} /> : null}
          <Chip label={`खुले ऑर्डर · Open orders · ${today.orders.length}`} selected={view === 'open'} tone={view === 'open' ? 'ok' : 'neutral'} onPress={() => setView('open')} />
          {can('orders') ? <Chip label="ऑर्डर बुक · Order book" onPress={() => router.push('/orders')} /> : null}
          <Chip label="ग्राहक खाता · Customer ledger" onPress={() => router.push('/ledger')} />
        </View>
      ) : null}
      {VIVID || view === 'open' ? (
        <>
          <SectionHeader hi="आज के ऑर्डर" en={`Orders · ${today.orders.length}`} />
          {today.orders.length === 0 ? (
            <Card style={styles.cardGap}>
              <EmptyNote hi="आज कोई ऑर्डर नहीं" en="No orders today" />
            </Card>
          ) : (
            clubbed(today.orders).map((g) => <CustomerCard key={g[0].customerId + g[0].id} sales={g} />)
          )}
        </>
      ) : null}

      {showForm && (VIVID || view === 'new') ? (
        <View style={VIVID ? styles.section : styles.cardGap}>
          {VIVID ? <AddSaleForm /> : <BillForm />}
        </View>
      ) : null}

      {VIVID ? (
        <View style={styles.section}>
          <SectionHeader hi="ग्राहक खाता" en="Customer ledger" />
          <Ledger />
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  proofChip: { alignSelf: 'flex-start', marginTop: 4 },
  progressWrap: { paddingHorizontal: 16, paddingTop: 12, gap: 6 },
  track: { height: 6, borderRadius: 4, backgroundColor: colors.muted, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 4, backgroundColor: colors.success },
  feeLine: { paddingHorizontal: 16, marginTop: -6, marginBottom: 6 },
  loads: { paddingHorizontal: 16, paddingBottom: 10, gap: 2 },
  suggest: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.card, marginTop: 6, overflow: 'hidden' },
  suggestRow: { paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  pressed: { opacity: 0.7 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalLine: { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, marginTop: 4 },
  flex: { flex: 1, minWidth: 0 },
  section: { marginTop: 24 },
  cartLine: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, gap: 6 },
  addCol: { justifyContent: 'flex-end' },
  hidden: { display: 'none' },
  viewRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cardGap: { marginTop: 12 },
  sectionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'baseline', justifyContent: 'space-between' },
  heroLbl: { color: colors.lime },
  heroRow: { flexDirection: 'row', gap: 16, marginTop: 16 },
  balanceChit: { paddingTop: 8, paddingBottom: 8, paddingHorizontal: 12, marginTop: 4 },
  statValue: { marginTop: 4 },
  statSmall: { fontSize: 20, lineHeight: 28 },
  orderHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 16 },
  threeCol: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 16 },
  orderFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingBottom: 16 },
  footBtn: { flexGrow: 1, flexBasis: 130 },
  smallChit: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.md },
  smallChitText: { fontFamily: type.chip.fontFamily, fontSize: 12, lineHeight: 18, color: colors.cream },
  formCard: { paddingVertical: 18, paddingHorizontal: 16 },
  faded: { opacity: 0.7 },
  wrapRow: { flexWrap: 'wrap' },
  billLine: { gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  form: { marginTop: 16, gap: 14 },
  twoCol: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  /** half width on wide screens, full width on a phone */
  col: { flexGrow: 1, flexBasis: 150, minWidth: 0 },
  totalBox: {
    gap: 4,
    backgroundColor: colors.muted,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  balanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  vehicleChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  customerChips: { gap: 8, paddingTop: 12 },
  ledgerHead: { paddingHorizontal: 16, paddingTop: 16 },
  entryRule: { height: 1, backgroundColor: colors.border },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  ledgerFoot: { padding: 16, paddingTop: 8 },
  ledgerEnd: { height: 4 },
});
