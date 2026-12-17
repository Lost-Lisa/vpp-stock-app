// Festival decorations over the whole app: a garland across the top and a few gently falling
// (or rising) decorations. Never catches taps (pointerEvents none), few items, slow, so it stays
// light on old phones. Only shown on festival days (see lib/mood.ts).
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Skin } from '../lib/mood';
import { useMood } from '../store/mood';
import { Text } from './Text';

const COUNT = 16;
const native = Platform.OS !== 'web';

function Particle({ item, i, skin, w, h }: { item: string; i: number; skin: Skin; w: number; h: number }) {
  const t = useRef(new Animated.Value(0)).current;
  // spread out: fixed pseudo-random lane, size, speed and start per particle
  const r = (n: number) => ((Math.sin((i + 1) * 9301 + n * 49297) + 1) / 2) % 1;
  const x = r(1) * w;
  const size = 12 + r(2) * 14;
  const dur = 9000 + r(3) * 9000;
  const sway = 10 + r(4) * 24;
  useEffect(() => {
    t.setValue(r(5));
    const run = () =>
      Animated.timing(t, { toValue: 1, duration: dur * (1 - (t as unknown as { _value: number })._value), easing: Easing.linear, useNativeDriver: native }).start(({ finished }) => {
        if (!finished) return;
        t.setValue(0);
        run();
      });
    run();
    return () => t.stopAnimation();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const y = t.interpolate({ inputRange: [0, 1], outputRange: skin.rise ? [h + 20, -40] : [-40, h + 20] });
  const dx = t.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, sway, 0, -sway, 0] });
  const spin = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${r(6) > 0.5 ? 360 : -360}deg`] });
  const isColour = item.startsWith('#');
  return (
    <Animated.View style={[styles.p, { left: x, opacity: 0.75, transform: [{ translateY: y }, { translateX: dx }, { rotate: spin }] }]}>
      {isColour ? (
        <View style={{ width: size * 1.1, height: size * 1.1, borderRadius: size, backgroundColor: item, opacity: 0.85 }} />
      ) : (
        <Text style={{ fontSize: size, color: '#8FB3DA', textShadowColor: 'rgba(255,255,255,0.9)', textShadowRadius: 3 }}>{item}</Text>
      )}
    </Animated.View>
  );
}

export function FestiveLayer() {
  const { skin } = useMood();
  const { width, height } = useWindowDimensions();
  const items = useMemo(() => (skin ? Array.from({ length: COUNT }, (_, i) => skin.fall[i % skin.fall.length]) : []), [skin]);
  if (!skin) return null;
  const n = Math.ceil(width / 34);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {items.map((it, i) => (
        <Particle key={`${it}-${i}`} item={it} i={i} skin={skin} w={width} h={height} />
      ))}
      <View style={styles.garland}>
        <View style={[styles.rope, { backgroundColor: skin.accent }]} />
        <Text style={styles.garlandText} numberOfLines={1}>
          {Array.from({ length: n }, (_, i) => skin.garland[i % skin.garland.length]).join(' ')}
        </Text>
      </View>
    </View>
  );
}

/** Santa hat drawn over an avatar (Christmas). */
export function SantaHat({ size }: { size: number }) {
  const s = size * 0.78;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -size * 0.18, top: -size * 0.5, transform: [{ rotate: '-18deg' }] }}>
      <Svg width={s} height={s} viewBox="0 0 64 64">
        <Path d="M10 46 C 16 18, 40 6, 52 22 C 46 22, 42 30, 44 40 Z" fill="#D7263D" />
        <Path d="M6 44 Q 28 36 50 42 L 50 52 Q 28 46 6 54 Z" fill="#FFFFFF" />
        <Circle cx="52" cy="22" r="7" fill="#FFFFFF" />
      </Svg>
    </View>
  );
}

/** Avatar wrapper: adds the festival hat when there is one. */
export function FestiveHat({ size, children }: { size: number; children: React.ReactNode }) {
  const { skin } = useMood();
  return (
    <View>
      {children}
      {skin?.hat === 'santa' ? <SantaHat size={size} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  p: { position: 'absolute', top: 0 },
  garland: { position: 'absolute', top: 0, left: 0, right: 0, height: 26, overflow: 'hidden' },
  rope: { position: 'absolute', top: 9, left: 0, right: 0, height: 2, opacity: 0.6 },
  garlandText: { fontSize: 15, lineHeight: 22, letterSpacing: 6, textAlign: 'center' },
});
