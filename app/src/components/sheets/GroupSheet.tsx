// Admin: one group (e.g. Mug 1L) — its names, its quality batches (material, quality, rate) and
// which batch each colour is in. A batch rate is written to every colour of that batch, so
// updating the group's Standard rate updates all its colours except those in another batch.
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { newId, parseAmount } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { batchOf, batchRateOf, colourById, productsInGroup, QUALITIES } from '../../store/catalog';
import { typesOf, useMaterials } from '../../store/materials';
import { useStore } from '../../store/store';
import { Batch, BatchQuality, ProductGroup, ProductId } from '../../store/types';
import { colors, radius, type } from '../../theme/tokens';
import { ChoiceRow, FieldLabel, SelectField, TextField } from '../Fields';
import { Icon } from '../Icon';
import { ColourArt } from '../ProductArt';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';

interface Row extends Batch {
  rate: string;
  mixed: boolean;
}

export function GroupSheet({ group, onDone }: { group: ProductGroup; onDone: () => void }) {
  const bi = useBi();
  const { data, saveGroup, env } = useStore();
  const { materials } = useMaterials();
  const submit = useSubmit();
  const colours = productsInGroup(group.id, true);
  const [nameHi, setNameHi] = useState(group.nameHi);
  const [nameEn, setNameEn] = useState(group.nameEn);
  const [cap, setCap] = useState(group.dailyCapacity ? String(group.dailyCapacity) : '');
  const [bag, setBag] = useState(group.bagSize ? String(group.bagSize) : '');
  const [rows, setRows] = useState<Row[]>(() =>
    group.batches.map((b) => {
      const r = batchRateOf(data.prices.prices, group, b.id);
      return { ...b, rate: r.rate ? String(r.rate) : '', mixed: r.mixed };
    }),
  );
  const [members, setMembers] = useState<Record<ProductId, string>>(() => Object.fromEntries(colours.map((p) => [p.id, batchOf(p).id])));
  const [err, setErr] = useState('');

  const setRow = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const makeStandard = (id: string) => setRows((rs) => rs.map((r) => ({ ...r, standard: r.id === id })));
  const addBatch = () =>
    setRows((rs) => [...rs, { id: `b-${newId().slice(0, 6)}`, name: '', quality: 'standard', materialId: rs[0]?.materialId, rate: '', mixed: false }]);
  const removeBatch = (id: string) => {
    const std = rows.find((r) => r.standard) ?? rows[0];
    setRows((rs) => rs.filter((r) => r.id !== id));
    // its colours go back to the standard batch
    setMembers((m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v === id ? std.id : v])));
  };

  const matOptions = materials.filter((m) => !m.hidden && !m.deleted).map((m) => ({ value: m.id, label: bi(m.nameHi, m.nameEn) }));

  const save = async () => {
    if (!nameHi.trim() && !nameEn.trim()) return setErr(bi('नाम लिखें', 'Enter a name'));
    if (rows.some((r) => !r.name.trim())) return setErr(bi('हर बैच का नाम लिखें', 'Give every batch a name'));
    for (const r of rows) if (r.rate.trim() && !(parseAmount(r.rate) >= 0)) return setErr(bi('रेट सही लिखें', 'Enter a valid rate'));
    setErr('');
    const batches: Batch[] = rows.map(({ rate: _r, mixed: _m, ...b }) => ({
      ...b,
      name: b.name.trim(),
      nameHi: b.nameHi?.trim() || undefined,
      materialSize: undefined,
      materialType: (() => {
        const m = materials.find((x) => x.id === b.materialId);
        return m && b.materialType && typesOf(m).some((t) => t.name === b.materialType) ? b.materialType : undefined;
      })(),
      standard: b.standard || undefined,
    }));
    if (!batches.some((b) => b.standard)) batches[0].standard = true;
    const rates = Object.fromEntries(rows.filter((r) => r.rate.trim()).map((r) => [r.id, parseAmount(r.rate)]));
    const capN = Math.round(parseAmount(cap));
    const bagN = Math.round(parseAmount(bag));
    const g: ProductGroup = { ...group, nameHi: nameHi.trim() || nameEn.trim(), nameEn: nameEn.trim() || nameHi.trim(), batches, dailyCapacity: capN > 0 ? capN : undefined, bagSize: bagN > 0 ? bagN : undefined };
    if (await submit.run(() => saveGroup(g, { rates, members }))) onDone();
  };

  return (
    <>
      {env === 'test' ? <Text style={[type.small, styles.test]}>टेस्ट डेटा: यह बदलाव सिर्फ़ टेस्ट में होगा · Test data: this change stays in test</Text> : null}
      <View style={styles.artRow}>
        {colours.slice(0, 6).map((p) => (
          <ColourArt key={p.id} category={group.category} colour={p.colour} size={44} />
        ))}
      </View>
      <TextField label="समूह का नाम हिंदी में · Group name in Hindi" value={nameHi} onChangeText={setNameHi} maxLength={40} />
      <TextField label="समूह का नाम अंग्रेज़ी में · Group name in English" value={nameEn} onChangeText={setNameEn} maxLength={40} />

      <View style={styles.two}>
        <View style={styles.flex}>
          <TextField label="रोज़ का उत्पादन · Output / working day" value={cap} onChangeText={setCap} numeric hint={bi('सभी रंग मिलाकर; खाली = पिछले 30 दिन का औसत', 'all colours together; empty = last 30 days average')} />
        </View>
        <View style={styles.flex}>
          <TextField label="एक बैग में पीस · Pieces per bag" value={bag} onChangeText={setBag} numeric hint={bi('बैग टैग बनाने के लिए', 'for packing into tagged bags')} />
        </View>
      </View>

      <View style={styles.sectionHead}>
        <Text style={type.bodyBold}>{bi('बैच (क्वालिटी)', 'Batches (quality)')}</Text>
        <Text style={type.small}>{bi('बैच का रेट उसके सभी रंगों पर लगेगा', "A batch's rate is set on all its colours")}</Text>
      </View>
      {rows.map((r) => {
        const mat = materials.find((m) => m.id === r.materialId);
        const count = Object.values(members).filter((v) => v === r.id).length;
        return (
          <View key={r.id} style={[styles.batch, r.standard && styles.batchStd]}>
            <View style={styles.batchTop}>
              <Text style={[type.bodySemi, styles.flex]}>{`${r.name || '—'} · ${bi(`${count} रंग`, `${count} colours`)}`}</Text>
              {r.standard ? (
                <Text style={[type.chip, styles.stdTag]}>{bi('मुख्य बैच', 'Standard batch')}</Text>
              ) : (
                <>
                  <Pressable onPress={() => makeStandard(r.id)} accessibilityRole="button" hitSlop={6}>
                    <Text style={[type.chip, styles.link]}>{bi('मुख्य बनाएँ', 'Make standard')}</Text>
                  </Pressable>
                  <Pressable onPress={() => removeBatch(r.id)} accessibilityRole="button" accessibilityLabel={`Remove ${r.name}`} hitSlop={6}>
                    <Icon name="x" size={18} color={colors.destructive} />
                  </Pressable>
                </>
              )}
            </View>
            <View style={styles.two}>
              <View style={styles.flex}>
                <TextField label="नाम · Name" value={r.name} onChangeText={(t) => setRow(r.id, { name: t })} maxLength={24} />
              </View>
              <View style={styles.rate}>
                <TextField label="रेट ₹ · Rate" value={r.rate} onChangeText={(t) => setRow(r.id, { rate: t, mixed: false })} numeric hint={r.mixed ? bi('रंगों के रेट अलग हैं', 'colours differ') : undefined} />
              </View>
            </View>
            <ChoiceRow label="क्वालिटी · Quality" value={r.quality} options={QUALITIES.map((q) => ({ id: q.id, label: bi(q.hi, q.en) }))} onChange={(q: BatchQuality) => setRow(r.id, { quality: q })} />
            <SelectField label="माल · Material" value={r.materialId ?? ''} options={matOptions} onChange={(v) => setRow(r.id, { materialId: v || undefined, materialSize: undefined, materialType: undefined })} />
            {mat && typesOf(mat).length ? (
              <ChoiceRow
                label="माल का टाइप · Material type (names the batch)"
                value={r.materialType ?? ''}
                options={typesOf(mat).map((t) => ({ id: t.name, label: t.name }))}
                onChange={(v: string) => setRow(r.id, { materialType: v, name: v, nameHi: undefined })}
              />
            ) : null}
            <Text style={type.small}>{bi('रंग बैच में नहीं चुना जाता: हर रंग इस बैच के अंदर अलग उत्पाद है।', 'Colour is not part of the batch: each colour is its own product inside the batch.')}</Text>
          </View>
        );
      })}
      <Button variant="secondary" hi="+ नया बैच" en="Add batch" onPress={addBatch} />

      {rows.length > 1 ? (
        <View style={styles.field}>
          <FieldLabel>{bi('कौन सा रंग किस बैच में', 'Which batch each colour is in')}</FieldLabel>
          {colours.map((p) => {
            const c = colourById(p.colour);
            return (
              <View key={p.id} style={styles.member}>
                <View style={[styles.dot, { backgroundColor: c?.hex ?? colors.faint }]} />
                <Text style={[type.body, styles.memberName]} numberOfLines={1}>{c ? bi(c.hi, c.en) : bi(p.nameHi, p.nameEn)}</Text>
                <View style={styles.flex}>
                  <ChoiceRow value={members[p.id]} options={rows.map((r) => ({ id: r.id, label: r.name || '—' }))} onChange={(v) => setMembers((m) => ({ ...m, [p.id]: v }))} />
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      <ErrorNote message={err || submit.error} />
      <Button hi="सेव करें" en="Save" onPress={save} disabled={submit.busy} />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  test: { color: colors.warning },
  artRow: { flexDirection: 'row', gap: 4, justifyContent: 'center' },
  sectionHead: { gap: 2, marginTop: 4 },
  field: { gap: 8 },
  batch: { gap: 10, padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  batchStd: { borderColor: colors.leaf },
  batchTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stdTag: { color: colors.success, backgroundColor: colors.sage, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, overflow: 'hidden' },
  link: { color: colors.primary, textDecorationLine: 'underline' },
  two: { flexDirection: 'row', gap: 10 },
  rate: { width: 120 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  memberName: { width: 96 },
  dot: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(0,0,0,0.12)' },
});
