import React, { useState } from 'react';
import { LayoutChangeEvent, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { VIVID } from '../theme/design';
import { colors, fonts } from '../theme/tokens';

export interface LinePoint {
  label: string;
  a: number;
  b?: number;
}

const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (a >= 1e3) return `${Math.round(n / 1e3)}K`;
  return String(Math.round(n));
};

/** Two-line chart (green = a, saffron = b) with a soft fill under the green line. */
export function LineChart({ points, height = 170, colorA = VIVID ? colors.primary : '#2e8b3e', colorB = VIVID ? colors.gold : '#e9b52b', labelsEvery }: { points: LinePoint[]; height?: number; colorA?: string; colorB?: string; labelsEvery?: number }) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const left = 30;
  const bottom = 20;
  const top = 8;
  const plotH = height - bottom - top;
  const max = Math.max(1, ...points.map((p) => Math.max(p.a, p.b ?? 0)));
  const nice = Math.ceil(max / Math.pow(10, Math.floor(Math.log10(max)))) * Math.pow(10, Math.floor(Math.log10(max)));
  const n = points.length;
  const x = (i: number) => left + 6 + (n <= 1 ? (w - left - 24) / 2 : ((w - left - 30) * i) / (n - 1));
  const y = (v: number) => top + plotH - (v / nice) * plotH;
  const path = (k: 'a' | 'b') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y((p[k] ?? 0) as number).toFixed(1)}`).join(' ');
  const every = labelsEvery ?? Math.max(1, Math.ceil(n / 6));
  const hasB = points.some((p) => p.b !== undefined);
  return (
    <View onLayout={onLayout} style={{ width: '100%' }}>
      {w > 0 && n > 0 ? (
        <Svg width={w} height={height}>
          <Defs>
            <LinearGradient id="fillA" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={colorA} stopOpacity={VIVID ? 0.12 : 0.22} />
              <Stop offset="1" stopColor={colorA} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[0, 1 / 3, 2 / 3, 1].map((t) => (
            <React.Fragment key={t}>
              <Line x1={left} x2={w} y1={y(nice * t)} y2={y(nice * t)} stroke={colors.border} strokeWidth={1} />
              <SvgText x={left - 6} y={y(nice * t) + 4} fontSize={10} fontFamily={fonts.body} fill={VIVID ? colors.faint : colors.mutedForeground} textAnchor="end">
                {compact(nice * t)}
              </SvgText>
            </React.Fragment>
          ))}
          <Path d={`${path('a')} L${x(n - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#fillA)" />
          {hasB ? <Path d={path('b')} stroke={colorB} strokeWidth={VIVID ? 2 : 2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
          <Path d={path('a')} stroke={colorA} strokeWidth={VIVID ? 2 : 2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => (
            <React.Fragment key={i}>
              {!VIVID || i === n - 1 ? <Circle cx={x(i)} cy={y(p.a)} r={3.5} fill={colorA} stroke="#fff" strokeWidth={1.5} /> : null}
              {hasB && (!VIVID || i === n - 1) ? <Circle cx={x(i)} cy={y(p.b ?? 0)} r={3.5} fill={colorB} stroke="#fff" strokeWidth={1.5} /> : null}
              {i % every === 0 || i === n - 1 ? (
                <SvgText x={x(i)} y={height - 4} fontSize={10} fontFamily={fonts.body} fill={VIVID ? colors.faint : colors.mutedForeground} textAnchor="middle">
                  {p.label}
                </SvgText>
              ) : null}
            </React.Fragment>
          ))}
        </Svg>
      ) : (
        <View style={{ height }} />
      )}
    </View>
  );
}
