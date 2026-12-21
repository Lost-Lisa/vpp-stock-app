import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { groupIN, parseAmount } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { baggedBy, isContainer, splitIntoBags, useBagActions, useBags } from '../../store/bags';
import { deliveryBagOps } from '../../store/billing';
import { BagChoice, BagPicker } from '../BagPicker';
import { groupOf, productById, VEHICLES } from '../../store/catalog';
import { stockOf } from '../../store/selectors';
import { deliveredOf, useStore } from '../../store/store';
import { Vehicle } from '../../store/types';
import { colors, type } from '../../theme/tokens';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';
import { usePendingProduction } from '../../store/approvals';

/** Send another load against an order. The order completes itself when everything is delivered. */
export function DeliverySheet({ saleId, onDone }: { saleId: string; onDone: () => void }) {
  const { data, addDelivery } = useStore();
  const sale = data.sales.find((s) => s.id === saleId);
  const left = sale ? sale.qty - deliveredOf(sale) : 0;
  const [qty, setQty] = useState(String(Math.max(0, Math.min(left, sale ? stockOf(data, sale.productId) : 0))));
  const [vehicle, setVehicle] = useState<Vehicle>(sale?.vehicle ?? 'tempo');
  const [trips, setTrips] = useState('1');
  const [driverId, setDriverId] = useState(sale?.driverId ?? '');
  const submit = useSubmit();
  const bi = useBi();
  const { bags } = useBags();
  const { actor, pack } = useBagActions();
  const waiting = usePendingProduction();
  const [size, setSize] = useState('');
  const [choice, setChoice] = useState<BagChoice>({ picks: [], loose: 0 });
  if (!sale) return <Text style={type.body}>ऑर्डर नहीं मिला · Order not found</Text>;
  if (sale.approval === 'pending' || sale.approval === 'rejected')
    return <Text style={[type.bodySemi, { color: colors.warning }]}>{sale.approval === 'pending' ? '⏳ यह बिक्री मंज़ूरी के लिए है, मंज़ूरी के बाद माल भेजें · This sale is under approval: goods leave after approval' : 'यह बिक्री नामंज़ूर हुई · This sale was turned down'}</Text>;
  const p = productById(sale.productId);
  const drivers = data.drivers.filter((d) => d.active !== false);
  const n = Math.round(parseAmount(qty));
  // bills made before GST billing have no type: treat them like B2C (loose allowed)
  const b2b = sale.type === 'b2b';
  const out = choice.picks.reduce((s, x) => s + x.take, 0) + choice.loose;
  // goods made but never put in bags: pack them here first (B2B leaves only in bags)
  const loosePcs = bags ? Math.max(0, stockOf(data, sale.productId) - (baggedBy(bags)[sale.productId] ?? 0) - (waiting[sale.productId] ?? 0)) : 0;
  const inBags = (bags ?? [])
    .filter((b) => b.status === 'filled' && !isContainer(b) && b.area !== 'bin' && b.productId === sale.productId && (!b.lockedFor || (b.lockedFor.kind === 'sale' && b.lockedFor.id === sale.id)))
    .reduce((s, b) => s + b.qty, 0);
  const toPack = Math.min(loosePcs, Math.max(0, n - inBags));
  const sizeN = Math.round(parseAmount(size || String(groupOf(sale.productId).bagSize ?? ''))) || toPack;
  const split = splitIntoBags(toPack, sizeN);

  return (
    <>
      <Text style={type.bodySemi}>{`${sale.customer} · ${p.nameHi}`}</Text>
      <Text style={type.small}>{`ऑर्डर ${groupIN(sale.qty)} · भेजा ${groupIN(deliveredOf(sale))} · बाकी ${groupIN(left)} · स्टॉक ${groupIN(stockOf(data, sale.productId))}`}</Text>
      <TextField label={`इस बार · This load (${p.unit})`} value={qty} onChangeText={setQty} numeric />
      {bags && n > 0 && toPack > 0 ? (
        <View style={styles.packBox}>
          <Text style={type.bodySemi}>{bi(`बैग में सिर्फ़ ${groupIN(inBags)} पीस, ${groupIN(loosePcs)} खुले पड़े हैं · पहले खुला माल बैग में भरें`, `Only ${groupIN(inBags)} pcs are in bags, ${groupIN(loosePcs)} are loose · pack the loose pieces first`)}</Text>
          <TextField label={bi('एक बैग में पीस', 'Pieces per bag')} value={size || String(groupOf(sale.productId).bagSize ?? '')} onChangeText={setSize} numeric />
          <Text style={type.small}>{bi(`${split.length} बैग: ${split.join(' + ')}`, `${split.length} bag(s): ${split.join(' + ')}`)}</Text>
          <Button
            variant="secondary"
            hi={`${groupIN(toPack)} पीस बैग में भरें`}
            en={`Pack ${groupIN(toPack)} pcs into bags`}
            disabled={submit.busy || !split.length}
            onPress={() => void submit.run(async () => { await pack(sale.productId, split, bags, loosePcs, { kind: 'sale', id: sale.id, customer: sale.customer }); })}
          />
        </View>
      ) : null}
      {bags && n > 0 ? (
        <BagPicker
          key={`${bags.length}-${inBags}`}
          bags={bags}
          productId={sale.productId}
          qty={n}
          owner={{ kind: 'sale', id: sale.id }}
          loose={loosePcs}
          allowLoose={!b2b}
          value={choice}
          onChange={setChoice}
        />
      ) : null}
      {b2b && n > 0 && out !== n ? (
        <Text style={[type.small, { color: colors.warning }]}>{bi(`B2B: ${n} पीस बैग में होने चाहिए (अभी ${out})`, `B2B: all ${n} pcs must leave in bags (now ${out})`)}</Text>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <ChoiceRow label="गाड़ी · Vehicle" value={vehicle} onChange={setVehicle} options={VEHICLES.map((v) => ({ id: v.id, label: v.hi }))} />
        </View>
        <View style={styles.trips}>
          <TextField label="खेप · Trips" value={trips} onChangeText={setTrips} numeric />
        </View>
      </View>
      {drivers.length ? (
        <SelectField
          label="ड्राइवर · Driver"
          value={driverId}
          onChange={setDriverId}
          options={[{ value: '', label: '— कोई नहीं · None' }, ...drivers.map((d) => ({ value: d.id, label: d.name, sub: [d.phone, d.vehicleNo].filter(Boolean).join(' · ') }))]}
        />
      ) : null}
      <ErrorNote message={submit.error} />
      <Button
        hi="डिलीवरी सेव करें"
        en="Save delivery"
        disabled={submit.busy || !bags || (b2b && out !== n)}
        onPress={async () => {
          const picks = choice.picks.filter((x) => x.take > 0);
          const ok = await submit.run(() =>
            addDelivery({
              saleId,
              qty: n,
              vehicle,
              trips: Math.max(1, Math.round(parseAmount(trips)) || 1),
              driverId: driverId || undefined,
              extra: picks.length && bags ? deliveryBagOps(actor(), picks, sale, bags, deliveredOf(sale) + n >= sale.qty) : undefined,
            }),
          );
          if (ok) onDone();
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-end' },
  flex: { flex: 1 },
  trips: { width: 110 },
  packBox: { gap: 6, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.warning, marginVertical: 8 },
});
