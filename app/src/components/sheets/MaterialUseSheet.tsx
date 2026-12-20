import { VariantPicker } from '../VariantPicker';
// Take raw material out of stock (used in production, vehicle…) or set opening stock.
import React, { useState } from 'react';
import { parseAmount } from '../../lib/format';
import { useBi } from '../../lib/lang';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { AppError } from '../../lib/backend/types';
import { commitMaterials, MaterialMove, moveOps, MoveType, qtyText, stockKey, UNIT_TEXT, useMaterials, useStamp } from '../../store/materials';
import { ChoiceRow, SelectField, TextField } from '../Fields';
import { Button, ErrorNote } from '../ui';

export function MaterialUseSheet({ materialId, mode = 'use', onDone }: { materialId?: string; mode?: MoveType; onDone: () => void }) {
  const bi = useBi();
  const { can } = useAuth();
  const { materials, stock } = useMaterials();
  const stamp = useStamp();
  const submit = useSubmit();
  const [type, setType] = useState<MoveType>(mode);
  const [mid, setMid] = useState(materialId ?? 'cement');
  const m = materials.find((x) => x.id === mid) ?? materials[0];
  const [size, setSize] = useState('');
  const [qty, setQty] = useState('');
  const [purpose, setPurpose] = useState<NonNullable<MaterialMove['purpose']>>('production');
  const [note, setNote] = useState('');
  const [err, setErr] = useState<Record<string, string | undefined>>({});
  const have = stock?.[stockKey(m.id, size || undefined)] ?? 0;
  const u = UNIT_TEXT[m.unit];

  const save = async () => {
    const q = parseAmount(qty);
    const e = {
      qty: q > 0 ? undefined : 'मात्रा लिखें · Enter the quantity',
      size: m.sizes?.length && !m.sizes.includes(size) ? 'टाइप / रंग / साइज़ चुनें · Pick the type, colour and size' : undefined,
    };
    setErr(e);
    if (e.qty || e.size) return;
    const ok = await submit.run(async () => {
      if (type === 'use' && q > have + 1e-9) throw new AppError('stock', `स्टॉक में सिर्फ़ ${qtyText(have)} ${u.hi} · Only ${qtyText(have)} ${u.en} in stock`);
      await commitMaterials(moveOps(stamp(), { material: m, size: size || undefined, type, qty: q, purpose: type === 'use' ? purpose : undefined, note }));
    });
    if (ok) onDone();
  };

  return (
    <>
      {can('materials') ? (
        <ChoiceRow
          label="क्या करना है · What"
          value={type}
          onChange={setType}
          options={[
            { id: 'use', label: bi('इस्तेमाल हुआ', 'Used') },
            { id: 'opening', label: bi('पुराना स्टॉक / सुधार', 'Opening stock / add') },
          ]}
        />
      ) : null}
      <SelectField label="सामान · Material" value={mid} onChange={(v) => (setMid(v), setSize(''))} options={materials.filter((m) => !m.hidden && !m.deleted).map((x) => ({ value: x.id, label: bi(x.nameHi, x.nameEn) }))} />
      <VariantPicker material={m} value={size} onChange={setSize} stock={stock} />
      {err.size ? <ErrorNote message={err.size} /> : null}
      <TextField
        label={`मात्रा · Quantity (${u.en})`}
        value={qty}
        onChangeText={setQty}
        keyboardType="decimal-pad"
        error={err.qty}
        hint={bi(`स्टॉक में ${qtyText(have)} ${u.hi}`, `${qtyText(have)} ${u.en} in stock`)}
      />
      {type === 'use' ? (
        <ChoiceRow
          label="कहाँ लगा · Used for"
          value={purpose}
          onChange={setPurpose}
          options={[
            { id: 'production', label: bi('उत्पादन', 'Production') },
            { id: 'vehicle', label: bi('गाड़ी', 'Vehicle') },
            { id: 'other', label: bi('अन्य', 'Other') },
          ]}
        />
      ) : null}
      <TextField label="टिप्पणी · Note (optional)" value={note} onChangeText={setNote} maxLength={120} />
      <ErrorNote message={submit.error} />
      <Button hi={type === 'use' ? 'स्टॉक से घटाएँ' : 'स्टॉक में जोड़ें'} en={type === 'use' ? 'Take out of stock' : 'Add to stock'} onPress={save} disabled={submit.busy} />
    </>
  );
}
