// Raw material screen: material that belongs to parties (job work / trials), stock per party, and moves.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { parseAmount } from '../lib/format';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { PARTY_MOVES, PartyMoveKind, usePartyMaterial } from '../store/partyMaterial';
import { colors, type } from '../theme/tokens';
import { ChoiceRow, TextField } from './Fields';
import { Text } from './Text';
import { Button, Card, Chip, ErrorNote, SectionHeader, SkeletonCard } from './ui';

export function PartyMaterial({ canWrite }: { canWrite: boolean }) {
  const bi = useBi();
  const { moves, stocks, add } = usePartyMaterial(true);
  const submit = useSubmit();
  const [form, setForm] = useState<{ party: string; material: string; kind: PartyMoveKind; qty: string; unit: string; challan: string; note: string } | null>(null);
  const [log, setLog] = useState(false);
  if (!stocks || !moves) return <SkeletonCard lines={3} />;
  const open = (party = '', material = '', kind: PartyMoveKind = 'in', unit = 'kg') => setForm({ party, material, kind, qty: '', unit, challan: '', note: '' });
  return (
    <>
      <SectionHeader hi="पार्टी का माल (हमारा नहीं)" en="Party material (not ours)" />
      <Text style={[type.small, styles.note]}>{bi('जॉब वर्क / ट्रायल के लिए पार्टी का दिया माल। हमारे स्टॉक में नहीं जुड़ता।', 'Material a party gave us for job work or trials. Kept apart from our own stock.')}</Text>
      {canWrite ? (
        <View style={styles.chips}>
          <Chip tone="ok" label={bi('+ पार्टी से माल आया', '+ Received from a party')} onPress={() => open()} />
          {moves.length ? <Chip label={log ? bi('रजिस्टर छिपाएँ', 'Hide register') : bi('रजिस्टर देखें', 'Show register')} onPress={() => setLog((x) => !x)} /> : null}
        </View>
      ) : null}
      {form ? (
        <Card style={styles.gap}>
          <ChoiceRow label="क्या हुआ · What happened" value={form.kind} onChange={(k) => setForm({ ...form, kind: k })} options={PARTY_MOVES.map((m) => ({ id: m.id, label: bi(m.hi, m.en) }))} />
          <TextField label="पार्टी · Party / vendor" value={form.party} onChangeText={(v) => setForm({ ...form, party: v })} maxLength={60} />
          <TextField label="माल · Material (e.g. PP granules · Natural)" value={form.material} onChangeText={(v) => setForm({ ...form, material: v })} maxLength={80} />
          <View style={styles.two}>
            <View style={styles.flex}><TextField label="मात्रा · Qty" value={form.qty} onChangeText={(v) => setForm({ ...form, qty: v })} numeric /></View>
            <View style={styles.flex}><ChoiceRow label="इकाई · Unit" value={form.unit} onChange={(v) => setForm({ ...form, unit: v })} options={['kg', 'pcs', 'bag'].map((u) => ({ id: u, label: u }))} /></View>
          </View>
          <TextField label="चालान नंबर · Challan no." value={form.challan} onChangeText={(v) => setForm({ ...form, challan: v })} maxLength={30} />
          <TextField label="टिप्पणी · Note" value={form.note} onChangeText={(v) => setForm({ ...form, note: v })} maxLength={120} />
          <ErrorNote message={submit.error} />
          <View style={styles.chips}>
            <Button
              hi="सेव करें"
              en="Save"
              disabled={submit.busy || !form.party.trim() || !form.material.trim() || parseAmount(form.qty) <= 0}
              onPress={async () => {
                if (await submit.run(() => add({ party: form.party, material: form.material, kind: form.kind, qty: parseAmount(form.qty), unit: form.unit, challan: form.challan.trim() || undefined, note: form.note.trim() || undefined }))) setForm(null);
              }}
            />
            <Button variant="secondary" hi="रद्द" en="Cancel" onPress={() => setForm(null)} />
          </View>
        </Card>
      ) : null}
      {!stocks.length ? (
        <Card style={styles.gap}><Text style={type.small}>{bi('अभी किसी पार्टी का माल नहीं', 'No party material yet')}</Text></Card>
      ) : (
        stocks.map((s) => (
          <Card key={s.party} flush style={styles.gap}>
            <Text style={[type.bodySemi, styles.pad]}>{s.party}</Text>
            {s.lines.map((l) => (
              <View key={l.material + l.unit} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={type.body} numberOfLines={1}>{l.material}</Text>
                  <Text style={type.small}>{bi(`कुल आया ${l.inQty} ${l.unit}`, `received ${l.inQty} ${l.unit} in all`)}</Text>
                </View>
                <Text style={[type.num, l.qty < 0 && { color: colors.destructive }]}>{`${l.qty} ${l.unit}`}</Text>
                {canWrite ? <Chip label={bi('लगा / वापस', 'Use / return')} onPress={() => open(s.party, l.material, 'used', l.unit)} /> : null}
              </View>
            ))}
          </Card>
        ))
      )}
      {log ? (
        <Card flush style={styles.gap}>
          {moves.slice(0, 40).map((m) => {
            const k = PARTY_MOVES.find((x) => x.id === m.kind);
            return (
              <View key={m.id} style={styles.row}>
                <View style={styles.flex}>
                  <Text style={type.body} numberOfLines={1}>{`${m.party} · ${m.material}`}</Text>
                  <Text style={type.small}>{[new Date(m.at).toLocaleDateString('en-IN'), k ? bi(k.hi, k.en) : m.kind, m.challan && `challan ${m.challan}`, m.trialId && 'trial', m.byName, m.note].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text style={type.num}>{`${k?.sign === -1 ? '−' : '+'}${m.qty} ${m.unit}`}</Text>
              </View>
            );
          })}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 10 },
  note: { marginBottom: 8 },
  pad: { paddingHorizontal: 16, paddingTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  two: { flexDirection: 'row', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
});
