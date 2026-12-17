import React, { useState } from 'react';
import { useSubmit } from '../../lib/useSubmit';
import { useStore } from '../../store/store';
import { Driver } from '../../store/types';
import { ChoiceRow, TextField } from '../Fields';
import { Button, ErrorNote } from '../ui';

export function DriverSheet({ driver, onDone }: { driver?: Driver; onDone: () => void }) {
  const { saveDriver } = useStore();
  const [name, setName] = useState(driver?.name ?? '');
  const [phone, setPhone] = useState(driver?.phone ?? '');
  const [vehicleNo, setVehicleNo] = useState(driver?.vehicleNo ?? '');
  const [active, setActive] = useState(driver?.active !== false);
  const [error, setError] = useState('');
  const submit = useSubmit();
  return (
    <>
      <TextField label="नाम · Name" value={name} onChangeText={setName} />
      <TextField label="मोबाइल · Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98XXXXXXXX" />
      <TextField label="गाड़ी नंबर · Vehicle no. (optional)" value={vehicleNo} onChangeText={setVehicleNo} placeholder="UP70 AB 1234" />
      {driver ? (
        <ChoiceRow
          label="स्थिति · Status"
          value={active ? 'on' : 'off'}
          onChange={(v) => setActive(v === 'on')}
          options={[
            { id: 'on', label: 'चालू · Active' },
            { id: 'off', label: 'बंद · Inactive' },
          ]}
        />
      ) : null}
      <ErrorNote message={error || submit.error} />
      <Button
        hi="सेव करें"
        en="Save"
        disabled={submit.busy}
        onPress={async () => {
          if (!name.trim()) return setError('नाम लिखें · Enter a name');
          if (phone.replace(/\D/g, '').length < 10) return setError('10 अंक का नंबर · Enter a 10-digit phone');
          if (await submit.run(() => saveDriver({ id: driver?.id, name, phone, vehicleNo, active }))) onDone();
        }}
      />
    </>
  );
}
