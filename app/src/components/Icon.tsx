import React from 'react';
import { SvgXml } from 'react-native-svg';
import { PH_VIEWBOX, PhIconName, phIcons } from '../theme/phIcons';

interface Props {
  name: PhIconName;
  size?: number;
  color: string;
}

/** Phosphor icon (Iconify `ph:` set), embedded as SVG so it works in Expo Go. */
export function Icon({ name, size = 24, color }: Props) {
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PH_VIEWBOX} ${PH_VIEWBOX}" fill="${color}">${phIcons[name].replace(/currentColor/g, color)}</svg>`;
  return <SvgXml xml={xml} width={size} height={size} />;
}
