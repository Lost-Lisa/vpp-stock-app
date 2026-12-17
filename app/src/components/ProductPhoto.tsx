import React from 'react';
import { StyleSheet, View } from 'react-native';
import { productById } from '../store/catalog';
import { ProductId } from '../store/types';
import { VIVID } from '../theme/design';
import { ProductArt } from './ProductArt';
import { ProductIcon } from './ProductIcon';

/** The admin's photo or icon for a product, otherwise its drawing (mug / cap in its colour). */
export function ProductPhoto({ productId, width = 96, height = 76 }: { productId: ProductId; width?: number; height?: number }) {
  const p = productById(productId);
  if (p.photoId || p.icon) return <ProductIcon icon={p.icon} photoId={p.photoId} width={width} height={height} radius={VIVID ? 10 : 14} />;
  return (
    <View style={[styles.box, { width, height, borderRadius: VIVID ? 10 : 14 }]}>
      <ProductArt productId={productId} size={Math.round(Math.min(width, height) * 0.92)} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: '#efece2', alignItems: 'center', justifyContent: 'center' },
});
