// Admin: correct what a production entry used. Raise a line → more comes out of stock; lower it →
// the difference goes back into stock. "Give all back" reverses the whole entry. Every change is
// written as its own stock entry and listed in the record's history.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { parseAmount, rupee } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { commitMaterials, qtyText, round3, UNIT_TEXT, useMaterialRates, useMaterials, useStamp } from '../../store/materials';
import { ProdUse, prodUseEditOps, rupee2, runningCost, UseLine } from '../../store/recipes';
import { colors, radius, type } from '../../theme/tokens';
import { TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';
import { useSeePrices } from '../../store/money';

export function ProdUseSheet({ use: p, onDone }: { use: ProdUse; onDone: () => void }) {
  const bi = useBi();
  const { isAdmin, member } = useAuth();
  const { materials } = useMaterials();
  const seeCost = useSeePrices();
  const current = useMaterialRates(seeCost);
  const stamp = useStamp();
  const submit = useSubmit();
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(p.lines.map((l) => [`${l.materialId}|${l.size ?? ''}`, String(l.qty)])));
  const [err, setErr] = useState('');

  const next: UseLine[] = p.lines.map((l) => ({ ...l, qty: round3(parseAmount(vals[`${l.materialId}|${l.size ?? ''}`] ?? '0')) }));
  const rates = { ...current, ...(p.rates ?? {}) };
  const cost = runningCost(p.lines, rates, { labourCost: p.labourCost, otherCost: p.otherCost });

  const save = async (reverse: boolean) => {
    const ops = prodUseEditOps(stamp(), p, next, member?.name ?? '', materials, bi, reverse);
    if (!ops.length) return setErr(bi('कुछ नहीं बदला', 'Nothing changed'));
    setErr('');
    if (await submit.run(() => commitMaterials(ops))) onDone();
  };

  return (
    <>
      <View style={styles.box}>
        <Text style={type.bodyBold}>{`${p.productName} · ${qtyText(p.qty)}`}</Text>
        <Text style={type.small}>{[p.recipeName, p.at.slice(0, 10), p.byName].filter(Boolean).join(' · ')}</Text>
        {p.labour ? <Text style={type.small}>{bi(`मज़दूर ${p.labour}`, `Labour ${p.labour}`)}</Text> : null}
        {seeCost ? <Text style={type.small}>{bi(`ख़र्च ${rupee(cost.total)} · ${rupee2(cost.total / Math.max(1, p.qty))} प्रति पीस`, `Cost ${rupee(cost.total)} · ${rupee2(cost.total / Math.max(1, p.qty))} per piece`)}</Text> : null}
        {p.reversed ? <Text style={[type.small, styles.warn]}>{bi('पूरा माल स्टॉक में वापस किया गया', 'All material was given back to stock')}</Text> : null}
      </View>

      {p.lines.length === 0 ? <Text style={type.small}>{bi('कोई माल नहीं', 'No material on this entry')}</Text> : null}
      {p.lines.map((l) => {
        const m = materials.find((x) => x.id === l.materialId);
        const k = `${l.materialId}|${l.size ?? ''}`;
        const d = round3(parseAmount(vals[k] ?? '0') - l.qty);
        const u = m ? UNIT_TEXT[m.unit] : UNIT_TEXT.kg;
        return (
          <TextField
            key={k}
            label={`${m ? bi(m.nameHi, m.nameEn) : l.materialId}${l.size ? ` ${l.size}` : ''} (${u.en})`}
            value={vals[k] ?? ''}
            onChangeText={(t) => setVals((v) => ({ ...v, [k]: t }))}
            keyboardType="decimal-pad"
            editable={isAdmin}
            hint={d ? (d > 0 ? bi(`+${qtyText(d)} ${u.hi} और स्टॉक से जाएगा`, `+${qtyText(d)} ${u.en} more out of stock`) : bi(`${qtyText(-d)} ${u.hi} स्टॉक में वापस`, `${qtyText(-d)} ${u.en} back into stock`)) : undefined}
          />
        );
      })}

      {p.edits?.length ? (
        <View style={styles.hist}>
          <Text style={type.bodyBold}>{bi('बदलाव का इतिहास', 'Change history')}</Text>
          {p.edits.map((e, i) => (
            <Text key={i} style={type.small}>{`${e.at.slice(0, 16).replace('T', ' ')} · ${e.byName}: ${e.changes}`}</Text>
          ))}
        </View>
      ) : null}

      <ErrorNote message={err || submit.error} />
      {isAdmin ? (
        <>
          <Button hi="बदलाव सेव करें" en="Save correction" onPress={() => save(false)} disabled={submit.busy || !p.lines.length} />
          {!p.reversed && p.lines.length ? <Button variant="secondary" hi="सारा माल स्टॉक में वापस" en="Give all back to stock" onPress={() => save(true)} disabled={submit.busy} style={styles.gap} /> : null}
        </>
      ) : (
        <Text style={type.small}>{bi('सिर्फ़ एडमिन बदल सकते हैं', 'Only an admin can correct this')}</Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.sage, borderRadius: radius.md, padding: 12, gap: 2, marginBottom: 12 },
  hist: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12, gap: 4, marginVertical: 10 },
  warn: { color: colors.destructive },
  gap: { marginTop: 10 },
});
