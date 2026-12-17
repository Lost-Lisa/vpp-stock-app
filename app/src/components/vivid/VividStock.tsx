import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { groupIN, hiDateShort } from '../../lib/format';
import { useLang } from '../../lib/lang';
import { useAuth } from '../../store/auth';
import { categoryOf, PRODUCTS, productById } from '../../store/catalog';
import { isLow, stockOf } from '../../store/selectors';
import { useStore } from '../../store/store';
import { ProductId } from '../../store/types';
import { type } from '../../theme/tokens';
import { Icon } from '../Icon';
import { ProductPhoto } from '../ProductPhoto';
import { Screen } from '../Screen';
import { useSheets } from '../sheets/SheetHost';
import { Text } from '../Text';
import { FadeIn } from '../ui';
import { BrickMeter } from './BrickMeter';
import { BandButton, V, VBand } from './VBand';

type Filter = 'all' | 'mug' | 'cap' | 'other';
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'सभी' },
  { id: 'mug', label: 'मग' },
  { id: 'cap', label: 'ढक्कन' },
  { id: 'other', label: 'अन्य' },
];

export function VividStock() {
  const { data } = useStore();
  const { can } = useAuth();
  const { tr } = useLang();
  const sheets = useSheets();
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState<string | null>(null);
  const canTap = can('stockAdd') || can('production');
  const q = (search ?? '').trim().toLowerCase();
  const list = PRODUCTS.filter((p) => (filter === 'all' || categoryOf(p) === filter) && (!q || `${p.nameEn} ${p.nameHi}`.toLowerCase().includes(q)));
  const moves = useMemo(
    () => data.movements.filter((m) => m.type !== 'sale' && m.type !== 'opening').sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6),
    [data.movements],
  );

  return (
    <Screen
      header={
        <VBand title="स्टॉक · Stock" right={<BandButton icon="magnifying-glass" label="Search" onPress={() => setSearch(search === null ? '' : null)} />} />
      }
    >
      {search !== null ? (
        <View style={styles.search}>
          <Icon name="magnifying-glass" size={18} color={V.ink3} />
          <TextInput value={search} onChangeText={setSearch} autoFocus placeholder={tr('खोजें · Search')} placeholderTextColor={V.ink3} style={styles.searchInput} />
        </View>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {FILTERS.filter((f) => f.id !== 'other' || PRODUCTS.some((p) => categoryOf(p) === 'other')).map((f) => (
          <Pressable key={f.id} onPress={() => setFilter(f.id)} accessibilityRole="button" accessibilityState={{ selected: f.id === filter }} style={[styles.chip, f.id === filter && styles.chipOn]}>
            <Text style={[styles.chipText, f.id === filter && { color: V.green }]}>{f.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <FadeIn>
        <View style={styles.list}>
          {list.map((p, i) => {
            const qty = stockOf(data, p.id);
            const low = isLow(data, p.id);
            return (
              <Pressable
                key={p.id}
                disabled={!canTap}
                onPress={() => sheets.open({ kind: 'production', mode: can('stockAdd') ? 'stock-add' : 'production', productId: p.id })}
                accessibilityRole="button"
                accessibilityLabel={`${p.nameEn} update stock`}
                style={({ pressed }) => [styles.item, i > 0 && styles.itemLine, pressed && { backgroundColor: V.bg }]}
              >
                <ProductPhoto productId={p.id} width={96} height={72} />
                <View style={styles.flex}>
                  <Text style={styles.name} numberOfLines={2}>{p.nameEn}</Text>
                  <Text style={styles.qty}>
                    {groupIN(qty)} <Text style={styles.unit}>{p.unit}</Text>
                  </Text>
                  <View style={styles.meterRow}>
                    <BrickMeter qty={qty} lowAt={p.lowStockAt} />
                    {low ? <Text style={styles.lowText}>कम स्टॉक</Text> : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      </FadeIn>

      <View style={styles.moveHead}>
        <Text style={styles.sectionTitle}>हाल की स्टॉक मूवमेंट</Text>
      </View>
      <View style={styles.moves}>
        {moves.length === 0 ? (
          <Text style={[type.small, { padding: 12 }]}>अभी कोई मूवमेंट नहीं · No movements yet</Text>
        ) : (
          moves.map((m, i) => {
            const rej = m.type === 'rejection' || m.type === 'breakage';
            return (
              <View key={m.id} style={[styles.moveRow, i > 0 && styles.moveLine]}>
                <Icon name={rej ? 'wrench' : m.type === 'production' ? 'factory' : 'package'} size={18} color={V.ink3} />
                <Text style={[type.body, styles.moveType, rej && { color: V.red }]} numberOfLines={1}>
                  {rej ? 'ब्रेकेज' : m.type === 'production' ? 'उत्पादन' : 'स्टॉक जोड़ा'}
                </Text>
                <Text style={[type.small, styles.flex]} numberOfLines={1}>{productById(m.productId).nameHi}</Text>
                <Text style={[type.num, styles.moveQty]}>{`${groupIN(m.qty)} pcs`}</Text>
                <Text style={[type.small, styles.moveDate]}>{hiDateShort(new Date(m.at))}</Text>
              </View>
            );
          })
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, borderRadius: 10, borderWidth: 1, borderColor: V.line, backgroundColor: V.card, paddingHorizontal: 12, marginBottom: 12 },
  searchInput: { flex: 1, height: '100%', fontSize: 15, color: V.ink },
  chips: { gap: 8, paddingBottom: 4 },
  chip: { height: 36, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: V.line, backgroundColor: V.card },
  chipOn: { backgroundColor: V.tint, borderColor: V.tint },
  chipText: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: V.ink2 },
  list: { marginTop: 12, backgroundColor: V.card, borderRadius: 14, borderWidth: 1, borderColor: V.line, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 12 },
  itemLine: { borderTopWidth: 1, borderTopColor: V.line },
  name: { fontSize: 15, lineHeight: 22, fontWeight: '500', color: V.ink },
  qty: { color: V.ink, fontSize: 22, lineHeight: 30, fontWeight: '600', fontVariant: ['tabular-nums'] },
  unit: { color: V.ink2, fontSize: 14, fontWeight: '400' },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  lowText: { color: V.amber, fontSize: 12, lineHeight: 16, fontWeight: '500' },
  moveHead: { marginTop: 24, marginBottom: 8 },
  sectionTitle: { color: V.ink, fontSize: 16, lineHeight: 24, fontWeight: '600' },
  moves: { backgroundColor: V.card, borderRadius: 14, borderWidth: 1, borderColor: V.line, paddingHorizontal: 12 },
  moveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  moveLine: { borderTopWidth: 1, borderTopColor: V.line },
  moveType: { width: 80 },
  moveQty: { width: 88, textAlign: 'right' },
  moveDate: { width: 56, textAlign: 'right' },
});
