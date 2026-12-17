import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { rupee } from '../../lib/format';
import { useSubmit } from '../../lib/useSubmit';
import { useAuth } from '../../store/auth';
import { useStore } from '../../store/store';
import { Customer } from '../../store/types';
import { type } from '../../theme/tokens';
import { TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';

export function CustomerSheet({ customer, onDone }: { customer: Customer; onDone: () => void }) {
  const { saveCustomer } = useStore();
  const { can } = useAuth();
  const editable = can('sales') || can('payments');
  const [phone, setPhone] = useState(customer.phone ?? '');
  const [address, setAddress] = useState(customer.address ?? '');
  const submit = useSubmit();
  const due = customer.due ?? customer.sold - customer.paid;
  return (
    <>
      <Text style={type.bodyBold}>{customer.name}</Text>
      <View style={styles.row}>
        <Text style={type.small}>{`कुल ${rupee(customer.sold ?? 0)} · मिला ${rupee(customer.paid ?? 0)}`}</Text>
        <Text style={type.bodyBold}>{`बकाया ${rupee(Math.max(0, due))}`}</Text>
      </View>
      <TextField label="मोबाइल · Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" editable={editable} />
      <TextField label="पता · Address" value={address} onChangeText={setAddress} multiline maxLength={50} hint={`${address.length}/50`} editable={editable} />
      {customer.phone ? <Button variant="secondary" hi="कॉल करें" en={`Call ${customer.phone}`} onPress={() => Linking.openURL(`tel:${customer.phone}`)} /> : null}
      <ErrorNote message={submit.error} />
      {editable ? (
        <Button hi="सेव करें" en="Save" disabled={submit.busy} onPress={async () => (await submit.run(() => saveCustomer(customer.id, { phone, address }))) && onDone()} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' } });
