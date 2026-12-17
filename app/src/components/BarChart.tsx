import React, { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { colors } from '../theme/tokens';

export interface Bar {
  label: string;
  a: number; // main series
  b?: number; // comparison series (thin bar)
}

const compact = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e7) return `${(n / 1e7).toFixed(1)}Cr`;
  if (a >= 1e5) return `${(n / 1e5).toFixed(1)}L`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K`;
  return String(Math.round(n));
};

/** Simple, dependency-free bar chart (react-native-svg). Tap-free: values are listed under it. */
export function BarChart({ bars, colorA = colors.success, colorB = colors.warning, height = 200 }: { bars: Bar[]; colorA?: string; colorB?: string; height?: number }) {
  const [w, setW] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const max = Math.max(1, ...bars.map((x) => Math.max(x.a, x.b ?? 0)));
  const left = 36;
  const bottom = 22;
  const plotH = height - bottom - 8;
  const slot = bars.length ? (w - left) / bars.length : 0;
  const barW = Math.max(4, Math.min(26, slot * 0.55));
  const every = Math.max(1, Math.ceil(bars.length / 7));
  const ticks = [0, 0.5, 1];
  return (
    <View onLayout={onLayout} style={styles.wrap}>
      {w > 0 ? (
        <Svg width={w} height={height}>
          {ticks.map((t) => {
            const y = 8 + plotH * (1 - t);
            return (
              <React.Fragment key={t}>
                <Line x1={left} x2={w} y1={y} y2={y} stroke={colors.border} strokeWidth={1} />
                <SvgText x={left - 6} y={y + 4} fontSize={10} fill={colors.mutedForeground} textAnchor="end">
                  {compact(max * t)}
                </SvgText>
              </React.Fragment>
            );
          })}
          {bars.map((bar, i) => {
            const cx = left + slot * i + slot / 2;
            const hA = (bar.a / max) * plotH;
            const hB = bar.b !== undefined ? (bar.b / max) * plotH : 0;
            return (
              <React.Fragment key={`${bar.label}-${i}`}>
                <Rect x={cx - barW / 2} y={8 + plotH - hA} width={barW} height={Math.max(0, hA)} rx={Math.min(6, barW / 2)} fill={colorA} />
                {bar.b !== undefined ? (
                  <Rect x={cx + barW / 2 - 3} y={8 + plotH - hB} width={5} height={Math.max(0, hB)} rx={2.5} fill={colorB} />
                ) : null}
                {i % every === 0 ? (
                  <SvgText x={cx} y={height - 6} fontSize={10} fill={colors.mutedForeground} textAnchor="middle">
                    {bar.label}
                  </SvgText>
                ) : null}
              </React.Fragment>
            );
          })}
        </Svg>
      ) : (
        <View style={{ height }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { width: '100%' } });
