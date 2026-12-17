import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { Card, EmptyNote, Hairline, Label, SkeletonCard } from '../components/ui';
import { rupee } from '../lib/format';
import { useLang } from '../lib/lang';
import { useStore } from '../store/store';
import { Customer } from '../store/types';
import { colors, radius, type } from '../theme/tokens';

/** Search customers by name or number. Only 10 results are fetched at a time. */
export default function CustomersScreen() {
  const { findCustomers, data } = useStore();
  const sheets = useSheets();
  const { tr } = useLang();
  const [q, setQ] = useState('');
  const [list, setList] = useState<Customer[] | null>(null);

  useEffect(() => {
    let alive = true;
    setList(null);
    const t = setTimeout(() => {
      findCustomers(q)
        .then((r) => alive && setList(r))
        .catch(() => alive && setList([]));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [q, findCustomers, data.customers]);

  return (
    <Screen header={<ScreenHeader back eyebrow="ग्राहक · Customers" title="ग्राहक खोजें" subtitle="नाम या मोबाइल नंबर से · search by name or number" />}>
      <View style={styles.search}>
        <Icon name="magnifying-glass" size={18} color={colors.mutedForeground} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={tr('नाम या नंबर · Name or number')}
          placeholderTextColor={colors.mutedForeground}
          style={styles.input}
          autoCapitalize="none"
          accessibilityLabel="Search customers"
        />
      </View>
      <Label style={styles.gap}>{q ? 'मिलते-जुलते (10 तक) · Matches (up to 10)' : 'हाल के 10 ग्राहक · 10 most recent'}</Label>
      {list === null ? (
        <SkeletonCard lines={2} />
      ) : list.length === 0 ? (
        <Card style={styles.gap}>
          <EmptyNote hi="कोई ग्राहक नहीं मिला" en="No customer found" />
        </Card>
      ) : (
        <Card flush style={styles.gap}>
          {list.map((c, i) => {
            const due = c.due ?? (c.sold ?? 0) - (c.paid ?? 0);
            return (
              <View key={c.id}>
                {i > 0 ? <Hairline inset /> : null}
                <Pressable onPress={() => sheets.open({ kind: 'customer', customer: c })} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]} accessibilityRole="button">
                  <Avatar name={c.name} size={40} />
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={1}>{c.name}</Text>
                    <Text style={type.small} numberOfLines={2}>{[c.phone, c.address].filter(Boolean).join(' · ') || '—'}</Text>
                  </View>
                  <Text style={[type.num, due > 0 ? { color: colors.destructive } : null]}>{rupee(Math.max(0, due))}</Text>
                </Pressable>
              </View>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.white, paddingHorizontal: 14 },
  input: { flex: 1, fontSize: 15, color: colors.foreground, height: '100%' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
});
