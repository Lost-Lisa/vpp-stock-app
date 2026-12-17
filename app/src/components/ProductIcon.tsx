import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { usePhoto } from '../lib/productPhoto';
import { PhIconName, phIcons } from '../theme/phIcons';
import { colors } from '../theme/tokens';
import { Icon } from './Icon';

const iconName = (n?: string): PhIconName => (n && n in phIcons ? (n as PhIconName) : 'cube');

/** Admin's photo or chosen icon for a product, in a box of the given size. */
export function ProductIcon({ icon, photoId, width, height, radius = 12 }: { icon?: string; photoId?: string; width: number; height: number; radius?: number }) {
  const photo = usePhoto(photoId);
  if (photoId) {
    return (
      <View style={[styles.box, { width, height, borderRadius: radius }]}>
        {photo ? <Image source={{ uri: photo }} style={styles.img} resizeMode="cover" /> : null}
      </View>
    );
  }
  return (
    <View style={[styles.box, styles.center, { width, height, borderRadius: radius }]}>
      <Icon name={iconName(icon)} size={Math.round(Math.min(width, height) * 0.45)} color={colors.mutedForeground} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: colors.secondary },
  center: { alignItems: 'center', justifyContent: 'center' },
  img: { width: '100%', height: '100%' },
});
