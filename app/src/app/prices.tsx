import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TextField } from '../components/Fields';
import { ProductPhoto } from '../components/ProductPhoto';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, ErrorNote, Label } from '../components/ui';
import { parseAmount } from '../lib/format';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { PRODUCTS } from '../store/catalog';
import { useStore } from '../store/store';
import { type } from '../theme/tokens';

/** Price list used to fill the rate on every sale. Admin, or people with "Set prices". */
export default function PricesScreen() {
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
});
