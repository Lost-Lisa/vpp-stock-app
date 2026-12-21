// New raw-material purchase: what, size, how much, rate, supplier; ordered now or already delivered
// (then truck number + driver, and it goes straight into stock).
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { parseAmount, rupee } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { commitMaterials, MatUnit, purchaseOps, qtyText, todayISO, UNIT_TEXT, useMaterials, usePurchases, useStamp } from '../../store/materials';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { Text } from '../Text';
import { VariantPicker } from '../VariantPicker';
import { Button, ErrorNote } from '../ui';
import { colors, type } from '../../theme/tokens';
import { useAuth } from '../../store/auth';

export function PurchaseSheet({ materialId, qty: qtyIn, onDone }: { materialId?: string; qty?: number; onDone: () => void }) {
  const bi = useBi();
  const { materials } = useMaterials();
  const { recent } = usePurchases(true);
  const stamp = useStamp();
  const { can } = useAuth();
  const submit = useSubmit();
  const [mid, setMid] = useState(materialId ?? 'pp');
  const m = materials.find((x) => x.id === mid) ?? materials[0];
  const [size, setSize] = useState('');
  const [unit, setUnit] = useState<MatUnit>(m.unit);
  const [qty, setQty] = useState(qtyIn ? String(Math.ceil(qtyIn)) : '');
  const [rate, setRate] = useState('');
  const [supplier, setSupplier] = useState('');
  const [supplierPhone, setSupplierPhone] = useState('');
  const [status, setStatus] = useState<'ordered' | 'delivered'>('ordered');
  const [day, setDay] = useState(todayISO());
  const [truckNo, setTruckNo] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});

  const units: MatUnit[] = [m.unit, ...(m.buyUnits ?? []).map((u) => u.unit)];
  const pickMaterial = (id: string) => {
    setMid(id);
    const nm = materials.find((x) => x.id === id);
    setUnit(nm?.unit ?? 'ton');
    setSize('');
    // last rate paid for this material, as a starting point
    const last = recent?.find((p) => p.materialId === id);
    setRate(last ? String(last.rate) : '');
    if (last && !supplier) setSupplier(last.supplier);
  };

  // refill from a low-stock notification: last supplier and rate for that material, once purchases load
  const [filled, setFilled] = useState(false);
  if (!filled && materialId && recent) {
    setFilled(true);
    const last = recent.find((p) => p.materialId === materialId);
    if (last) {
      setRate(String(last.rate));
      setSupplier(last.supplier);
      if (last.supplierPhone) setSupplierPhone(last.supplierPhone);
    }
  }

  const suppliers = useMemo(() => {
    const seen = new Map<string, string>();
    for (const p of recent ?? []) if (p.supplier && !seen.has(p.supplier.toLowerCase())) seen.set(p.supplier.toLowerCase(), p.supplier);
    return [...seen.values()];
  }, [recent]);

  const q = parseAmount(qty);
  const r = parseAmount(rate);
  const unitWord = bi(UNIT_TEXT[unit].hi, UNIT_TEXT[unit].en);

  const save = async () => {
    const e: Record<string, string | undefined> = {};
    if (!(q > 0)) e.qty = 'मात्रा लिखें · Enter the quantity';
    if (m.sizes?.length && !m.sizes.includes(size)) e.size = 'टाइप / रंग / साइज़ चुनें · Pick the type, colour and size';
    if (!supplier.trim()) e.supplier = 'सप्लायर का नाम · Enter the supplier';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) e.day = 'तारीख YYYY-MM-DD · Date as YYYY-MM-DD';
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    const ops = purchaseOps(stamp(), { approved: can('approve') || can('apStock'), material: m, size: size || undefined, qty: q, unit, rate: r, supplier, supplierPhone, delivered: status === 'delivered', orderedOn: day, truckNo, driverName, driverPhone, note });
    if (await submit.run(() => commitMaterials(ops))) onDone();
  };

  return (
    <>
      <SelectField label="सामान · Material" value={mid} onChange={pickMaterial} options={materials.filter((m) => !m.hidden && !m.deleted).map((x) => ({ value: x.id, label: bi(x.nameHi, x.nameEn) }))} />
      <VariantPicker material={m} value={size} onChange={setSize} />
      {errors.size ? <Text style={styles.err}>{errors.size}</Text> : null}
      {units.length > 1 ? <ChoiceRow label="किसमें खरीदा · Bought in" value={unit} onChange={setUnit} options={units.map((u) => ({ id: u, label: bi(UNIT_TEXT[u].hi, UNIT_TEXT[u].en) }))} /> : null}
      <TextField label={`मात्रा · Quantity (${UNIT_TEXT[unit].en})`} value={qty} onChangeText={setQty} keyboardType="decimal-pad" error={errors.qty} placeholder={unit === 'bag' ? '200' : unit === 'L' ? '500' : '25'} />
      <TextField label={`रेट · Rate (₹ per ${UNIT_TEXT[unit].en})`} value={rate} onChangeText={setRate} keyboardType="decimal-pad" placeholder={unit === 'bag' ? '380' : ''} />
      {q > 0 && r > 0 ? (
        <View style={styles.total}>
          <Text style={type.small}>{bi('कुल', 'Total')}</Text>
          <Text style={type.midNum}>{rupee(Math.round(q * r))}</Text>
          <Text style={type.small}>{`${qtyText(q)} ${unitWord} × ${rupee(r)}`}</Text>
        </View>
      ) : null}
      <SelectField label="सप्लायर · Supplier" value={supplier} onChange={setSupplier} options={suppliers.map((s) => ({ value: s, label: s }))} newPlaceholder="नया सप्लायर · New supplier name" error={errors.supplier} />
      <TextField label="सप्लायर फ़ोन · Supplier phone (optional)" value={supplierPhone} onChangeText={setSupplierPhone} keyboardType="phone-pad" maxLength={15} />
      <ChoiceRow
        label="स्थिति · Status"
        value={status}
        onChange={setStatus}
        options={[
          { id: 'ordered', label: bi('ऑर्डर किया', 'Ordered') },
          { id: 'delivered', label: bi('आ गया', 'Delivered') },
        ]}
      />
      <TextField label={status === 'delivered' ? 'कब आया · Delivered on (YYYY-MM-DD)' : 'ऑर्डर की तारीख · Ordered on (YYYY-MM-DD)'} value={day} onChangeText={setDay} error={errors.day} maxLength={10} />
      <TextField label="ट्रक नंबर · Truck number" value={truckNo} onChangeText={setTruckNo} placeholder="UP70 AB 1234" maxLength={16} hint={status === 'ordered' ? bi('पता हो तो अभी, वरना माल आने पर', 'Now if known, or when it arrives') : undefined} />
      <TextField label="ड्राइवर का नाम · Driver name" value={driverName} onChangeText={setDriverName} maxLength={40} />
      <TextField label="ड्राइवर फ़ोन · Driver phone (optional)" value={driverPhone} onChangeText={setDriverPhone} keyboardType="phone-pad" maxLength={15} />
      <TextField label="टिप्पणी · Note (optional)" value={note} onChangeText={setNote} maxLength={120} />
      <ErrorNote message={submit.error} />
      <Button hi={status === 'delivered' ? 'सेव करें, स्टॉक में जोड़ें' : 'ऑर्डर सेव करें'} en={status === 'delivered' ? 'Save and add to stock' : 'Save order'} onPress={save} disabled={submit.busy} />
    </>
  );
}

const styles = StyleSheet.create({
  total: { backgroundColor: colors.sage, borderRadius: 12, padding: 12, gap: 2, marginBottom: 12 },
  err: { color: colors.destructive, fontSize: 13, marginTop: -6, marginBottom: 8 },
});
