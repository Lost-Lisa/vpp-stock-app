import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../components/Text';
import { ChoiceRow, SelectField, TextField } from '../components/Fields';
import { WaBadge } from '../components/Glyphs';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Button, Card, Chip, Chit, EmptyNote, ErrorNote, Hairline, Label, Pair, SectionHeader } from '../components/ui';
import { groupIN, hiDateShort, parseAmount, rupee, timeLabel } from '../lib/format';
import { useSubmit } from '../lib/useSubmit';
import { PAY_MODES, PRODUCTS, VEHICLES, productById, vehicleLabel } from '../store/catalog';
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
import { Customer, ProductId, Sale, SaleStatus, Vehicle } from '../store/types';
import { VIVID } from '../theme/design';
import { colors, radius, type } from '../theme/tokens';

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

function OrderCard({ sale }: { sale: Sale }) {
  const { data } = useStore();
  const sheets = useSheets();
  const canWrite = useAuth().can('sales');
  const total = saleTotal(sale);
  const received = saleReceived(data, sale);
  const balance = saleBalance(data, sale);
  const delivered = deliveredOf(sale);
  const left = sale.qty - delivered;
  const status = STATUS[left <= 0 ? 'delivered' : delivered > 0 ? 'partial' : 'pending'];
  const pct = Math.min(100, Math.round((delivered / Math.max(1, sale.qty)) * 100));
  const loads = data.deliveries.filter((d) => d.saleId === sale.id);

  return (
    <Card flush style={styles.cardGap}>
      <View style={styles.orderHead}>
        <View style={styles.flex}>
          <Text style={type.bodySemi}>{sale.customer}</Text>
          <Text style={type.small}>{orderLine(sale)}</Text>
        </View>
        <Chip tone={status.tone} label={status.label} />
      </View>
      <View style={styles.progressWrap}>
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>
        <Text style={type.small}>{`भेजा · Delivered ${groupIN(delivered)} / ${groupIN(sale.qty)}${left > 0 ? ` · बाकी ${groupIN(left)}` : ''}`}</Text>
      </View>
      <View style={styles.threeCol}>
        <Stat label="कुल" value={rupee(total)} />
        <Stat label="मिला" value={rupee(received)} />
        <Stat label="बकाया" value={rupee(balance)} color={balance > 0 ? colors.destructive : undefined} />
      </View>
      {sale.deliveryFee ? <Text style={[type.small, styles.feeLine]}>{`भाड़ा · Delivery fee ${rupee(sale.deliveryFee)}`}</Text> : null}
      {loads.length ? (
        <View style={styles.loads}>
          {loads.map((d) => (
            <Text key={d.id} style={type.small}>{`${timeLabel(new Date(d.at))} · ${groupIN(d.qty)} · ${vehicleLabel(d.vehicle)} ${d.trips}${d.driver ? ` · ${d.driver}${d.driverPhone ? ` ${d.driverPhone}` : ''}` : ''}`}</Text>
          ))}
        </View>
      ) : null}
      {canWrite && left > 0 ? (
        <View style={styles.orderFoot}>
          <Button variant="secondary" hi="डिलीवरी जोड़ें" en="Add delivery" onPress={() => sheets.open({ kind: 'delivery', saleId: sale.id })} style={styles.flex} />
        </View>
      ) : (
        <View style={styles.ledgerEnd} />
      )}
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
          <View style={styles.flex}>
            <TextField label="मोबाइल · Phone" value={phone} onChangeText={(t) => setPhone(t.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad" placeholder="98XXXXXXXX" />
          </View>
        </View>
        <TextField label="पता · Address" value={address} onChangeText={setAddress} multiline maxLength={50} hint={`${address.length}/50`} placeholder="गाँव / मोहल्ला, शहर · Village / area, town" />
        <SelectField
          label="उत्पाद · Product"
          value={productId}
          onChange={(v) => pickProduct(v as ProductId)}
          options={PRODUCTS.map((p) => ({ value: p.id, label: `${p.nameHi} · ${p.nameEn}`, sub: `स्टॉक ${groupIN(stockOf(data, p.id))}` }))}
        />
        <View style={styles.twoCol}>
          <View style={styles.flex}>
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
          <View style={styles.flex}>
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
          <View style={styles.flex}>
            <TextField label="खेप · Loads / trips" value={trips} onChangeText={(t) => { setTrips(t); }} numeric />
          </View>
          <View style={styles.flex}>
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
          <View style={styles.flex}>
            <TextField label="अभी मिला · Received now" value={received} onChangeText={(t) => { setReceived(t); clear('received'); }} numeric error={errors.received} />
          </View>
          <View style={styles.flex}>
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
                      : `${date} · ${PAY_MODES.find((m) => m.id === e.payment.mode)?.hi ?? ''}`}
                  </Text>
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
  const canWrite = useAuth().can('sales');
  const now = useNow();
  const today = salesToday(data, now);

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
      <SectionHeader hi="आज के ऑर्डर" en={`Orders · ${today.orders.length}`} />
      {today.orders.length === 0 ? (
        <Card style={styles.cardGap}>
          <EmptyNote hi="आज कोई ऑर्डर नहीं" en="No orders today" />
        </Card>
      ) : (
        today.orders.map((s) => <OrderCard key={s.id} sale={s} />)
      )}

      {canWrite ? (
        <View style={styles.section}>
          <AddSaleForm />
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader hi="ग्राहक खाता" en="Customer ledger" />
        <Ledger />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  cardGap: { marginTop: 12 },
  sectionRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  heroLbl: { color: colors.lime },
  heroRow: { flexDirection: 'row', gap: 16, marginTop: 16 },
  balanceChit: { paddingTop: 8, paddingBottom: 8, paddingHorizontal: 12, marginTop: 4 },
  statValue: { marginTop: 4 },
  statSmall: { fontSize: 20, lineHeight: 28 },
  orderHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingTop: 16 },
  threeCol: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 16 },
  orderFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingBottom: 16 },
  smallChit: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.md },
  smallChitText: { fontFamily: type.chip.fontFamily, fontSize: 12, lineHeight: 18, color: colors.cream },
  formCard: { paddingVertical: 18, paddingHorizontal: 16 },
  form: { marginTop: 16, gap: 14 },
  twoCol: { flexDirection: 'row', gap: 12 },
  totalBox: {
    gap: 4,
    backgroundColor: colors.muted,
    borderRadius: radius.md,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  balanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  vehicleChips: { flexDirection: 'row', gap: 8 },
  customerChips: { gap: 8, paddingTop: 12 },
  ledgerHead: { paddingHorizontal: 16, paddingTop: 16 },
  entryRule: { height: 1, backgroundColor: colors.border },
  entryRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  ledgerFoot: { padding: 16, paddingTop: 8 },
  ledgerEnd: { height: 4 },
});
