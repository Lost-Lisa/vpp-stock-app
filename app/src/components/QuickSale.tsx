// Quick sale straight from a bag: name + phone, pieces from this bag, paid now; the place is saved for the sales map.
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { groupIN, parseAmount, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { Bag, bagId, isContainer, parseBagNo, useBags } from '../store/bags';
import { CameraScan } from './CameraScan';
import { useBillActions, useBilling } from '../store/billing';
import { productById } from '../store/catalog';
import { computeTotal } from '../store/selectors';
import { useStore } from '../store/store';
import { colors, type } from '../theme/tokens';
import { TextField } from './Fields';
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

export function QuickSale({ bag, bags, onDone }: { bag: Bag; bags: Bag[]; onDone?: () => void }) {
  const bi = useBi();
  const router = useRouter();
  const { data } = useStore();
  const { settings } = useBilling();
  const { createBill } = useBillActions();
  const submit = useSubmit();
  const geo = useHere();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [qty, setQty] = useState(String(bag.qty));
  const [paid, setPaid] = useState(true);
  const pid = bag.productId!;
  const p = productById(pid);
  const rate = data.prices.prices[pid] ?? p.defaultRate;
  const n = Math.min(bag.qty, Math.round(parseAmount(qty)));
  const total = computeTotal(pid, n, rate);
  return (
    <View style={styles.form}>
      <TextField label="नाम · Name" value={name} onChangeText={setName} maxLength={60} />
      <TextField label="मोबाइल · Phone" value={phone} onChangeText={(t) => setPhone(t.replace(/[^\d+ ]/g, ''))} keyboardType="phone-pad" />
      <TextField label={`पीस · Pieces (बैग में ${bag.qty})`} value={qty} onChangeText={setQty} numeric hint={`${rupee(total)} · ${bi('GST सहित', 'GST incl.')}`} />
      <View style={styles.row}>
        <Chip tone={paid ? 'ok' : 'neutral'} selected={paid} label={bi('पैसा मिल गया', 'Paid now')} onPress={() => setPaid(true)} />
        <Chip tone={!paid ? 'ok' : 'neutral'} selected={!paid} label={bi('उधार', 'On credit')} onPress={() => setPaid(false)} />
      </View>
      <Text style={[type.small, { color: geo ? colors.success : colors.mutedForeground }]}>
        {geo === undefined ? bi('जगह ढूँढ रहे हैं…', 'Finding location…') : geo ? bi(`📍 जगह सेव होगी (${geo.lat}, ${geo.lon})`, `📍 Location saved with the sale (${geo.lat}, ${geo.lon})`) : bi('जगह नहीं मिली (बिना जगह सेव होगा)', 'No location (saved without it)')}
      </Text>
      <ErrorNote message={submit.error} />
      <Button
        hi={`बेचें ${groupIN(n)} पीस`}
        en={`Sell ${groupIN(n)} pcs`}
        disabled={submit.busy || !settings || n <= 0 || !name.trim()}
        onPress={() =>
          submit.run(async () => {
            const id = await createBill(
              {
                type: 'b2c',
                customer: name,
                phone,
                lines: [{ productId: pid, qty: n, rate, picks: [{ bag, take: n, whole: n === bag.qty }], loose: 0 }],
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
  btn: { minWidth: 90 },
});

/** Home → Quick sale: pick the bag (type or scan its number), then the same short form. */
export function QuickSaleSheet({ onDone }: { onDone: () => void }) {
  const bi = useBi();
  const { bags } = useBags();
  const [code, setCode] = useState('');
  const [no, setNo] = useState<number | undefined>(undefined);
  const [scan, setScan] = useState(false);
  const open = (t: string) => setNo(parseBagNo(t) ?? undefined);
  const bag = no !== undefined ? bags?.find((b) => b.no === no) : undefined;
  const ok = bag && bag.status === 'filled' && !isContainer(bag) && !bag.lockedFor && bag.productId;
  const ready = (bags ?? []).filter((b) => b.status === 'filled' && !isContainer(b) && !b.lockedFor && b.productId);
  return (
    <View style={styles.form}>
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField label="बैग नंबर · Bag no." value={code} onChangeText={setCode} onSubmit={() => open(code)} placeholder="008" maxLength={20} />
        </View>
        <Button hi="खोलें" en="Open" onPress={() => open(code)} style={styles.btn} />
      </View>
      {Platform.OS === 'web' ? <Button variant="secondary" hi="कैमरे से स्कैन" en="Scan with camera" onPress={() => setScan(true)} /> : null}
      {scan ? (
        <CameraScan
          onCode={(c) => {
            setScan(false);
            setCode(c);
            open(c);
          }}
          onClose={() => setScan(false)}
        />
      ) : null}
      {no !== undefined && bags && !ok ? (
        <Text style={[type.small, { color: colors.destructive }]}>
          {!bag ? bi('यह बैग नहीं मिला', 'Bag not found') : bag.lockedFor ? bi(`यह बैग ${bag.lockedFor.customer} के लिए रखा है`, `This bag is reserved for ${bag.lockedFor.customer}`) : bi('बैग खाली है', 'This bag is empty')}
        </Text>
      ) : null}
      {!ok && ready.length ? (
        <View style={styles.row}>
          {ready.slice(0, 12).map((b) => (
            <Chip key={b.id} tone="neutral" label={`${bagId(b.no)} · ${productById(b.productId!).nameEn} · ${b.qty}`} onPress={() => { setCode(bagId(b.no)); setNo(b.no); }} />
          ))}
        </View>
      ) : null}
      {ok && bags ? (
        <>
          <Text style={type.bodySemi}>{`${bagId(bag.no)} · ${bi(productById(bag.productId!).nameHi, productById(bag.productId!).nameEn)} · ${groupIN(bag.qty)} pcs`}</Text>
          <QuickSale key={bag.id} bag={bag} bags={bags} onDone={onDone} />
        </>
      ) : null}
    </View>
  );
}
