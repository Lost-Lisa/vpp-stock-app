import React from 'react';
import Svg, { Ellipse, G, Path, Rect } from 'react-native-svg';
import { categoryOf, colourById, productById } from '../store/catalog';
import { ProductCategory, ProductId } from '../store/types';
import { ProductIcon } from './ProductIcon';

/** Mix a #rrggbb colour with black (amount < 0) or white (amount > 0). */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/** 1 litre mug with a handle. */
function Mug({ hex }: { hex: string }) {
  const side = shade(hex, -0.22);
  const rim = shade(hex, 0.25);
  return (
    <G>
      <Path d="M66 34 C88 34 90 70 66 72" fill="none" stroke={side} strokeWidth="9" strokeLinecap="round" />
      <Path d="M22 26 L70 26 L65 84 Q46 90 27 84 Z" fill={hex} />
      <Path d="M48 27 L70 26 L65 84 Q57 87 48 88 Z" fill={side} opacity="0.55" />
      <Ellipse cx="46" cy="26" rx="24" ry="6" fill={rim} />
      <Ellipse cx="46" cy="26" rx="19" ry="3.6" fill={side} />
      <Path d="M30 38 L33 76" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.35" />
    </G>
  );
}

/** 96 mm screw cap, seen from the side and a little above. */
function Cap({ hex }: { hex: string }) {
  const side = shade(hex, -0.25);
  const top = shade(hex, 0.18);
  return (
    <G>
      <Path d="M14 46 L14 66 Q50 80 86 66 L86 46 Z" fill={side} />
      {[20, 28, 36, 44, 52, 60, 68, 76].map((x) => (
        <Rect key={x} x={x} y={50 + Math.abs(x - 48) * 0.06} width="3" height="16" rx="1.5" fill={shade(hex, -0.38)} />
      ))}
      <Ellipse cx="50" cy="46" rx="36" ry="13" fill={top} />
      <Ellipse cx="50" cy="46" rx="26" ry="8.5" fill={hex} />
      <Path d="M30 42 Q50 34 70 42" stroke="#ffffff" strokeWidth="2.4" fill="none" strokeLinecap="round" opacity="0.4" />
    </G>
  );
}

/** Any other moulded part: a simple box in its colour. */
function Part({ hex }: { hex: string }) {
  return (
    <G>
      <Path d="M20 38 L50 24 L80 38 L50 52 Z" fill={shade(hex, 0.2)} />
      <Path d="M20 38 L50 52 L50 84 L20 70 Z" fill={hex} />
      <Path d="M80 38 L50 52 L50 84 L80 70 Z" fill={shade(hex, -0.25)} />
    </G>
  );
}

/** Very light version of a colour (#rrggbb) for the backdrop behind a drawing. */
export function tint(hex?: string, amount = 0.84): string {
  if (!hex) return '#eef0e6';
  return shade(hex, amount);
}

/** Drawing of a mug / cap / part in any colour: used for live previews while a colour is picked. */
export function ColourArt({ category, colour, size = 56, label }: { category: ProductCategory; colour?: string; size?: number; label?: string }) {
  const hex = colourById(colour)?.hex ?? '#9a9c96';
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessibilityLabel={label}>
      {category === 'mug' ? <Mug hex={hex} /> : category === 'cap' ? <Cap hex={hex} /> : <Part hex={hex} />}
    </Svg>
  );
}

/** Small drawing of each product in its colour (vector, so it is sharp and costs nothing to load). */
export function ProductArt({ productId, size = 56, drawn = false }: { productId: ProductId; size?: number; /** ignore photo / icon */ drawn?: boolean }) {
  const p = productById(productId);
  if (!drawn && (p.photoId || p.icon)) return <ProductIcon icon={p.icon} photoId={p.photoId} width={size} height={size} radius={Math.round(size / 4)} />;
  return <ColourArt category={categoryOf(p)} colour={p.colour} size={size} label={p.nameEn} />;
}
