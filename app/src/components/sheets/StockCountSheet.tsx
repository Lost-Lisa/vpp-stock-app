// Stock check: count what is on the floor. The difference is flagged (who counted, system vs counted).
// An approver's count also corrects the stock (add or reject the difference); anyone else's count waits as a flag
// for an approver to look at and correct.
import React, { useState } from 'react';
import { View } from 'react-native';
import { groupIN, parseAmount } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { PRODUCTS } from '../../store/catalog';
import { flagOp } from '../../store/flags';
import { stockOf } from '../../store/selectors';
import { useStamp } from '../../store/materials';
import { useStore } from '../../store/store';
import { backend } from '../../lib/backend';
import { colors, type } from '../../theme/tokens';
import { SelectField, TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';

export function StockCountSheet({ productId: fixed, onDone }: { productId?: string; onDone: () => void }) {
  const bi = useBi();
  const { data, addStock } = useStore();
  const { can, isAdmin } = useAuth();
  const stamp = useStamp();
  const submit = useSubmit();
  const [productId, setProductId] = useState(fixed ?? PRODUCTS[0]?.id ?? '');
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const system = stockOf(data, productId);
  const n = Math.round(parseAmount(counted));
  const diff = counted.trim() ? n - system : 0;
  const fixer = isAdmin || can('approve') || can('apProduction');
  const name = PRODUCTS.find((p) => p.id === productId)?.nameEn ?? productId;

  const save = () =>
    submit.run(async () => {
      if (!counted.trim()) throw new Error('गिनती लिखें · Enter the count');
      const text = `${name}: counted ${groupIN(n)}, system ${groupIN(system)} (${diff > 0 ? '+' : ''}${groupIN(diff)})${note.trim() ? ` · ${note.trim()}` : ''}`.slice(0, 300);
      if (!diff) return;
      if (fixer) {
        const memo = `Stock check: ${text}`.slice(0, 200);
        await addStock({
          productId,
          qty: Math.abs(diff),
          kind: diff > 0 ? 'stock-add' : 'rejection',
          reason: 'other',
          note: memo,
          extra: (id, s) => [flagOp(s, 'stockCheck', `${text} · corrected`, { col: 'movements', id })],
        });
      } else await backend.commit([flagOp(stamp(), 'stockCheck', `${text} · waiting for an approver to correct`)]);
    });

  return (
    <View style={{ gap: 12 }}>
      {fixed ? null : <SelectField label={bi('उत्पाद', 'Product')} value={productId} onChange={setProductId} options={PRODUCTS.map((p) => ({ value: p.id, label: p.nameEn, sub: `${groupIN(stockOf(data, p.id))} pcs` }))} />}
      <Text style={type.body}>{bi(`सिस्टम में: ${groupIN(system)} पीस`, `System says: ${groupIN(system)} pcs`)}</Text>
      <TextField label={bi('गिने हुए पीस', 'Counted pieces')} value={counted} onChangeText={setCounted} numeric />
      {counted.trim() ? (
        <Text style={[type.bodySemi, { color: diff ? colors.destructive : colors.primary }]}>
          {diff ? bi(`फ़र्क: ${diff > 0 ? '+' : ''}${groupIN(diff)} पीस`, `Difference: ${diff > 0 ? '+' : ''}${groupIN(diff)} pcs`) : bi('सही है, कोई फ़र्क नहीं', 'Matches, no difference')}
        </Text>
      ) : null}
      {diff ? <TextField label={bi('कारण / नोट', 'Reason / note')} value={note} onChangeText={setNote} maxLength={120} /> : null}
      {diff ? <Text style={type.small}>{fixer ? bi('स्टॉक ठीक होगा और फ़्लैग बनेगा', 'Stock will be corrected and a flag recorded') : bi('फ़्लैग बनेगा, मंज़ूरी वाला स्टॉक ठीक करेगा', 'A flag is raised; an approver corrects the stock')}</Text> : null}
      <ErrorNote message={submit.error} />
      <Button hi="सेव करें" en="Save count" disabled={submit.busy} onPress={() => void save().then((ok) => ok && onDone())} />
    </View>
  );
}
