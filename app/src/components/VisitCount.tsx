import React from 'react';
import { StyleSheet, View } from 'react-native';
import { groupIN } from '../lib/format';
import { useBi } from '../lib/lang';
import { useVisits } from '../lib/visits';
import { type } from '../theme/tokens';
import { Icon } from './Icon';
import { Text } from './Text';

/** "1,234 visits · 12 today" at the bottom of a page. */
export function VisitCount({ color }: { color?: string }) {
  const v = useVisits();
  const bi = useBi();
  if (!v) return null;
  return (
    <View style={styles.row}>
      <Icon name="eye" size={14} color={color ?? '#7a7c74'} />
      <Text style={[type.small, color ? { color } : null]}>
        {bi(`${groupIN(v.total)} बार देखा गया · आज ${groupIN(v.today)}`, `${groupIN(v.total)} visits · ${groupIN(v.today)} today`)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 16 },
});
