import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ProductPhoto } from '../components/ProductPhoto';
import { Screen } from '../components/Screen';
import { ScreenHeader } from '../components/ScreenHeader';
import { useSheets } from '../components/sheets/SheetHost';
import { Text } from '../components/Text';
import { Button, Card, Chip, EmptyNote, Hairline } from '../components/ui';
import { groupIN } from '../lib/format';
import { useBi } from '../lib/lang';
import { useAuth } from '../store/auth';
import { allProducts, PRODUCT_CATEGORIES, categoryOf } from '../store/catalog';
import { stockOf } from '../store/selectors';
import { useStore } from '../store/store';
import { type } from '../theme/tokens';

/** Admin: the product list — add products, change names, details, icon or photo, hide old ones. */
export default function ProductsScreen() {
  const bi = useBi();
  const { data, env } = useStore();
  const { isAdmin } = useAuth();
  const sheets = useSheets();
  void data.catalog; // re-render when the list changes
  const list = allProducts();
  return (
    <Screen header={<ScreenHeader back eyebrow="उत्पाद · Products" title={bi('उत्पाद सूची', 'Product list')} subtitle={env === 'test' ? 'टेस्ट डेटा · Test data' : 'नाम, विवरण, आइकन और फ़ोटो · names, details, icon and photo'} />}>
      {isAdmin ? <Button variant="accent" hi="नया उत्पाद जोड़ें" en="Add product" onPress={() => sheets.open({ kind: 'product' })} /> : null}
      <Card flush style={styles.gap}>
        {list.length === 0 ? (
          <EmptyNote hi="कोई उत्पाद नहीं" en="No products" />
        ) : (
          list.map((p, i) => {
            const cat = PRODUCT_CATEGORIES.find((c) => c.id === categoryOf(p));
            return (
              <View key={p.id}>
                {i > 0 ? <Hairline inset /> : null}
                <Pressable
                  disabled={!isAdmin}
                  onPress={() => sheets.open({ kind: 'product', product: p })}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${p.nameEn}`}
                  style={({ pressed }) => [styles.row, pressed && styles.pressed, p.hidden && styles.dim]}
                >
                  <ProductPhoto productId={p.id} width={64} height={48} />
                  <View style={styles.flex}>
                    <Text style={type.bodySemi} numberOfLines={1}>{p.nameHi}</Text>
                    <Text style={type.small} numberOfLines={1}>{[p.nameEn, p.note].filter(Boolean).join(' · ')}</Text>
                    <Text style={type.small} numberOfLines={1}>{bi(`${cat?.hi ?? ''} · स्टॉक ${groupIN(stockOf(data, p.id))} ${p.unit}`, `${cat?.en ?? ''} · Stock ${groupIN(stockOf(data, p.id))} ${p.unit}`)}</Text>
                  </View>
                  {p.hidden ? <Chip tone="neutral" label="छुपा · Hidden" /> : null}
                </Pressable>
              </View>
            );
          })
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  gap: { marginTop: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  pressed: { opacity: 0.75 },
  dim: { opacity: 0.6 },
});
