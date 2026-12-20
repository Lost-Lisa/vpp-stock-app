import { backend } from './backend';

/** Opens a payment's saved screenshot in a new tab (web). */
export async function openProof(id: string) {
  const w = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  const d = await backend.getDoc('paymentProofs', id).catch(() => null);
  const src = typeof d?.data === 'string' && d.data.startsWith('data:image/') ? d.data : '';
  if (!w) return;
  w.document.title = 'Payment proof';
  const img = w.document.createElement('img');
  img.style.maxWidth = '100%';
  if (src) img.src = src;
  else w.document.body.textContent = 'Proof not found';
  w.document.body.appendChild(img);
}

