// Admin: add a raw material that is not in the built-in list (name, unit, sizes, low level).
import React, { useState } from 'react';
import { backend } from '../../lib/backend';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { bumpMaterials, Material, MatUnit, UNIT_TEXT, useMaterials } from '../../store/materials';
import { ChoiceRow, TextField } from '../Fields';
import { Button, ErrorNote } from '../ui';
import { parseAmount } from '../../lib/format';

export function MaterialSheet({ onDone }: { onDone: () => void }) {
  const bi = useBi();
  const { custom, materials } = useMaterials();
  const submit = useSubmit();
  const [nameHi, setNameHi] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [unit, setUnit] = useState<MatUnit>('ton');
  const [sizes, setSizes] = useState('');
  const [lowAt, setLowAt] = useState('');
  const [err, setErr] = useState('');

  const save = async () => {
    if (!nameEn.trim() && !nameHi.trim()) return setErr('नाम लिखें · Enter a name');
    const id = `m-${(nameEn || nameHi).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20) || Date.now().toString(36)}`;
    if (materials.some((m) => m.id === id)) return setErr('यह पहले से है · Already in the list');
    const m: Material = {
      id,
      nameHi: nameHi.trim() || nameEn.trim(),
      nameEn: nameEn.trim() || nameHi.trim(),
      unit,
      lowAt: parseAmount(lowAt),
      icon: 'package',
      ...(sizes.trim() ? { sizes: sizes.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12) } : {}),
    };
    const list = [...custom.map(({ custom: _c, photoId: _p, ...rest }) => rest), m];
    if (await submit.run(() => backend.commit([{ kind: 'set', col: 'meta', id: 'materials', data: { list }, merge: true }]))) {
      bumpMaterials();
      onDone();
    }
  };

  return (
    <>
      <TextField label="नाम (हिंदी) · Name in Hindi" value={nameHi} onChangeText={setNameHi} maxLength={40} />
      <TextField label="नाम (English) · Name in English" value={nameEn} onChangeText={setNameEn} maxLength={40} />
      <ChoiceRow label="स्टॉक किसमें · Stock unit" value={unit} onChange={setUnit} options={(Object.keys(UNIT_TEXT) as MatUnit[]).map((u) => ({ id: u, label: bi(UNIT_TEXT[u].hi, UNIT_TEXT[u].en) }))} />
      <TextField label="साइज़ (कॉमा से) · Sizes, comma separated (optional)" value={sizes} onChangeText={setSizes} placeholder="10 mm, 20 mm" maxLength={120} />
      <TextField label="कम स्टॉक कब · Low stock below" value={lowAt} onChangeText={setLowAt} keyboardType="decimal-pad" />
      <ErrorNote message={err || submit.error} />
      <Button hi="सामान जोड़ें" en="Add material" onPress={save} disabled={submit.busy} />
    </>
  );
}
