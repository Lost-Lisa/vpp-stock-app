// Payment proof: upload an image or take a photo; it is compressed automatically and (on web) the slip is read
// to fill amount / UTR / date / bank. Used by every money-in and money-out form.
import React, { useState } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { readSlip, SlipFields } from '../lib/ocr';
import { pickProof } from '../lib/photo';
import { colors, type } from '../theme/tokens';
import { Text } from './Text';
import { Chip, ErrorNote, Label } from './ui';

export function ProofPicker({
  value,
  onChange,
  onRead,
  required,
  label = 'रसीद / स्क्रीनशॉट · Payment proof',
}: {
  value: string | null;
  onChange: (img: string | null) => void;
  onRead?: (f: SlipFields) => void;
  required?: boolean;
  label?: string;
}) {
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const take = async (camera: boolean) => {
    setErr('');
    try {
      const img = await pickProof(camera);
      if (!img) return;
      onChange(img);
      if (!onRead || Platform.OS !== 'web') return;
      setMsg('पढ़ रहे हैं… · Reading the slip…');
      try {
        const f = await readSlip(img);
        onRead(f);
        setMsg(f.amount || f.ref || f.paidOn ? 'स्लिप से भरा, जाँच लें · Filled from the slip, please check' : 'पढ़ नहीं पाए, ख़ुद भरें · Could not read it, fill in yourself');
      } catch {
        setMsg('पढ़ नहीं पाए, ख़ुद भरें · Could not read it, fill in yourself');
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  return (
    <View style={styles.box}>
      <Label>{`${label}${required ? ' *' : ' (optional)'}`}</Label>
      {value ? (
        <View style={styles.row}>
          <Image source={{ uri: value }} style={styles.img} resizeMode="cover" accessibilityLabel="Payment proof" />
          <View style={styles.flex}>
            <Text style={type.small}>{`✓ ${Math.round((value.length * 3) / 4 / 1024)} KB · छोटा किया · compressed`}</Text>
            {msg ? <Text style={[type.small, { color: colors.primary }]}>{msg}</Text> : null}
            <View style={styles.row}>
              <Chip label="बदलें · Change" onPress={() => void take(false)} />
              <Chip label="हटाएँ · Remove" onPress={() => { onChange(null); setMsg(''); }} />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.row}>
          <Chip tone="ok" selected label="⬆ इमेज अपलोड · Upload image" onPress={() => void take(false)} />
          <Chip tone="ok" selected label="📷 कैमरा · Camera" onPress={() => void take(true)} />
        </View>
      )}
      {required && !value ? <Text style={[type.small, { color: colors.warning }]}>{'नकद के अलावा हर भुगतान का सबूत ज़रूरी · Proof is needed for every payment except cash'}</Text> : null}
      <ErrorNote message={err} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, marginTop: 8, marginBottom: 4 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  flex: { flex: 1, minWidth: 0, gap: 6 },
  img: { width: 72, height: 110, borderRadius: 8, backgroundColor: colors.muted },
});
