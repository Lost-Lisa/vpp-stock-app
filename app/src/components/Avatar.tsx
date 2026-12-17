import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { colors, fonts } from '../theme/tokens';
import { Text } from './Text';

export function Avatar({ name, photo, size = 40 }: { name: string; photo?: string; size?: number }) {
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (photo) return <Image source={{ uri: photo }} style={[box, styles.img]} accessibilityLabel={name} />;
  return (
    <View style={[box, styles.box]}>
      <Text style={[styles.letter, { fontSize: size * 0.45, lineHeight: size * 0.62 }]}>{(name || '?').trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  img: { backgroundColor: colors.muted },
  box: { backgroundColor: colors.sage, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  letter: { fontFamily: fonts.headingBold, fontWeight: '800', color: colors.primary },
});
