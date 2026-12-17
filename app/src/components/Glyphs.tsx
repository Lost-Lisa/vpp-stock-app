// Hand-drawn glyphs from the Sleek mockups (48x48 stroke icons, WhatsApp tick, leaf).
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ExpenseCategory } from '../store/types';
import { colors } from '../theme/tokens';

export function StackIcon({
  courses = 4,
  low = false,
  size = 40,
}: {
  courses?: number;
  low?: boolean;
  size?: number;
}) {
  const ys = [34, 26, 18, 10].slice(0, Math.max(1, Math.min(4, courses)));
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      {ys.map((y, i) => {
        const isTop = i === ys.length - 1;
        const dashed = low && isTop && ys.length > 1;
        return (
          <Rect
            key={y}
            x={6}
            y={y}
            rx={1}
            width={36}
            height={8}
            stroke={dashed ? colors.destructive : colors.primary}
            strokeWidth={2}
            strokeDasharray={dashed ? '4 3' : undefined}
          />
        );
      })}
    </Svg>
  );
}

export function LeafIcon({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      <Path
        d="M10 38 C10 18 22 10 40 9 C40 27 32 39 10 38 Z"
        stroke={colors.accent}
        strokeWidth={2}
        strokeLinejoin="round"
      />
      <Path d="M10 38 L26 22" stroke={colors.accent} strokeWidth={2} strokeLinejoin="round" />
    </Svg>
  );
}

/** Green WhatsApp badge used on entries the bot logged. */
export function WaBadge() {
  return (
    <View style={styles.wa} accessibilityLabel="WhatsApp">
      <Svg width={12} height={12} viewBox="0 0 12 12" fill="none">
        <Path
          d="M2 6.5 L4.8 9 L10 3"
          stroke={colors.white}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function ExpenseGlyph({ category }: { category: ExpenseCategory }) {
  const stroke = colors.foreground;
  return (
    <View style={styles.expenseBox}>
      <Svg width={28} height={28} viewBox="0 0 48 48" fill="none">
        {category === 'electricity' ? (
          <Path d="M28 4 L14 26 H24 L20 44 L34 22 H24 Z" stroke={stroke} strokeWidth={2} />
        ) : category === 'labour' ? (
          <>
            <Circle cx={24} cy={16} r={6} stroke={stroke} strokeWidth={2} />
            <Path d="M12 42 C12 30 36 30 36 42 Z" stroke={stroke} strokeWidth={2} />
          </>
        ) : category === 'repair' ? (
          <>
            <Path d="M8 40 L8 16 L16 16 L16 40" stroke={stroke} strokeWidth={2} />
            <Path d="M16 22 L40 22 L40 40 L16 40" stroke={stroke} strokeWidth={2} />
            <Path d="M24 22 V34" stroke={stroke} strokeWidth={2} />
          </>
        ) : (
          <>
            <Path d="M14 6 H34 V42 L30 39 L26 42 L22 39 L18 42 L14 39 Z" stroke={stroke} strokeWidth={2} />
            <Path d="M19 15 H29 M19 22 H29 M19 29 H25" stroke={stroke} strokeWidth={2} />
          </>
        )}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wa: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.whatsapp,
    borderWidth: 2,
    borderColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expenseBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
