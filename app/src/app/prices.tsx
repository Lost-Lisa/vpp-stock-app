import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TextField } from '../components/Fields';
import { ProductPhoto } from '../components/ProductPhoto';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, ErrorNote, FadeIn, Label } from '../components/ui';
import { ColourArt } from '../components/ProductArt';
import { QualityTag } from '../components/QualityTag';
import { useBi } from '../lib/lang';
import { VIVID } from '../theme/design';
import { parseAmount } from '../lib/format';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { batchRateOf, colourById, PRODUCTS, productsInBatch, visibleGroups } from '../store/catalog';
import { useStore } from '../store/store';
import { colors, type } from '../theme/tokens';

/** Price list used to fill the rate on every sale. Admin, or people with "Set prices". */
export default function PricesScreen() {
  return VIVID ? <FlatPrices /> : <BatchPrices />;
}

/**
 * Classic site: one rate per batch of each group. Saving writes that rate on every colour of the
 * batch (so "Mug 1L · Standard" sets the rate of all standard mugs; a Premium batch keeps its own).
 */
function BatchPrices() {
  const bi = useBi();
  const { data, setPrices } = useStore();
  const { can } = useAuth();
  const edit = can('setPrices');
  const groups = visibleGroups();
  const key = (gid: string, bid: string) => `${gid}|${bid}`;
  const [vals, setVals] = useState<Record<string, string>>({});
  const [fee, setFee] = useState('');
  const [saved, setSaved] = useState(false);
  const submit = useSubmit();

  useEffect(() => {
    const v: Record<string, string> = {};
    for (const { group } of visibleGroups())
      for (const b of group.batches) {
        if (!productsInBatch(group, b.id).length) continue;
        const r = batchRateOf(data.prices.prices, group, b.id).rate;
        v[key(group.id, b.id)] = r ? String(r) : '';
      }
    setVals(v);
    setFee(String(data.prices.deliveryFee ?? 0));
  }, [data.prices, data.catalog, data.groups]);

  const save = async () => {
    const prices: Record<string, number> = { ...(data.prices.prices as Record<string, number>) };
    for (const { group } of groups)
      for (const b of group.batches) {
        const k = key(group.id, b.id);
        if (!(k in vals)) continue;
        const r = parseAmount(vals[k]);
        for (const p of productsInBatch(group, b.id, true)) {
          if (r > 0) prices[p.id] = r;
          else delete prices[p.id];
        }
      }
    if (await submit.run(() => setPrices({ prices, deliveryFee: parseAmount(fee) }))) setSaved(true);
  };

  return (
    <Screen header={<ScreenHeader back eyebrow="रेट · Prices" title="रेट सूची" subtitle="हर बैच का एक रेट, उसके सभी रंगों पर · one rate per batch, for all its colours" />}>
      {!edit ? <Label>सिर्फ़ देखने के लिए · View only (admin can allow "Set prices")</Label> : null}
      {groups.map(({ group, products }, gi) => (
        <FadeIn key={group.id} delay={50 * gi}>
          <Card style={styles.gap}>
            <View style={styles.groupHead}>
              <ColourArt category={group.category} colour={products[0]?.colour} size={44} />
              <View style={styles.flex}>
                <Text style={type.h2}>{bi(group.nameHi, group.nameEn)}</Text>
                <Text style={type.small}>{products[0]?.rateUnit === 'per1000' ? 'प्रति 1000 · per 1,000' : 'प्रति नग · per piece'}</Text>
              </View>
            </View>
            {group.batches.map((b) => {
              const ps = productsInBatch(group, b.id);
              if (!ps.length) return null;
              const k = key(group.id, b.id);
              const { mixed } = batchRateOf(data.prices.prices, group, b.id);
              return (
                <View key={b.id} style={styles.batchRow}>
                  <View style={styles.flex}>
                    <QualityTag quality={b.quality} label={b.name} />
                    <View style={styles.dots}>
                      {ps.map((p) => (
                        <View key={p.id} style={[styles.dot, { backgroundColor: colourById(p.colour)?.hex ?? colors.faint }]} />
                      ))}
                      <Text style={type.small}>{bi(`${ps.length} रंग`, `${ps.length} colours`)}</Text>
                    </View>
                    {mixed ? <Text style={[type.small, { color: colors.warning }]}>{bi('रंगों के रेट अभी अलग हैं; सेव करने पर एक होंगे', 'Colours have different rates now; saving sets one rate')}</Text> : null}
                  </View>
                  <View style={styles.input}>
                    <TextField label="₹" value={vals[k] ?? ''} onChangeText={(t) => { setVals((v) => ({ ...v, [k]: t })); setSaved(false); }} numeric editable={edit} />
                  </View>
                </View>
              );
            })}
          </Card>
        </FadeIn>
      ))}
      <Card style={styles.gap}>
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={type.bodySemi}>भाड़ा प्रति खेप</Text>
            <Text style={type.small}>Default delivery fee per load</Text>
          </View>
          <View style={styles.input}>
            <TextField label="₹" value={fee} onChangeText={(t) => { setFee(t); setSaved(false); }} numeric editable={edit} />
          </View>
        </View>
      </Card>
      <ErrorNote message={submit.error} />
      {edit ? <Button hi={saved ? 'सेव हो गया' : 'रेट सेव करें'} en={saved ? 'Saved' : 'Save prices'} style={styles.gap} disabled={submit.busy} onPress={save} /> : null}
    </Screen>
  );
}

