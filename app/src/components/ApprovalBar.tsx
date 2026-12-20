// Shown at the bottom of a page opened from Approvals ("Open"): the same Approve / Turn down
// buttons, so the approver can check the details and decide right there.
import { useGlobalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { useBi } from '../lib/lang';
import { useSubmit } from '../lib/useSubmit';
import { colors, type } from '../theme/tokens';
import { Text } from './Text';
import { Chip, ErrorNote } from './ui';
import { useApprovalItems } from './useApprovalItems';

// what this phone just decided, so the bar can say so even if the page re-mounts after the refresh
const decidedHere = new Map<string, string>();

export function ApprovalBar() {
  const { ap } = useGlobalSearchParams<{ ap?: string }>();
  return typeof ap === 'string' && ap ? <Bar itemKey={ap} /> : null;
}

function Bar({ itemKey }: { itemKey: string }) {
  const bi = useBi();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { items, loaded } = useApprovalItems();
  const submit = useSubmit();
  const [sure, setSure] = useState(false);
  const it = items.find((x) => x.key === itemKey);
  const done = decidedHere.get(itemKey) ?? '';
  const back = () => router.push('/approvals');
  if (!loaded) return null;
  const decide = async (yes: boolean) => {
    if (!it) return;
    if (!yes && !sure) return setSure(true);
    const label = yes ? bi('✓ मंज़ूर हो गया', '✓ Approved') : bi('नामंज़ूर हो गया', 'Turned down');
    decidedHere.set(itemKey, label);
    if (!(await submit.run(yes ? it.yes : it.no))) decidedHere.delete(itemKey);
    setSure(false);
  };
  return (
    <View style={[styles.bar, width >= 900 ? styles.wide : styles.phone]}>
      {it && !done ? (
        <>
          <Text style={type.bodySemi} numberOfLines={2}>{`⏳ ${it.title}`}</Text>
          {it.changes ? <Text style={[type.small, { color: colors.warning }]}>{`${bi('बदलाव', 'Changed')}: ${it.changes.join(' · ') || '—'}`}</Text> : null}
          <ErrorNote message={submit.error} />
          <View style={styles.row}>
            <Chip tone="ok" selected label={it.yesLabel ?? bi('मंज़ूर', 'Approve')} onPress={() => void decide(true)} />
            <Chip tone={sure ? 'due' : 'neutral'} label={sure ? it.noSure ?? bi('पक्का?', 'Sure?') : it.noLabel ?? bi('नामंज़ूर', 'Turn down')} onPress={() => void decide(false)} />
            <Chip label={bi('← मंज़ूरी सूची', '← Approvals')} onPress={back} />
          </View>
        </>
      ) : (
        <View style={styles.row}>
          <Text style={[type.bodySemi, styles.flex]}>{done || bi('इस पर फ़ैसला हो चुका', 'Already decided')}</Text>
          <Chip label={bi('← मंज़ूरी सूची', '← Approvals')} onPress={back} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    backgroundColor: colors.card,
    borderRadius: 16,
    padding: 12,
    gap: 6,
    borderWidth: 2,
    borderColor: colors.warning,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  phone: { left: 10, right: 10, bottom: 84 },
  wide: { right: 24, bottom: 24, width: 420 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  flex: { flex: 1 },
});
