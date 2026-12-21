// Admin: the machines production is made on (name, retire). Picked when adding production.
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { TextField } from '../components/Fields';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, ErrorNote, SkeletonCard } from '../components/ui';
import { newId } from '../lib/format';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { useAuth } from '../store/auth';
import { useMachines } from '../store/machines';
import { type } from '../theme/tokens';
import { useSeePrices } from '../store/money';
import { useStockRules } from '../store/flags';
import { Toggle } from '../components/Toggle';

export default function MachinesScreen() {
  const money = useSeePrices();
  const bi = useBi();
  const { isAdmin } = useAuth();
  const { machines, save } = useMachines();
  const rules = useStockRules();
  const submit = useSubmit();
  const [name, setName] = useState('');
  const [edits, setEdits] = useState<Record<string, { name?: string; tonnage?: string; rate?: string }>>({});
  const setE = (id: string, k: 'name' | 'tonnage' | 'rate', v: string) => setEdits((x) => ({ ...x, [id]: { ...x[id], [k]: v } }));
  return (
    <Screen header={<ScreenHeader back eyebrow="मशीन · Machines" title={bi('मशीनें', 'Machines')} subtitle={bi('उत्पादन और ट्रायल के लिए मशीनें; टन और ट्रायल रेट', 'Machines for production and trials; tonnage and trial rate')} />}>
      {isAdmin ? (
        <Card style={styles.gap}>
          <Toggle
            label={bi('माइनस स्टॉक रोकें (माल और कच्चा माल)', 'Block negative stock (goods and raw material)')}
            on={rules.blockNegative}
            onChange={(v) => void submit.run(() => rules.setBlockNegative(v))}
          />
          <Text style={type.small}>
            {rules.blockNegative
              ? bi('चालू: कच्चा माल न हो तो उत्पादन नहीं होगा', 'On: production cannot be saved without enough raw material')
              : bi('बंद: कमी में भी सेव होगा, पर नाम के साथ फ़्लैग बनेगा', 'Off: it saves anyway, but a flag records who did it')}
          </Text>
          <Toggle
            label={bi('एक ही UTR दोबारा न लें', 'Block duplicate UTR / reference')}
            on={rules.blockDupUtr}
            onChange={(v) => void submit.run(() => rules.setBlockDupUtr(v))}
          />
          <Text style={type.small}>
            {rules.blockDupUtr
              ? bi('चालू: पहले इस्तेमाल हुआ UTR सेव नहीं होगा', 'On: a reference already used (any customer or supplier) cannot be saved')
              : bi('बंद: सेव होगा, पर Finance की मंज़ूरी और फ़्लैग के साथ', 'Off: it saves, waits for Finance and is flagged')}
          </Text>
        </Card>
      ) : null}
      {!machines ? (
        <SkeletonCard lines={3} style={styles.gap} />
      ) : (
        <Card style={styles.gap}>
          {!machines.length ? <EmptyNote hi="अभी कोई मशीन नहीं" en="No machines yet" /> : null}
          {machines.map((m) => (
            <View key={m.id} style={styles.row}>
              <View style={styles.flex}>
                {isAdmin ? (
                  <>
                    <TextField label={m.active ? bi('चालू', 'In use') : bi('बंद', 'Retired')} value={edits[m.id]?.name ?? m.name} onChangeText={(v) => setE(m.id, 'name', v)} maxLength={40} />
                    <View style={styles.row2}>
                      <View style={styles.flex}>
                        <TextField label="टन · Tonnage" value={edits[m.id]?.tonnage ?? (m.tonnage ? String(m.tonnage) : '')} onChangeText={(v) => setE(m.id, 'tonnage', v.replace(/\D/g, ''))} numeric />
                      </View>
                      <View style={styles.flex}>
                        <TextField label="ट्रायल ₹/घंटा · Trial ₹/hour" value={edits[m.id]?.rate ?? (m.ratePerHour ? String(m.ratePerHour) : '')} onChangeText={(v) => setE(m.id, 'rate', v.replace(/[^\d.]/g, ''))} numeric />
                      </View>
                    </View>
                  </>
                ) : (
                  <Text style={type.bodySemi}>{`${m.name}${m.tonnage ? ` · ${m.tonnage} T` : ''}${m.ratePerHour && money ? ` · ₹${m.ratePerHour}/h` : ''}`}</Text>
                )}
              </View>
              {isAdmin ? (
                <Chip
                  tone={m.active ? 'neutral' : 'ok'}
                  label={m.active ? bi('बंद करें', 'Retire') : bi('चालू करें', 'Use again')}
                  onPress={() => submit.run(() => save(machines.map((x) => (x.id === m.id ? { ...x, active: !x.active } : x))))}
                />
              ) : null}
            </View>
          ))}
          {isAdmin && Object.keys(edits).length ? (
            <Button
              hi="बदलाव सेव करें"
              en="Save changes"
              disabled={submit.busy}
              onPress={() => submit.run(async () => { await save(machines.map((x) => {
                const e = edits[x.id];
                if (!e) return x;
                const n = (v: string | undefined, old?: number) => (v === undefined ? old : Number(v) > 0 ? Number(v) : undefined);
                const next = { ...x, name: (e.name ?? x.name).trim() || x.name, tonnage: n(e.tonnage, x.tonnage), ratePerHour: n(e.rate, x.ratePerHour) };
                if (next.tonnage === undefined) delete next.tonnage;
                if (next.ratePerHour === undefined) delete next.ratePerHour;
                return next;
              })); setEdits({}); })}
            />
          ) : null}
          {isAdmin ? (
            <View style={[styles.row, styles.gap]}>
              <View style={styles.flex}>
                <TextField label="नई मशीन · New machine" value={name} onChangeText={setName} placeholder="Machine 1 / 250 ton" maxLength={40} />
              </View>
              <Button
                hi="जोड़ें"
                en="Add"
                disabled={submit.busy || !name.trim()}
                onPress={() => submit.run(async () => { await save([...machines, { id: newId().slice(0, 8), name: name.trim(), active: true }]); setName(''); })}
              />
            </View>
          ) : null}
          <ErrorNote message={submit.error} />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: 12 },
  flex: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 8 },
  row2: { flexDirection: 'row', gap: 10 },
});
