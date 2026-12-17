import React, { useState } from 'react';
import { useSubmit } from '../../lib/useSubmit';
import { useStore } from '../../store/store';
import { TextField } from '../Fields';
import { Button, ErrorNote } from '../ui';

export function PartnerSheet({
  partnerId,
  onSaved,
  onDone,
}: {
  partnerId: string;
  onSaved?: () => void;
  onDone: () => void;
}) {
  const { data, renamePartner } = useStore();
  const partner = data.partners.find((p) => p.id === partnerId);
  const [name, setName] = useState(partner?.nameHi ?? '');
  const [error, setError] = useState('');
  const submit = useSubmit();

  const save = async () => {
    if (!name.trim()) return setError('नाम लिखें · Enter a name');
    setError('');
    if (await submit.run(() => renamePartner(partnerId, name.trim()))) {
      onSaved?.();
      onDone();
    }
  };

  return (
    <>
      <TextField
        label={`नाम · Name (${partner?.roleHi ?? ''})`}
        value={name}
        onChangeText={setName}
        autoFocus
      />
      <ErrorNote message={error || submit.error} />
      <Button hi="सेव करें" en="Save" onPress={save} disabled={submit.busy} />
    </>
  );
}
