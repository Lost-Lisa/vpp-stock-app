import React, { useMemo, useState } from 'react';
import { View } from 'react-native';
import { Text } from '../Text';
import { parseAmount, rupee } from '../../lib/format';
import { partnerSummaries } from '../../store/selectors';
import { useStore } from '../../store/store';
import { colors, type } from '../../theme/tokens';
import { TextField } from '../Fields';
import { useSubmit } from '../../lib/useSubmit';
import { Button, Card, ErrorNote, Label } from '../ui';

export function SettleSheet({ partnerId, onDone }: { partnerId: string; onDone: () => void }) {
  const { data, settlePartner } = useStore();
  const summary = useMemo(
    () => partnerSummaries(data).find((s) => s.partner.id === partnerId),
    [data, partnerId],
  );
  const [amount, setAmount] = useState(summary ? String(summary.owed) : '');
  const [error, setError] = useState('');
  const submit = useSubmit();

  if (!summary) return <Text style={type.body}>साझेदार नहीं मिला · Partner not found</Text>;

  const save = async () => {
    const value = parseAmount(amount);
    if (value <= 0) return setError('रकम लिखें · Enter an amount');
    if (value > summary.owed)
      return setError(`ज़्यादा से ज़्यादा ${rupee(summary.owed)} · Max ${rupee(summary.owed)}`);
    if (await submit.run(() => settlePartner(partnerId, value))) onDone();
  };

  return (
    <>
      <Card>
        <Text style={type.bodySemi}>
          {summary.partner.nameHi} · {summary.partner.roleHi}
        </Text>
        <Label>Firm owes to return</Label>
        <View>
          <Text style={[type.midNum, { color: colors.destructive }]}>{rupee(summary.owed)}</Text>
        </View>
      </Card>
      <TextField
        label="लौटाई रकम · Amount returned (₹)"
        value={amount}
        onChangeText={(t) => {
          setAmount(t);
          setError('');
        }}
        numeric
        error={error}
      />
      <ErrorNote message={submit.error} />
      <Button hi="वापसी दर्ज करें" en="Settle" onPress={save} disabled={submit.busy} />
    </>
  );
}
