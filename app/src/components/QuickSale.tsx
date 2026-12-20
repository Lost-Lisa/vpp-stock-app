// Quick sale straight from a bag: name + phone, pieces from this bag, paid now; the place is saved for the sales map.
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { groupIN, parseAmount, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { Bag, baggedBy, useBags } from '../store/bags';
import { useBillActions, useBilling } from '../store/billing';
import { colourById, groupOf, productById, visibleGroups } from '../store/catalog';
import { computeTotal } from '../store/selectors';
import { useStore } from '../store/store';
import { colors, type } from '../theme/tokens';
import { SelectField, TextField } from './Fields';
import { Text } from './Text';
import { Button, Chip, ErrorNote } from './ui';

type Geo = { lat: number; lon: number };

export function useHere(want = true) {
  const can = want && Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.geolocation;
  const [geo, setGeo] = useState<Geo | null | undefined>(can ? undefined : null);
  useEffect(() => {
    if (!can) return;
    navigator.geolocation.getCurrentPosition(
      (p) => setGeo({ lat: Math.round(p.coords.latitude * 1e5) / 1e5, lon: Math.round(p.coords.longitude * 1e5) / 1e5 }),
      () => setGeo(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  }, [can]);
  return geo;
}

export function QuickSale({ bag, bags, productId, onDone }: { bag?: Bag; bags: Bag[]; productId?: string; onDone?: () => void }) {
  const bi = useBi();
  const router = useRouter();
  const { data } = useStore();
  const { settings } = useBilling();
  const { createBill } = useBillActions();
  const submit = useSubmit();
  const geo = useHere();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [qty, setQty] = useState(bag ? String(bag.qty) : '');
  const [paid, setPaid] = useState(true);
  const pid = bag ? bag.productId! : productId!;
  const p = productById(pid);
  const rate = data.prices.prices[pid] ?? p.defaultRate;
  const inBags = bag ? 0 : baggedBy(bags)[pid] ?? 0;
  // loose = stock not sitting in a bag (bag counts stay right)
  const max = bag ? bag.qty : Math.max(0, (data.totals.stock[pid] ?? 0) - inBags);
  const n = Math.min(max, Math.round(parseAmount(qty)));
  const total = computeTotal(pid, n, rate);
  return (
    <View style={styles.form}>
      <TextField label="नाम · Name" value={name} onChangeText={setName} maxLength={60} />
      <TextField label="मोबाइल · Phone" value={phone} onChangeText={(t) => setPhone(t.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad" />
      <TextField label={bag ? `पीस · Pieces (बैग में ${bag.qty})` : `पीस · Pieces (खुले ${groupIN(max)}${inBags ? ` · बैग में ${groupIN(inBags)}` : ''})`} value={qty} onChangeText={setQty} numeric hint={`${rupee(total)} · ${bi('GST सहित', 'GST incl.')}`} />
      <View style={styles.row}>
        <Chip tone={paid ? 'ok' : 'neutral'} selected={paid} label={bi('पैसा मिल गया', 'Paid now')} onPress={() => setPaid(true)} />
        <Chip tone={!paid ? 'ok' : 'neutral'} selected={!paid} label={bi('उधार', 'On credit')} onPress={() => setPaid(false)} />
      </View>
      <Text style={[type.small, { color: geo ? colors.success : colors.mutedForeground }]}>
        {geo === undefined ? bi('जगह ढूँढ रहे हैं…', 'Finding location…') : geo ? bi(`📍 जगह सेव होगी (${geo.lat}, ${geo.lon})`, `📍 Location saved with the sale (${geo.lat}, ${geo.lon})`) : bi('जगह नहीं मिली (बिना जगह सेव होगा)', 'No location (saved without it)')}
      </Text>
      {rate <= 0 ? <Text style={[type.small, { color: colors.destructive }]}>{bi('इस माल का रेट तय नहीं (रेट पेज पर डालें)', 'No price set for this product (set it on Prices)')}</Text> : null}
      <ErrorNote message={submit.error} />
      <Button
        hi={`बेचें ${groupIN(n)} पीस`}
        en={`Sell ${groupIN(n)} pcs`}
        disabled={submit.busy || !settings || n <= 0 || !name.trim() || rate <= 0}
        onPress={() =>
          submit.run(async () => {
            const id = await createBill(
              {
                type: 'b2c',
                customer: name,
                phone,
                lines: [{ productId: pid, qty: n, rate, picks: bag ? [{ bag, take: n, whole: n === bag.qty }] : [], loose: bag ? 0 : n }],
                deliveryFee: 0,
                received: paid ? Math.round(total) : 0,
                vehicle: 'self',
                trips: 1,
                gstRate: settings!.gstRate,
                geo: geo ?? undefined,
              },
              settings!,
              bags,
            );
            onDone?.();
            router.push({ pathname: '/invoice', params: { id } });
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' },
  flex: { flex: 1, minWidth: 0 },
  colour: { alignItems: 'center', gap: 2, minWidth: 72, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  colourOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.muted },
  swatch: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: 'rgba(0,0,0,0.15)' },
});

/** Home → Quick sale: loose pieces straight from stock (no bag). Pick group, colour, pieces, name. */
export function QuickSaleSheet({ onDone }: { onDone: () => void }) {
  const { data } = useStore();
  const { bags } = useBags();
  const groups = visibleGroups();
  const [pid, setPid] = useState(groups[0]?.products[0]?.id ?? '');
  const gid = pid ? groupOf(pid).id : '';
  const colours = groups.find((g) => g.group.id === gid)?.products ?? [];
  return (
    <View style={styles.form}>
      <SelectField
        label="माल का ग्रुप · Product group"
        value={gid}
        onChange={(g) => {
          const first = groups.find((x) => x.group.id === g)?.products[0];
          if (first) setPid(first.id);
        }}
        options={groups.map(({ group: g }) => ({ value: g.id, label: `${g.nameHi} · ${g.nameEn}` }))}
      />
      <View style={styles.row}>
        {colours.map((p) => (
          <Pressable key={p.id} onPress={() => setPid(p.id)} accessibilityRole="button" accessibilityLabel={p.nameEn} style={[styles.colour, p.id === pid && styles.colourOn]}>
            <View style={[styles.swatch, { backgroundColor: colourById(p.colour)?.hex ?? colors.faint }]} />
            <Text style={type.small}>{colourById(p.colour)?.en ?? p.nameEn}</Text>
            <Text style={[type.chip, { color: colors.mutedForeground }]}>{groupIN(Math.max(0, (data.totals.stock[p.id] ?? 0) - (baggedBy(bags ?? [])[p.id] ?? 0)))}</Text>
          </Pressable>
        ))}
      </View>
      {pid ? <QuickSale key={pid} bags={bags ?? []} productId={pid} onDone={onDone} /> : null}
    </View>
  );
}
