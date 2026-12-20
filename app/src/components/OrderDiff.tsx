// What an edit changed against the last approved version of an order, and the approved lines themselves.
import React from 'react';
import { View } from 'react-native';
import { groupIN, rupee } from '../lib/format';
import { useBi } from '../lib/lang';
import { productById } from '../store/catalog';
import { Order, orderChanges, orderTotal } from '../store/orders';
import { colors, type } from '../theme/tokens';
import { Text } from './Text';

export function OrderDiff({ o }: { o: Order }) {
  const bi = useBi();
  const s = o.approvedSnap;
  if (!s) return null;
  const changes = orderChanges(o, (id) => productById(id).nameEn);
  return (
    <View style={{ marginTop: 6, gap: 2 }}>
      <Text style={[type.small, { color: colors.foreground }]}>{bi('बदलाव:', 'Changed:')} {changes.length ? changes.join(' · ') : bi('कुछ नहीं', 'nothing')}</Text>
      <Text style={type.small}>
        {bi('मंज़ूर ऑर्डर:', 'Approved order:')} {s.lines.map((l) => `${productById(l.productId).nameEn} × ${groupIN(l.qty)}`).join(', ')} · {rupee(orderTotal(s))}
      </Text>
    </View>
  );
}
