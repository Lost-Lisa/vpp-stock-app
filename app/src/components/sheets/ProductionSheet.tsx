import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { groupIN, parseAmount, timeLabel } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { colourById, groupOf, halfLabel, PRODUCTS, productById, REJECT_REASONS, visibleGroups } from '../../store/catalog';
import { producers, stockOf } from '../../store/selectors';
import { halfOf, StockKind, useNow, useStore } from '../../store/store';
import { ProductId, RejectReason } from '../../store/types';
import { colors, radius, type } from '../../theme/tokens';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { Button, ErrorNote, Label } from '../ui';
import { ProductionUse } from '../ProductionUse';
import { prodUseOps, UsePlan } from '../../store/recipes';
import { bumpMaterials, todayISO } from '../../store/materials';
import { useMachines } from '../../store/machines';

const MODES: { id: StockKind; label: string; perm: 'production' | 'stockAdd' }[] = [
  { id: 'production', label: 'उत्पादन · Production', perm: 'production' },
  { id: 'stock-add', label: 'स्टॉक जोड़ें · Add stock', perm: 'stockAdd' },
  { id: 'rejection', label: 'रिजेक्ट · Reject', perm: 'production' },
];

/** Production, add stock, or reject. Stock can never be edited down any other way. */
export function ProductionSheet({ onDone, mode, productId: fixed }: { onDone: () => void; mode?: StockKind; productId?: ProductId }) {
  const { data, addStock, data: { meta } } = useStore();
  const { can, member } = useAuth();
  const now = useNow();
  const allowed = MODES.filter((m) => (m.id === 'rejection' ? can('production') || can('stockAdd') : can(m.perm)));
  const [kind, setKind] = useState<StockKind>(mode && allowed.some((m) => m.id === mode) ? mode : (allowed[0]?.id ?? 'production'));
  const [productId, setProductId] = useState<ProductId>(fixed ?? PRODUCTS[0]?.id ?? '');
  const { active } = useMachines();
  const [machineId, setMachineId] = useState<string>(() => {
    try {
      return localStorage.getItem('vpp-machine') ?? '';
    } catch {
      return '';
    }
  });
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState<RejectReason>('breakage');
  const [forUid, setForUid] = useState(member?.id ?? '');
  const [note, setNote] = useState('');
  const [plan, setPlan] = useState<UsePlan | null>(null);
  const [error, setError] = useState('');
  const submit = useSubmit();

  const amount = Math.round(parseAmount(qty));
  const onHand = stockOf(data, productId);
  const half = halfOf(now, meta?.halfCutoffHour);
  const people = producers(data);

  if (!allowed.length)
    return <Text style={type.body}>आपको स्टॉक बदलने की अनुमति नहीं · You can’t change stock</Text>;

  const save = async () => {
    if (amount <= 0) return setError('मात्रा लिखें · Enter a quantity');
    if (kind === 'rejection' && amount > onHand)
      return setError(`स्टॉक में सिर्फ़ ${groupIN(onHand)} हैं · Only ${groupIN(onHand)} in stock`);
    const p = kind === 'production' ? plan : null;
    const product = productById(productId);
    const extra = p ? (mid: string, s: Record<string, unknown>) => prodUseOps(s, mid, { id: productId, name: `${product.nameHi} · ${product.nameEn}` }, amount, p) : undefined;
    if (await submit.run(() => addStock({ productId, qty: amount, kind, reason, forUid: kind === 'production' ? forUid : undefined, note, extra, machine: kind === 'production' ? active.find((x) => x.id === machineId) : undefined }))) {
      if (p) bumpMaterials();
      onDone();
    }
  };

  return (
    <>
      {allowed.length > 1 ? <ChoiceRow value={kind} onChange={setKind} options={allowed.map((m) => ({ id: m.id, label: m.label }))} /> : null}
      {fixed ? (
        <Text style={type.bodySemi}>{`${productById(fixed).nameHi} · ${productById(fixed).nameEn}`}</Text>
      ) : (
        <>
          <SelectField
            label="माल का ग्रुप · Product group"
            value={groupOf(productId).id}
            onChange={(g) => {
              const first = visibleGroups().find((x) => x.group.id === g)?.products[0];
              if (first) setProductId(first.id);
            }}
            options={visibleGroups().map(({ group: g, products }) => ({ value: g.id, label: `${g.nameHi} · ${g.nameEn}`, sub: `${products.length} रंग · colours` }))}
          />
          <Label>{'रंग · Colour'}</Label>
          <View style={styles.colours}>
            {(visibleGroups().find((x) => x.group.id === groupOf(productId).id)?.products ?? []).map((p) => {
              const c = colourById(p.colour);
              const on = p.id === productId;
              return (
                <Pressable key={p.id} onPress={() => setProductId(p.id)} accessibilityRole="button" accessibilityLabel={p.nameEn} style={[styles.colour, on && styles.colourOn]}>
                  <View style={[styles.swatch, { backgroundColor: c?.hex ?? colors.faint }]} />
                  <Text style={type.small}>{c ? c.en : p.nameEn}</Text>
                  <Text style={[type.chip, { color: colors.mutedForeground }]}>{groupIN(stockOf(data, p.id))}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}
      {kind === 'production' && active.length ? (
        <ChoiceRow
          label="मशीन · Machine"
          value={machineId}
          onChange={(v) => {
            setMachineId(v);
            try {
              localStorage.setItem('vpp-machine', v);
            } catch {}
          }}
          options={active.map((x) => ({ id: x.id, label: x.name }))}
        />
      ) : null}
      <TextField
        label="मात्रा · Quantity"
        value={qty}
        onChangeText={(t) => {
          setQty(t);
          setError('');
        }}
        numeric
        error={error}
        placeholder="5000"
      />
      <Text style={type.small}>{`अभी स्टॉक · On hand: ${groupIN(onHand)}`}</Text>
      {kind === 'rejection' ? (
        <ChoiceRow label="कारण · Reason" value={reason} onChange={setReason} options={REJECT_REASONS} />
      ) : null}
      {kind === 'production' ? (
        <View style={styles.auto}>
          <View style={styles.row}>
            <Label>समय · Time</Label>
            <Text style={type.bodySemi}>{timeLabel(now)}</Text>
          </View>
          <View style={styles.row}>
            <Label>अपने आप · Auto</Label>
            <Text style={type.bodySemi}>{halfLabel(half)}</Text>
          </View>
        </View>
      ) : null}
      {kind === 'production' && can('enterForOthers') && people.length > 1 ? (
        <SelectField
          label="किसने बनाया · Produced by"
          value={forUid}
          onChange={setForUid}
          options={people.map((p) => ({ value: p.id, label: p.id === member?.id ? `${p.name} (आप)` : p.name }))}
        />
      ) : null}
      {kind === 'production' ? <ProductionUse productId={productId} qty={amount} onPlan={setPlan} /> : null}
      <Text style={type.small}>{`दर्ज करने वाले · Entered by: ${member?.name ?? ''}`}</Text>
      <TextField label="टिप्पणी · Note (optional)" value={note} onChangeText={setNote} />
      <ErrorNote message={submit.error} />
      <Button hi="सेव करें" en="Save" onPress={save} disabled={submit.busy} />
    </>
  );
}

const styles = StyleSheet.create({
  colours: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  colour: { alignItems: 'center', gap: 2, minWidth: 72, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  colourOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.muted },
  swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' },
  auto: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, gap: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
