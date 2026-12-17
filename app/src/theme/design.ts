// Two looks from one codebase, chosen at build time:
//   classic (default)              → vpp-stock.web.app
//   EXPO_PUBLIC_DESIGN=vivid       → second site: green header band, solid colour tiles, product art
export const DESIGN: 'classic' | 'vivid' = process.env.EXPO_PUBLIC_DESIGN === 'vivid' ? 'vivid' : 'classic';
export const VIVID = DESIGN === 'vivid';
