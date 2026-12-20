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

export default function MachinesScreen() {
  const bi = useBi();
  const { isAdmin } = useAuth();
  const { machines, save } = useMachines();
  const submit = useSubmit();
  const [name, setName] = useState('');
  const [names, setNames] = useState<Record<string, string>>({});
  return (
    <Screen header={<ScreenHeader back eyebrow="मशीन · Machines" title={bi('मशीनें', 'Machines')} subtitle={bi('उत्पादन जोड़ते समय मशीन चुनें; रिपोर्ट में हर मशीन का काम', 'Pick the machine when adding production; reports show output per machine')} />}>
      {!machines ? (
        <SkeletonCard lines={3} style={styles.gap} />
      ) : (
        <Card style={styles.gap}>
          {!machines.length ? <EmptyNote hi="अभी कोई मशीन नहीं" en="No machines yet" /> : null}
          {machines.map((m) => (
            <View key={m.id} style={styles.row}>
              <View style={styles.flex}>
                {isAdmin ? (
                  <TextField label={m.active ? bi('चालू', 'In use') : bi('बंद', 'Retired')} value={names[m.id] ?? m.name} onChangeText={(v) => setNames((x) => ({ ...x, [m.id]: v }))} maxLength={40} />
                ) : (
                  <Text style={type.bodySemi}>{m.name}</Text>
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
          {isAdmin && Object.keys(names).length ? (
            <Button
              hi="नाम सेव करें"
              en="Save names"
              disabled={submit.busy}
              onPress={() => submit.run(async () => { await save(machines.map((x) => ({ ...x, name: (names[x.id] ?? x.name).trim() || x.name }))); setNames({}); })}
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
});
