// The firm's logo (VPP injection moulding) on a white tile. Classic design only; vivid keeps its letter mark.
import React from 'react';
import { Image, StyleSheet, View, ViewStyle } from 'react-native';
import { useBrand } from '../store/brand';

const LOGO = require('../../assets/brand/vpp-logo.png');
/** width / height of the cropped logo */
const RATIO = 504 / 459;

export function BrandLogo({ size, radius, style }: { size: number; radius?: number; style?: ViewStyle }) {
  const { logo } = useBrand();
  const pad = Math.round(size * 0.08);
  const w = size - pad * 2;
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: radius ?? Math.round(size * 0.28), padding: pad }, style]} accessibilityLabel="Company logo">
      {logo ? <Image source={{ uri: logo }} style={{ width: w, height: w }} resizeMode="contain" /> : <Image source={LOGO} style={{ width: w, height: w / RATIO }} resizeMode="contain" />}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
});
