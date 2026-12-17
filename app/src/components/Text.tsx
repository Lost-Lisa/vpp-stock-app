import React from 'react';
import { Text as RNText, TextProps } from 'react-native';
import { useLang } from '../lib/lang';

type Tr = (s: string) => string;

function mapChildren(children: React.ReactNode, tr: Tr): React.ReactNode {
  if (typeof children === 'string') return tr(children);
  if (Array.isArray(children)) {
    const flat = children.flat(Infinity) as React.ReactNode[];
    const plain = flat.every((c) => c == null || typeof c === 'boolean' || typeof c === 'string' || typeof c === 'number');
    if (plain) return tr(flat.filter((c) => c != null && typeof c !== 'boolean').join(''));
    return flat.map((c) => (typeof c === 'string' ? tr(c) : c));
  }
  return children;
}

/** Drop-in for react-native's Text that follows the language setting (हिंदी + English / English / हिंदी). */
export function Text({ children, ...rest }: TextProps) {
  const { tr } = useLang();
  return <RNText {...rest}>{mapChildren(children, tr)}</RNText>;
}
