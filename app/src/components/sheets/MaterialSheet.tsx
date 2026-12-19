// Admin: add a raw material, or edit one (built-in or added): names, group, quality grades, low level, hide.
// Edits are kept apart (meta/materials.edits) so built-in materials can be renamed or hidden too.
import React, { useState } from 'react';
import { backend } from '../../lib/backend';
import { parseAmount } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { bumpMaterials, groupOfMaterial, MAT_GROUPS, MatGroup, Material, MaterialEdit, MatUnit, QUALITIES, UNIT_TEXT, useMaterials } from '../../store/materials';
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
  const oldSizes = (material?.sizes ?? []).filter((s) => !QUALITIES.includes(s));
  const [sizes, setSizes] = useState(oldSizes.join(', '));
  const [quality, setQuality] = useState(!!material?.sizes?.some((s) => QUALITIES.includes(s)));
  const [lowAt, setLowAt] = useState(material ? String(material.lowAt) : '');
  const [err, setErr] = useState('');

  const sizeList = () => {
    const own = sizes.split(',').map((s) => s.trim()).filter(Boolean);
    return [...(quality ? QUALITIES : []), ...own].slice(0, 12);
  };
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
    if (material) return saveEdit({ nameHi: hi, nameEn: en, group, lowAt: parseAmount(lowAt), sizes: sizeList() });
    const id = `m-${en.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || Date.now().toString(36)}`;
    if (materials.some((m) => m.id === id)) return setErr('यह पहले से है · Already in the list');
    const s = sizeList();
    const m: Material = { id, nameHi: hi, nameEn: en, unit, lowAt: parseAmount(lowAt), icon: 'package', group, ...(s.length ? { sizes: s } : {}) };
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
      <ChoiceRow
        label="क्वालिटी · Quality grades (own stock each)"
        value={quality ? 'yes' : 'no'}
        onChange={(v) => setQuality(v === 'yes')}
        options={[
          { id: 'no', label: bi('नहीं', 'No') },
          { id: 'yes', label: 'Virgin / Medium / Low' },
        ]}
      />
      <TextField label="साइज़ / रंग (कॉमा से) · Sizes or colours, comma separated" value={sizes} onChangeText={setSizes} placeholder="Red, Blue" maxLength={120} />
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
    </>
  );
}
