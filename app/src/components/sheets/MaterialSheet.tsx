// Admin: add a raw material, or edit one (built-in or added): names, group, quality grades, low level, hide.
// Edits are kept apart (meta/materials.edits) so built-in materials can be renamed or hidden too.
import React, { useState } from 'react';
import { backend } from '../../lib/backend';
import { parseAmount } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { bumpMaterials, groupOfMaterial, MAT_GROUPS, MatGroup, Material, MaterialEdit, MatType, MatUnit, QUALITIES, typesOf, UNIT_TEXT, useMaterials, withVariants } from '../../store/materials';
import { StyleSheet, View } from 'react-native';
import { colors } from '../../theme/tokens';
import { type } from '../../theme/tokens';
import { Text } from '../Text';
import { ChoiceRow, TextField } from '../Fields';
import { Button, ErrorNote } from '../ui';

export function MaterialSheet({ material, onDone }: { material?: Material; onDone: () => void }) {
  const bi = useBi();
  const { custom, materials, edits } = useMaterials();
  const submit = useSubmit();
  const [nameHi, setNameHi] = useState(material?.nameHi ?? '');
  const [nameEn, setNameEn] = useState(material?.nameEn ?? '');
  const [unit, setUnit] = useState<MatUnit>(material?.unit ?? 'kg');
  const [group, setGroup] = useState<MatGroup>(material ? groupOfMaterial(material) : 'granules');
  const [sizes, setSizes] = useState((material?.rawSizes ?? []).join(', '));
  const [rows, setRows] = useState<{ key: string; name: string; colours: string; sizes: string }[]>(() =>
    (material ? typesOf(material) : []).map((t, i) => ({ key: `t${i}`, name: t.name, colours: (t.colours ?? []).join(', '), sizes: (t.sizes ?? []).join(', ') })),
  );
  const setRow = (key: string, patch: Partial<{ name: string; colours: string; sizes: string }>) => setRows((rs) => rs.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  const addTypes = (names: string[]) =>
    setRows((rs) => [...rs, ...names.filter((n) => !rs.some((x) => x.name === n)).map((name, i) => ({ key: `n${Date.now()}${i}`, name, colours: rs[0]?.colours ?? colours, sizes: rs[0]?.sizes ?? sizes }))]);
  const [colours, setColours] = useState((material?.colours ?? []).join(', '));
  const [lowAt, setLowAt] = useState(material ? String(material.lowAt) : '');
  const [err, setErr] = useState('');
  const [sureDel, setSureDel] = useState(false);
  /** added materials leave the list; built-in ones are marked deleted (stock lines and history keep their name) */
  const remove = async () => {
    if (!material) return;
    const nextEdits = { ...edits, [material.id]: { ...edits[material.id], hidden: true, deleted: true } };
    const data = material.custom
      ? { list: custom.filter((m) => m.id !== material.id).map(({ custom: _c, photoId: _p, ...rest }) => rest), edits: nextEdits }
      : { edits: nextEdits };
    if (await write(data)) done();
  };

  const sizeList = () => {
    return split(sizes);
  };
  const split = (t: string) => [...new Set(t.split(',').map((s) => s.trim()).filter(Boolean))].slice(0, 12);
  const typeList = (): MatType[] =>
    rows.filter((x) => x.name.trim()).map((x) => ({ name: x.name.trim(), ...(split(x.colours).length ? { colours: split(x.colours) } : {}), ...(split(x.sizes).length ? { sizes: split(x.sizes) } : {}) }));
  const variantFields = () => (typeList().length ? { types: typeList(), qualities: [], colours: [], sizes: [] } : { types: [], qualities: [], colours: split(colours), sizes: sizeList() });
  const preview = withVariants({ id: 'x', nameHi: '', nameEn: '', unit, lowAt: 0, icon: '', ...variantFields() }).sizes ?? [];
  const write = (data: Record<string, unknown>) => submit.run(() => backend.commit([{ kind: 'set', col: 'meta', id: 'materials', data, merge: true }]));
  const done = () => {
    bumpMaterials();
    onDone();
  };

  const saveEdit = async (patch: MaterialEdit) => {
    if (!material) return;
    const next = { ...edits, [material.id]: { ...edits[material.id], ...patch } };
    if (await write({ edits: next })) done();
  };

  const save = async () => {
    if (!nameEn.trim() && !nameHi.trim()) return setErr('नाम लिखें · Enter a name');
    const hi = nameHi.trim() || nameEn.trim();
    const en = nameEn.trim() || nameHi.trim();
    if (material) return saveEdit({ nameHi: hi, nameEn: en, group, lowAt: parseAmount(lowAt), ...variantFields() });
    const id = `m-${en.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || Date.now().toString(36)}`;
    if (materials.some((m) => m.id === id)) return setErr('यह पहले से है · Already in the list');
    const m: Material = { id, nameHi: hi, nameEn: en, unit, lowAt: parseAmount(lowAt), icon: 'package', group, ...variantFields() };
    const list = [...custom.map(({ custom: _c, photoId: _p, ...rest }) => rest), m];
    if (await write({ list })) done();
  };

  return (
    <>
      <TextField label="नाम (हिंदी) · Name in Hindi" value={nameHi} onChangeText={setNameHi} maxLength={40} />
      <TextField label="नाम (English) · Name in English" value={nameEn} onChangeText={setNameEn} maxLength={40} />
      <ChoiceRow label="ग्रुप · Group" value={group} onChange={setGroup} options={MAT_GROUPS.map((g) => ({ id: g.id, label: bi(g.hi, g.en) }))} />
      {material ? null : (
        <ChoiceRow label="स्टॉक किसमें · Stock unit" value={unit} onChange={setUnit} options={(Object.keys(UNIT_TEXT) as MatUnit[]).map((u) => ({ id: u, label: bi(UNIT_TEXT[u].hi, UNIT_TEXT[u].en) }))} />
      )}
      <Text style={type.bodySemi}>{bi('टाइप (हर टाइप के अपने रंग / साइज़)', 'Types (each with its own colours / sizes)')}</Text>
      {rows.map((x) => (
        <View key={x.key} style={styles.typeBox}>
          <View style={styles.typeHead}>
            <View style={styles.flex}>
              <TextField label="टाइप · Type" value={x.name} onChangeText={(v) => setRow(x.key, { name: v })} placeholder="Virgin" maxLength={30} />
            </View>
            <Button variant="secondary" hi="हटाएँ" en="Remove" onPress={() => setRows((rs) => rs.filter((y) => y.key !== x.key))} />
          </View>
          <TextField label="रंग (कॉमा से) · Colours, comma separated" value={x.colours} onChangeText={(v) => setRow(x.key, { colours: v })} placeholder="Red, Blue, Natural" maxLength={160} />
          <TextField label="साइज़ / ग्रेड (कॉमा से) · Sizes / grades, comma separated" value={x.sizes} onChangeText={(v) => setRow(x.key, { sizes: v })} placeholder="3 mm, High" maxLength={120} />
        </View>
      ))}
      <View style={styles.typeHead}>
        <Button variant="secondary" hi="+ टाइप" en="+ Add type" onPress={() => setRows((rs) => [...rs, { key: `n${Date.now()}`, name: '', colours: '', sizes: '' }])} style={styles.flex} />
        {!rows.length ? <Button variant="secondary" hi="+ Virgin, Medium, Low" en="+ Virgin, Medium, Low" onPress={() => addTypes(QUALITIES)} style={styles.flex} /> : null}
      </View>
      {!rows.length ? (
        <>
          <TextField label="रंग · Colours (बिना टाइप)" value={colours} onChangeText={setColours} placeholder="Red, Blue" maxLength={160} />
          <TextField label="साइज़ · Sizes (बिना टाइप)" value={sizes} onChangeText={setSizes} placeholder="3 mm, 5 mm" maxLength={120} />
        </>
      ) : null}
      {preview.length ? (
        <Text style={type.small}>{bi(`स्टॉक लाइनें (${preview.length}): `, `Stock lines (${preview.length}): `) + preview.slice(0, 6).map((v) => `${nameEn || nameHi} · ${v}`).join(' | ') + (preview.length > 6 ? ' …' : '')}</Text>
      ) : null}
      <TextField label="कम स्टॉक कब · Low stock below" value={lowAt} onChangeText={setLowAt} keyboardType="decimal-pad" />
      <ErrorNote message={err || submit.error} />
      <Button hi={material ? 'सेव करें' : 'सामान जोड़ें'} en={material ? 'Save' : 'Add material'} onPress={save} disabled={submit.busy} />
      {material ? (
        <Button
          variant="secondary"
          hi={material.hidden ? 'फिर से दिखाएँ' : 'छिपाएँ (इस्तेमाल नहीं होता)'}
          en={material.hidden ? 'Show again' : 'Hide (not used any more)'}
          onPress={() => saveEdit({ hidden: !material.hidden })}
          disabled={submit.busy}
        />
      ) : null}
      {material ? (
        <Button
          variant={sureDel ? 'danger' : 'secondary'}
          hi={sureDel ? 'पक्का? हमेशा के लिए हटाएँ' : 'सामान हटाएँ'}
          en={sureDel ? 'Sure? Delete for good' : 'Delete material'}
          onPress={() => (sureDel ? remove() : setSureDel(true))}
          disabled={submit.busy}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  typeBox: { gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border },
  typeHead: { flexDirection: 'row', gap: 8, alignItems: 'flex-end' },
});
