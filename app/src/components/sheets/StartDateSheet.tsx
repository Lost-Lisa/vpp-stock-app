import React, { useState } from 'react';
import { todayKey } from '../../store/auth';
import { useSubmit } from '../../lib/useSubmit';
import { useStore } from '../../store/store';
import { type } from '../../theme/tokens';
import { TextField } from '../Fields';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';

/** Admin: count data only from this day on (test entries before it are ignored, never deleted). */
export function StartDateSheet({ onDone }: { onDone: () => void }) {
  const { data, setDataStart, rebuildTotals } = useStore();
  const [day, setDay] = useState(data.meta?.dataStartDate ?? todayKey());
  const [error, setError] = useState('');
  const submit = useSubmit();
  const save = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(new Date(day).getTime()))
      return setError('तारीख YYYY-MM-DD में लिखें · Use YYYY-MM-DD, e.g. 2026-12-06');
    if (await submit.run(() => setDataStart(day))) onDone();
  };
  return (
    <>
      <Text style={type.body}>
        इस तारीख से पहले की सभी एंट्री (टेस्ट वाली भी) स्टॉक, बकाया और सूचियों में नहीं गिनी जाएँगी। कुछ मिटता नहीं, तारीख बदलकर वापस ला सकते हैं।
      </Text>
      <Text style={type.small}>Entries before this day are left out of stock, dues and lists. Nothing is deleted; change the date back to bring them back.</Text>
      <TextField label="शुरू की तारीख · Start date (YYYY-MM-DD)" value={day} onChangeText={(t) => { setDay(t); setError(''); }} error={error} />
      <ErrorNote message={submit.error} />
      <Button hi="सेव करें" en="Save and recount" onPress={save} disabled={submit.busy} />
      <Button variant="secondary" hi="दोबारा गिनें" en="Recount totals" onPress={() => submit.run(rebuildTotals).then((ok) => ok && onDone())} disabled={submit.busy} />
    </>
  );
}
