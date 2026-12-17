// An ordered load arrived: date, how much actually came, truck and driver → into stock. Or cancel it.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { parseAmount, rupee } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { BUILTIN_MATERIALS, cancelOps, commitMaterials, Purchase, qtyText, receiveOps, todayISO, UNIT_TEXT, useMaterials } from '../../store/materials';
import { TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';
import { colors, type } from '../../theme/tokens';

export function ReceiveSheet({ purchase: p, onDone }: { purchase: Purchase; onDone: () => void }) {
  const bi = useBi();
  const { member } = useAuth();
  const { materials } = useMaterials();
  const m = materials.find((x) => x.id === p.materialId) ?? BUILTIN_MATERIALS[0];
  const submit = useSubmit();
  const [day, setDay] = useState(todayISO());
  const [qty, setQty] = useState(String(p.baseQty));
  const [truckNo, setTruckNo] = useState(p.truckNo ?? '');
  const [driverName, setDriverName] = useState(p.driverName ?? '');
  const [driverPhone, setDriverPhone] = useState(p.driverPhone ?? '');
  const [err, setErr] = useState<Record<string, string | undefined>>({});
  const base = UNIT_TEXT[m.unit];

  const save = async () => {
    const q = parseAmount(qty);
    const e = {
      qty: q > 0 ? undefined : 'मात्रा लिखें · Enter the quantity',
      day: /^\d{4}-\d{2}-\d{2}$/.test(day) ? undefined : 'तारीख YYYY-MM-DD · Date as YYYY-MM-DD',
    };
    setErr(e);
    if (e.qty || e.day) return;
    if (await submit.run(() => commitMaterials(receiveOps(p, { deliveredOn: day, deliveredQty: q, truckNo, driverName, driverPhone }, member?.name ?? '')))) onDone();
  };
  const cancel = async () => {
    if (await submit.run(() => commitMaterials(cancelOps(p, member?.name ?? '')))) onDone();
  };

  return (
    <>
      <View style={styles.box}>
        <Text style={type.bodyBold}>{`${bi(m.nameHi, m.nameEn)}${p.size ? ` · ${p.size}` : ''}`}</Text>
        <Text style={type.small}>{`${qtyText(p.qty)} ${bi(UNIT_TEXT[p.unit].hi, UNIT_TEXT[p.unit].en)} × ${rupee(p.rate)} = ${rupee(p.total)}`}</Text>
        <Text style={type.small}>{`${p.supplier} · ${bi('ऑर्डर', 'ordered')} ${p.orderedOn}`}</Text>
      </View>
      <TextField label="कब आया · Delivered on (YYYY-MM-DD)" value={day} onChangeText={setDay} error={err.day} maxLength={10} />
      <TextField label={`कितना आया · Quantity received (${base.en})`} value={qty} onChangeText={setQty} keyboardType="decimal-pad" error={err.qty} hint={bi('कम आया हो तो सही मात्रा लिखें', 'If less came, write what actually came')} />
      <TextField label="ट्रक नंबर · Truck number" value={truckNo} onChangeText={setTruckNo} placeholder="UP70 AB 1234" maxLength={16} />
      <TextField label="ड्राइवर का नाम · Driver name" value={driverName} onChangeText={setDriverName} maxLength={40} />
      <TextField label="ड्राइवर फ़ोन · Driver phone (optional)" value={driverPhone} onChangeText={setDriverPhone} keyboardType="phone-pad" maxLength={15} />
      <ErrorNote message={submit.error} />
      <Button hi="आ गया, स्टॉक में जोड़ें" en="Delivered, add to stock" onPress={save} disabled={submit.busy} />
      <Button hi="ऑर्डर रद्द करें" en="Cancel this order" variant="secondary" onPress={cancel} disabled={submit.busy} style={styles.cancel} />
    </>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.sage, borderRadius: 12, padding: 12, gap: 2, marginBottom: 12 },
  cancel: { marginTop: 10 },
});
