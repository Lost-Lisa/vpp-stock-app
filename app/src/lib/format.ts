// Indian number/date formatting. Written by hand: Hermes' Intl support for en-IN
// is not guaranteed on every device, and the grouping rule is simple.

export function groupIN(value: number): string {
  const negative = value < 0;
  const digits = Math.abs(Math.round(value)).toString();
  let out = digits;
  if (digits.length > 3) {
    const last3 = digits.slice(-3);
    const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    out = `${rest},${last3}`;
  }
  return negative ? `-${out}` : out;
}

export const rupee = (value: number): string =>
  value < 0 ? `−₹${groupIN(-value)}` : `₹${groupIN(value)}`;

// ₹3.3 लाख style for big totals; plain grouping below one lakh.
export function rupeeShort(value: number): string {
  const abs = Math.abs(value);
  if (abs < 100000) return rupee(value);
  const lakh = Math.round(abs / 10000) / 10;
  return `${value < 0 ? '−' : ''}₹${lakh} लाख`;
}

/** Parses user input like "15,000" or "₹6,500" into a number (NaN → 0). */
export function parseAmount(input: string): number {
  const cleaned = input.replace(/[^\d.]/g, '');
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : 0;
}

const HI_MONTHS = [
  'जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून',
  'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस',
];
const HI_MONTHS_LONG = [
  'जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर',
];
const EN_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export const hiDateShort = (d: Date): string => `${d.getDate()} ${HI_MONTHS[d.getMonth()]}`;
export const hiDateLong = (d: Date): string =>
  `${d.getDate()} ${HI_MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
export const enMonth = (d: Date): string => EN_MONTHS[d.getMonth()];

export function timeLabel(d: Date): string {
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export const isSameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export const isSameMonth = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();

export const newId = (): string =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
