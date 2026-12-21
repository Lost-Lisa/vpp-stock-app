// Reads a payment screenshot in the browser (Tesseract.js from the jsDelivr CDN). Loaded only when first
// used; the browser caches the script, and Tesseract keeps the English data in IndexedDB, so later reads
// start fast and work without downloading again. Nothing is sent to a server: the image stays on the device.
const SRC = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

interface TesseractLike {
  recognize: (img: string, lang: string) => Promise<{ data: { text: string } }>;
}
let loading: Promise<TesseractLike> | null = null;

function load(): Promise<TesseractLike> {
  const w = globalThis as unknown as { Tesseract?: TesseractLike; document?: Document };
  if (w.Tesseract) return Promise.resolve(w.Tesseract);
  if (!w.document) return Promise.reject(new Error('Reading slips works on the website only'));
  loading ??= new Promise((resolve, reject) => {
    const s = w.document!.createElement('script');
    s.src = SRC;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.onload = () => (w.Tesseract ? resolve(w.Tesseract) : reject(new Error('Reader did not load')));
    s.onerror = () => {
      loading = null;
      reject(new Error('Could not load the reader (no internet?)'));
    };
    w.document!.head.appendChild(s);
  });
  return loading;
}

export interface SlipFields {
  amount?: number;
  ref?: string;
  paidOn?: string;
  bank?: string;
  /** who paid (sender name on the slip), when it can be read */
  payer?: string;
  text: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const BANKS = ['SBI', 'State Bank', 'HDFC', 'ICICI', 'Axis', 'Kotak', 'Bank of Baroda', 'Punjab National', 'PNB', 'Canara', 'Union Bank', 'Indian Bank', 'Yes Bank', 'IDFC', 'Bank of India', 'Central Bank', 'Paytm', 'PhonePe', 'Google Pay', 'GPay', 'BHIM', 'Amazon Pay'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** Picks the amount, UTR / reference, date-time and bank or app out of the slip text. */
export function parseSlip(text: string): SlipFields {
  const t = text.replace(/[|]/g, ' ');
  const out: SlipFields = { text };
  // OCR often reads ₹ as %, z, 2 or &: accept those right before an Indian-grouped amount
  const amt =
    t.match(/(?:₹|rs\.?|inr|amount[^0-9\n]{0,12})\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ??
    t.match(/(?:^|\s)[%z&]\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+\.[0-9]{2})\b/im) ??
    t.match(/^\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?)\s*$/m);
  if (amt) out.amount = Number(amt[1].replace(/,/g, '')) || undefined;
  const ref = t.match(/(?:utr|upi\s*ref(?:erence)?|ref(?:erence)?\.?\s*(?:no|number|id)?|transaction\s*id|txn\s*id)[^A-Za-z0-9\n]{0,6}([A-Za-z0-9]{8,24})/i) ?? t.match(/\b(\d{12})\b/);
  if (ref) out.ref = ref[1];
  let day: Date | undefined;
  const d1 = t.match(/\b(\d{1,2})[\s-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,-]*(\d{2,4})/i);
  const d2 = t.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (d1) day = new Date(Number(d1[3].length === 2 ? `20${d1[3]}` : d1[3]), MONTHS.indexOf(d1[2].toLowerCase().slice(0, 3)), Number(d1[1]));
  else if (d2) day = new Date(Number(d2[3].length === 2 ? `20${d2[3]}` : d2[3]), Number(d2[2]) - 1, Number(d2[1]));
  const tm = t.match(/\b(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?/i);
  if (day && !isNaN(day.getTime())) {
    let h = tm ? Number(tm[1]) : 0;
    if (tm?.[3]) h = (h % 12) + (tm[3].toLowerCase() === 'pm' ? 12 : 0);
    out.paidOn = `${day.getFullYear()}-${p2(day.getMonth() + 1)}-${p2(day.getDate())}${tm ? ` ${p2(h)}:${tm[2]}` : ''}`;
  }
  // sender: "From NAME", "Paid by NAME", "Received from NAME", "Sender NAME" (stop at a line end or account / UPI id)
  const payer = t.match(/(?:^|\n)\s*(?:from|paid\s*by|received\s*from|sender(?:\s*name)?|debited\s*from)\s*[:\-]?\s*([A-Za-z][A-Za-z .]{2,40})/i);
  if (payer) out.payer = payer[1].replace(/\s+/g, ' ').trim();
  const bank = BANKS.find((b) => new RegExp(`\\b${b}\\b`, 'i').test(t));
  if (bank) out.bank = bank;
  return out;
}

export async function readSlip(image: string): Promise<SlipFields> {
  const T = await load();
  const { data } = await T.recognize(image, 'eng');
  return parseSlip(data.text ?? '');
}

/** Name words that must match (ignores M/s, Mr, firm suffixes and very short words). */
const words = (n: string) =>
  n
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['mrs', 'shri', 'smt', 'traders', 'trading', 'enterprises', 'and', 'pvt', 'ltd', 'the', 'company'].includes(w));

/** True when the slip's payer name shares a real word with the customer name (or one of its aliases). */
export function nameMatches(payer: string, names: string[]) {
  const p = new Set(words(payer));
  return names.some((n) => words(n).some((w) => p.has(w)));
}

/** What does not match between the slip and the entry; the caller adds the duplicate-reference check. */
export function slipIssues(slip: SlipFields | undefined, entry: { amount: number; names: string[]; ref?: string }): string[] {
  if (!slip) return [];
  const out: string[] = [];
  if (!slip.amount && !slip.ref) out.push('Slip could not be read (no amount or reference)');
  if (slip.amount && Math.abs(slip.amount - entry.amount) >= 1) out.push(`Amount on slip ₹${slip.amount} ≠ entered ₹${entry.amount}`);
  if (slip.ref && entry.ref && slip.ref.toUpperCase() !== entry.ref.trim().toUpperCase()) out.push(`Reference on slip ${slip.ref} ≠ entered ${entry.ref}`);
  if (slip.payer && entry.names.length && !nameMatches(slip.payer, entry.names)) out.push(`Payer on slip "${slip.payer}" ≠ customer ${entry.names[0]}`);
  return out;
}
