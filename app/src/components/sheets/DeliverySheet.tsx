import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { groupIN, parseAmount } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { productById, VEHICLES } from '../../store/catalog';
import { stockOf } from '../../store/selectors';
import { deliveredOf, useStore } from '../../store/store';
import { Vehicle } from '../../store/types';
import { type } from '../../theme/tokens';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';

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
  if (!sale) return <Text style={type.body}>ऑर्डर नहीं मिला · Order not found</Text>;
  const p = productById(sale.productId);
  const drivers = data.drivers.filter((d) => d.active !== false);

  return (
    <>
      <Text style={type.bodySemi}>{`${sale.customer} · ${p.nameHi}`}</Text>
      <Text style={type.small}>{`ऑर्डर ${groupIN(sale.qty)} · भेजा ${groupIN(deliveredOf(sale))} · बाकी ${groupIN(left)} · स्टॉक ${groupIN(stockOf(data, sale.productId))}`}</Text>
      <TextField label={`इस बार · This load (${p.unit})`} value={qty} onChangeText={setQty} numeric />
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
        disabled={submit.busy}
        onPress={async () => {
          const ok = await submit.run(() =>
            addDelivery({ saleId, qty: Math.round(parseAmount(qty)), vehicle, trips: Math.max(1, Math.round(parseAmount(trips)) || 1), driverId: driverId || undefined }),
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
});
