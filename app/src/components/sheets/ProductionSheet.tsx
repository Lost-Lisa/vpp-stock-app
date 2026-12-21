import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../Text';
import { groupIN, parseAmount, timeLabel } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { halfLabel, PRODUCTS, productById, REJECT_REASONS } from '../../store/catalog';
import { producers, stockOf } from '../../store/selectors';
import { halfOf, StockKind, useNow, useStore } from '../../store/store';
import { ProductId, RejectReason } from '../../store/types';
import { colors, radius, type } from '../../theme/tokens';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { Button, Chip, ErrorNote, Label } from '../ui';
import { useRouter } from 'expo-router';
import { VIVID } from '../../theme/design';
import { ProductionUse } from '../ProductionUse';
import { ProductPicker } from '../ProductPicker';
import { prodUseOps, recipesFor, UsePlan, useRecipes } from '../../store/recipes';
import { flagOp, FlagKind, useStockRules } from '../../store/flags';
import { bumpMaterials, stockKey, todayISO, useMaterials } from '../../store/materials';
import { useMachines } from '../../store/machines';

const MODES: { id: StockKind; label: string; perm: 'production' | 'stockAdd' }[] = [
  { id: 'production', label: 'उत्पादन · Production', perm: 'production' },
  { id: 'stock-add', label: 'स्टॉक जोड़ें · Add stock', perm: 'stockAdd' },
  { id: 'rejection', label: 'रिजेक्ट · Reject', perm: 'production' },
];

/** Production, add stock, or reject. Stock can never be edited down any other way. */
export function ProductionSheet({ onDone, mode, productId: fixed }: { onDone: () => void; mode?: StockKind; productId?: ProductId }) {
  const router = useRouter();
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
  const { blockNegative } = useStockRules();
  const { materials, stock: matStock } = useMaterials();
  const hasRecipe = recipesFor(useRecipes(), productId).length > 0;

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
    // raw material comes first: with "Block negative stock" on, no production without enough material;
    // with it off, it saves but is flagged with the person's name
    const flags: { kind: FlagKind; text: string }[] = [];
    if (kind === 'production') {
      const short = (p?.lines ?? []).filter((l) => (matStock?.[stockKey(l.materialId, l.size)] ?? 0) < l.qty - 1e-9);
      const shortText = short.map((l) => `${materials.find((m) => m.id === l.materialId)?.nameEn ?? l.materialId}${l.size ? ` ${l.size}` : ''} need ${Math.round(l.qty * 100) / 100}, have ${Math.round((matStock?.[stockKey(l.materialId, l.size)] ?? 0) * 100) / 100}`).join('; ');
      if (blockNegative && !p)
        return setError(hasRecipe ? 'कच्चा माल घटाना ज़रूरी है · Raw material must be used (Block negative stock is on)' : 'पहले इस उत्पाद का कच्चा माल अनुपात बनाएँ · Set the raw material for this product first (More → Raw material per product)');
      if (blockNegative && short.length) return setError(`कच्चा माल कम है · Not enough raw material: ${shortText}`);
      if (!p) flags.push({ kind: 'noMaterial', text: `${product.nameEn} ${amount} pcs made without using raw material` });
      if (short.length) flags.push({ kind: 'negMaterial', text: `${product.nameEn} ${amount} pcs: raw material went below zero (${shortText})` });
    }
    const extra =
      p || flags.length
        ? (mid: string, s: Record<string, unknown>) => [
            ...(p ? prodUseOps(s, mid, { id: productId, name: `${product.nameHi} · ${product.nameEn}` }, amount, p) : []),
            ...flags.map((f) => flagOp(s, f.kind, f.text, { col: 'movements', id: mid })),
          ]
        : undefined;
    if (await submit.run(() => addStock({ productId, qty: amount, kind, reason, forUid: kind === 'production' ? forUid : undefined, note, extra, machine: kind === 'production' ? active.find((x) => x.id === machineId) : undefined }))) {
      if (p) bumpMaterials();
      onDone();
    }
  };

  return (
    <>
      {allowed.length > 1 ? <ChoiceRow value={kind} onChange={setKind} options={allowed.map((m) => ({ id: m.id, label: m.label }))} /> : null}
      {kind === 'production' && !VIVID ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Chip tone="ok" selected label="✓ अपना स्टॉक · Own stock" />
          <Chip
            tone="neutral"
            label="जॉब: पार्टी का माल → · Job: vendor →"
            onPress={() => {
              onDone();
              router.push('/jobs');
            }}
          />
        </View>
      ) : null}
      {fixed ? (
        <Text style={type.bodySemi}>{`${productById(fixed).nameHi} · ${productById(fixed).nameEn}`}</Text>
      ) : (
        <ProductPicker value={productId} onChange={setProductId} stock={(id) => stockOf(data, id)} />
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
      <ErrorNote message={submit.error || error} />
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
