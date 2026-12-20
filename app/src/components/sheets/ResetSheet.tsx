import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSubmit } from '../../lib/useSubmit';
import { ALL_RESET_GROUPS, RESET_GROUPS, ResetGroup } from '../../store/reset';
import { useStore } from '../../store/store';
import { colors, radius, type } from '../../theme/tokens';
import { TextField } from '../Fields';
import { Icon } from '../Icon';
import { Text } from '../Text';
import { Button, ErrorNote } from '../ui';

/** Admin: delete chosen kinds of entries and recount totals. Live data needs RESET typed + is backed up. */
export function ResetSheet({ onDone }: { onDone: () => void }) {
  const { env, resetData } = useStore();
  const isLive = env === 'live';
  const [picked, setPicked] = useState<ResetGroup[]>([]);
  const [confirm, setConfirm] = useState('');
  const [done, setDone] = useState<{ removed: number; backupId?: string } | null>(null);
  const submit = useSubmit();
  const toggle = (g: ResetGroup) => setPicked((p) => (p.includes(g) ? p.filter((x) => x !== g) : [...p, g]));
  const ready = picked.length > 0 && (!isLive || confirm.trim().toUpperCase() === 'RESET');

  if (done) {
    return (
      <>
        <Text style={type.bodySemi}>{`${done.removed} एंट्री हटाई गईं · ${done.removed} entries removed`}</Text>
        <Text style={type.small}>सभी कुल (स्टॉक, बकाया, ग्राफ़) दोबारा गिने गए · All totals were recounted</Text>
        {done.backupId ? <Text style={type.small}>{`बैकअप · Backup: ${done.backupId}`}</Text> : null}
        <Button hi="ठीक है" en="Done" onPress={onDone} />
      </>
    );
  }

  return (
    <>
      <View style={[styles.banner, isLive ? styles.live : styles.test]}>
        <Icon name={isLive ? 'warning' : 'flask'} size={18} color={isLive ? colors.destructive : colors.warning} />
        <Text style={[type.small, styles.flex, { color: colors.foreground }]}>
          {isLive
            ? 'असली डेटा: हटाने से पहले सब कुछ बैकअप में कॉपी होगा · Real data: everything removed is copied to a backup first'
            : 'टेस्ट डेटा: असली डेटा पर कोई असर नहीं · Test data: real data is not touched'}
        </Text>
      </View>

      <Text style={type.bodySemi}>क्या हटाना है? · What to clear?</Text>
      <Button
        variant={picked.length === ALL_RESET_GROUPS.length ? 'primary' : 'secondary'}
        hi="सब कुछ हटाएँ (लॉगिन और अनुमति छोड़कर)"
        en="Everything except logins & access control"
        onPress={() => setPicked(picked.length === ALL_RESET_GROUPS.length ? [] : [...ALL_RESET_GROUPS])}
      />
      <View style={styles.list}>
        {RESET_GROUPS.map((g, i) => {
          const on = picked.includes(g.id);
          return (
            <Pressable key={g.id} onPress={() => toggle(g.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[styles.row, i > 0 && styles.line]}>
              <View style={[styles.box, on && styles.boxOn]}>{on ? <Icon name="check-circle" size={16} color={colors.white} /> : null}</View>
              <View style={styles.flex}>
                <Text style={type.body}>{g.hi}</Text>
                <Text style={type.small}>{g.en}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={type.small}>यूज़र, लॉगिन, अनुमतियाँ, साझेदार, GST सेटिंग हमेशा रहते हैं · Users, logins, access control, partners and GST settings are always kept</Text>

      {isLive ? (
        <TextField label="पक्का करने के लिए RESET लिखें · Type RESET to confirm" value={confirm} onChangeText={setConfirm} />
      ) : null}
      <ErrorNote message={submit.error} />
      <Button
        variant="danger"
        hi={submit.busy ? 'हटा रहे हैं…' : 'हटाएँ और दोबारा गिनें'}
        en={submit.busy ? 'Clearing…' : 'Clear and recount'}
        onPress={() => submit.run(async () => setDone(await resetData(picked)))}
        disabled={!ready || submit.busy}
      />
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  banner: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 12, borderRadius: radius.md },
  live: { backgroundColor: '#f9e3df' },
  test: { backgroundColor: '#f6ead6' },
  list: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 56 },
  line: { borderTopWidth: 1, borderTopColor: colors.border },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
});