/** Vivid site: the original list, one rate per product. */
function FlatPrices() {
  const { data, setPrices } = useStore();
  const { can } = useAuth();
  const edit = can('setPrices');
  const [vals, setVals] = useState<Record<string, string>>({});
  const [fee, setFee] = useState('');
  const [saved, setSaved] = useState(false);
  const submit = useSubmit();

  useEffect(() => {
    setVals(Object.fromEntries(PRODUCTS.map((p) => [p.id, String(data.prices.prices[p.id] ?? p.defaultRate ?? '')])));
    setFee(String(data.prices.deliveryFee ?? 0));
  }, [data.prices]);

  return (
    <Screen header={<ScreenHeader back eyebrow="रेट · Prices" title="रेट सूची" subtitle="बिक्री में रेट अपने आप भरता है · fills the rate on every sale" />}>
      {!edit ? <Label>सिर्फ़ देखने के लिए · View only (admin can allow "Set prices")</Label> : null}
      <Card style={styles.gap}>
        {PRODUCTS.map((p) => (
          <View key={p.id} style={styles.row}>
            <ProductPhoto productId={p.id} width={52} height={40} />
            <View style={styles.flex}>
              <Text style={type.bodySemi}>{p.nameHi}</Text>
              <Text style={type.small}>{`${p.nameEn} · ${p.rateUnit === 'per1000' ? 'प्रति 1000 · per 1,000' : 'प्रति नग · per piece'}`}</Text>
            </View>
            <View style={styles.input}>
              <TextField label="₹" value={vals[p.id] ?? ''} onChangeText={(t) => { setVals((v) => ({ ...v, [p.id]: t })); setSaved(false); }} numeric editable={edit} />
            </View>
          </View>
        ))}
        <View style={styles.row}>
          <View style={styles.flex}>
            <Text style={type.bodySemi}>भाड़ा प्रति खेप</Text>
            <Text style={type.small}>Default delivery fee per load</Text>
          </View>
          <View style={styles.input}>
            <TextField label="₹" value={fee} onChangeText={(t) => { setFee(t); setSaved(false); }} numeric editable={edit} />
          </View>
        </View>
      </Card>
      <ErrorNote message={submit.error} />
      {edit ? (
        <Button
          hi={saved ? 'सेव हो गया' : 'रेट सेव करें'}
          en={saved ? 'Saved' : 'Save prices'}
          style={styles.gap}
          disabled={submit.busy}
          onPress={async () => {
            const prices = Object.fromEntries(Object.entries(vals).map(([k, v]) => [k, parseAmount(v)]).filter(([, v]) => (v as number) > 0));
            if (await submit.run(() => setPrices({ prices, deliveryFee: parseAmount(fee) }))) setSaved(true);
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  input: { width: 120 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 6 },
  batchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  dots: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginTop: 6 },
  dot: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
});
