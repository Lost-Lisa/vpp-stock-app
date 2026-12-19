// Website polish for the classic design: smooth scrolling, gentle hover / press feedback on cards
// and buttons, a softly lit sidebar, slim scrollbars. Pure CSS added once to the page, so it costs
// nothing on phones (native) and is skipped on the vivid site. Respects "reduce motion".
import { Platform } from 'react-native';
import { VIVID } from '../theme/design';

const CSS = `
html { scroll-behavior: smooth; -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale; text-rendering: optimizeLegibility; }
::selection { background: #d8e6b7; color: #0d3b2b; }
[data-card] { transition: box-shadow 280ms cubic-bezier(.2,.8,.2,1), transform 280ms cubic-bezier(.2,.8,.2,1), border-color 280ms ease; }
@media (hover: hover) {
  [data-card]:hover { box-shadow: 0 2px 4px rgba(20,44,32,.06), 0 18px 40px -10px rgba(20,44,32,.16); border-color: #dfe3d2; }
  [data-lift]:hover { transform: translateY(-2px); }
  [data-side-item]:hover { background-color: rgba(255,255,255,.08); }
}
[role="button"], [role="tab"] { transition: transform 160ms ease, opacity 160ms ease, background-color 220ms ease, box-shadow 220ms ease, border-color 220ms ease; }
[role="button"]:active, [role="tab"]:active { transform: scale(.98); }
[role="button"]:focus-visible, [role="tab"]:focus-visible, input:focus-visible { outline: 3px solid rgba(166,201,109,.7); outline-offset: 2px; }
input { transition: border-color 200ms ease, box-shadow 200ms ease; }
input:focus { box-shadow: 0 0 0 4px rgba(166,201,109,.25); }
[data-side] { background-image: linear-gradient(170deg, rgba(255,255,255,.07) 0%, rgba(255,255,255,0) 40%, rgba(0,0,0,.18) 100%); }
* { scrollbar-width: thin; scrollbar-color: rgba(13,59,43,.25) transparent; }
@keyframes vpp-sheen { from { transform: translateX(-120%) skewX(-18deg); } to { transform: translateX(260%) skewX(-18deg); } }
[data-sheen] { animation: vpp-sheen 7s ease-in-out 1.2s infinite; }
/* printing bag tags: only the [data-print] area goes on paper */
@page { size: A4; margin: 8mm; }
[data-print], [data-print] * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
@media print {
  body * { visibility: hidden !important; }
  [data-print], [data-print] * { visibility: visible !important; }
  [data-print] { position: absolute !important; left: 0; top: 0; width: 100% !important; box-shadow: none !important; }
  [data-tag] { break-inside: avoid; page-break-inside: avoid; }
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}
`;

let done = false;

/** Adds the stylesheet once (website, classic design only). */
export function useWebPolish(): void {
  if (done || VIVID || Platform.OS !== 'web' || typeof document === 'undefined') return;
  done = true;
  const el = document.createElement('style');
  el.setAttribute('data-vpp', 'polish');
  el.textContent = CSS;
  document.head.appendChild(el);
}

/** `dataSet` props for react-native-web (data-* attributes the stylesheet above targets). */
export const dataAttr = (set: Record<string, string>): object => (Platform.OS === 'web' && !VIVID ? { dataSet: set } : {});
