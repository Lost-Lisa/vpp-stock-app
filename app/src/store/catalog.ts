import { ExpenseCategory, GroupId, PayMode, PermKey, Perms, Product, ProductCategory, ProductId, RejectReason, Vehicle } from './types';

/** Colours a product can come in (the drawing on the product uses `hex`). */
export const COLOURS: { id: string; hi: string; en: string; hex: string }[] = [
  { id: 'red', hi: 'लाल', en: 'Red', hex: '#d63a34' },
  { id: 'blue', hi: 'नीला', en: 'Blue', hex: '#2f6fd1' },
  { id: 'green', hi: 'हरा', en: 'Green', hex: '#2e9b4f' },
  { id: 'yellow', hi: 'पीला', en: 'Yellow', hex: '#f0c22b' },
  { id: 'pink', hi: 'गुलाबी', en: 'Pink', hex: '#e06aa6' },
  { id: 'orange', hi: 'नारंगी', en: 'Orange', hex: '#ee8530' },
  { id: 'purple', hi: 'बैंगनी', en: 'Purple', hex: '#8a55c4' },
  { id: 'white', hi: 'सफ़ेद', en: 'White', hex: '#f4f4f0' },
  { id: 'black', hi: 'काला', en: 'Black', hex: '#2b2b2b' },
  { id: 'natural', hi: 'नेचुरल', en: 'Natural', hex: '#e9e4cf' },
];
export const colourById = (id?: string) => COLOURS.find((c) => c.id === id);

const mug = (c: string, hi: string, en: string): Product => ({
  id: `mug-1l-${c}`,
  nameHi: `मग 1 लीटर ${hi}`,
  nameEn: `Mug 1L ${en}`,
  note: `1 लीटर · ${en.toLowerCase()}`,
  unit: 'pcs',
  category: 'mug',
  colour: c,
  courses: 3,
  lowStockAt: 200,
  rateUnit: 'perPiece',
  defaultRate: 0,
});
const cap = (c: string, hi: string, en: string): Product => ({
  id: `cap-96-${c}`,
  nameHi: `96 ढक्कन ${hi}`,
  nameEn: `96 Cap ${en}`,
  note: `96 mm · ${en.toLowerCase()}`,
  unit: 'pcs',
  category: 'cap',
  colour: c,
  courses: 3,
  lowStockAt: 1000,
  rateUnit: 'perPiece',
  defaultRate: 0,
});

// VPP – Virendra Plastic Products. Every colour is its own product, so each colour has its own stock.
// Since schema 3 the list lives in the database (meta/catalog) and the admin can edit it (More →
// Products → add another colour); this built-in copy is the starting list and the fallback.
export const BUILTIN_PRODUCTS: Product[] = [
  mug('red', 'लाल', 'Red'),
  mug('blue', 'नीला', 'Blue'),
  mug('green', 'हरा', 'Green'),
  mug('yellow', 'पीला', 'Yellow'),
  mug('pink', 'गुलाबी', 'Pink'),
  cap('red', 'लाल', 'Red'),
  cap('blue', 'नीला', 'Blue'),
  cap('green', 'हरा', 'Green'),
  cap('yellow', 'पीला', 'Yellow'),
  cap('white', 'सफ़ेद', 'White'),
];

/**
 * Built-in products added after a database already had its own list. An admin's app adds each one
 * once (see topUpCatalog in migrations.ts); if the admin later hides it, it stays hidden.
 */
export const ADDED_LATER: ProductId[] = [];

let all: Product[] = BUILTIN_PRODUCTS.slice();
/** Products shown in lists and pickers (not hidden). Updated in place when the catalog loads. */
export const PRODUCTS: Product[] = all.filter((p) => !p.hidden);

/** Called by the store whenever meta/catalog is read. */
export function setCatalog(list: Product[] | null): void {
  all = list && list.length ? list : BUILTIN_PRODUCTS.slice();
  PRODUCTS.splice(0, PRODUCTS.length, ...all.filter((p) => !p.hidden));
}
/** Every product including hidden ones (admin product list). */
export const allProducts = (): Product[] => all;

/** Never undefined: an unknown id (e.g. from a newer phone) still renders. */
export const productById = (id: ProductId): Product =>
  all.find((p) => p.id === id) ??
  BUILTIN_PRODUCTS.find((p) => p.id === id) ?? {
    id,
    nameHi: id,
    nameEn: id,
    note: '',
    unit: 'pcs',
    category: 'other',
    courses: 2,
    lowStockAt: 0,
    rateUnit: 'perPiece',
    defaultRate: 0,
  };

export const categoryOf = (p: Product): ProductCategory => p.category ?? 'other';

export const PRODUCT_CATEGORIES: { id: ProductCategory; hi: string; en: string }[] = [
  { id: 'mug', hi: 'मग', en: 'Mugs' },
  { id: 'cap', hi: 'ढक्कन', en: 'Caps' },
  { id: 'other', hi: 'अन्य', en: 'Other' },
];

/** Icons the admin can pick for a product without a photo. */
export const PRODUCT_ICONS = ['cube', 'cylinder', 'package', 'shapes', 'square', 'stack', 'grid-four', 'rows', 'drop', 'ruler', 'toolbox'] as const;

export const EXPENSE_CATEGORIES: { id: ExpenseCategory; hi: string; en: string }[] = [
  { id: 'electricity', hi: 'बिजली बिल', en: 'Electricity' },
  { id: 'labour', hi: 'मज़दूरी', en: 'Labour wages' },
  { id: 'repair', hi: 'मोल्ड / मशीन मरम्मत', en: 'Mould / machine repair' },
  { id: 'diesel', hi: 'डीज़ल / भाड़ा', en: 'Diesel / transport' },
  { id: 'other', hi: 'अन्य', en: 'Other' },
];

export const categoryLabel = (id: ExpenseCategory) =>
  EXPENSE_CATEGORIES.find((c) => c.id === id) ?? EXPENSE_CATEGORIES[4];

export const PAY_MODES: { id: PayMode; hi: string; en: string }[] = [
  { id: 'cash', hi: 'नकद', en: 'Cash' },
  { id: 'upi', hi: 'UPI', en: 'UPI' },
  { id: 'bank', hi: 'बैंक', en: 'Bank' },
];

export const VEHICLES: { id: Vehicle; hi: string }[] = [
  { id: 'tempo', hi: 'टेम्पो / पिकअप' },
  { id: 'truck', hi: 'ट्रक' },
  { id: 'self', hi: 'ग्राहक ख़ुद ले गया' },
];

export const vehicleLabel = (v: Vehicle) => VEHICLES.find((x) => x.id === v)?.hi ?? String(v);

export const halfLabel = (h?: number) => (h === 2 ? 'दूसरा हाफ़ · 2nd half' : 'पहला हाफ़ · 1st half');

export const REJECT_REASONS: { id: RejectReason; label: string }[] = [
  { id: 'breakage', label: 'टूट-फूट · Breakage' },
  { id: 'quality', label: 'खराब माल · Quality reject' },
  { id: 'other', label: 'अन्य · Other' },
];

export const PERM_LIST: { id: PermKey; hi: string; en: string }[] = [
  { id: 'production', hi: 'उत्पादन जोड़ना', en: 'Add production' },
  { id: 'stockAdd', hi: 'स्टॉक जोड़ना / रिजेक्ट', en: 'Add stock / reject' },
  { id: 'sales', hi: 'बिक्री जोड़ना', en: 'Add sales' },
  { id: 'payments', hi: 'भुगतान जोड़ना', en: 'Add payments' },
  { id: 'expenses', hi: 'खर्च जोड़ना', en: 'Add expenses' },
  { id: 'seeMoney', hi: 'पैसों का हिसाब देखना', en: 'See money totals' },
  { id: 'enterForOthers', hi: 'दूसरों की तरफ़ से एंट्री', en: 'Enter for others' },
  { id: 'settle', hi: 'साझेदारों को पैसे लौटाना', en: 'Settle partner dues' },
  { id: 'setPrices', hi: 'रेट तय करना', en: 'Set prices' },
  { id: 'materials', hi: 'कच्चा माल: खरीद और खपत', en: 'Raw material: purchases & use' },
];

const ALL: Perms = { production: true, stockAdd: true, sales: true, payments: true, expenses: true, seeMoney: true, enterForOthers: true, settle: true, setPrices: true, materials: true };
const MANAGER: Perms = { ...ALL, setPrices: false };
export const GROUPS: { id: GroupId; hi: string; en: string; perms: Perms }[] = [
  { id: 'owner', hi: 'मालिक', en: 'Owner', perms: ALL },
  { id: 'manager', hi: 'मैनेजर', en: 'Manager', perms: MANAGER },
  { id: 'sales', hi: 'बिक्री', en: 'Sales', perms: { sales: true, payments: true, seeMoney: true } },
  { id: 'worker', hi: 'मज़दूर', en: 'Worker', perms: { production: true } },
  { id: 'viewer', hi: 'सिर्फ़ देखना', en: 'Viewer', perms: { seeMoney: true } },
  { id: 'custom', hi: 'अपने हिसाब से', en: 'Custom', perms: {} },
];
export const groupById = (id: GroupId) => GROUPS.find((g) => g.id === id) ?? GROUPS[5];

export const DEFAULT_PARTNERS = [
  { id: 'p-owner', nameHi: 'मालिक', roleHi: 'मालिक', roleEn: 'Owner' },
  { id: 'p-partner', nameHi: 'साझेदार', roleHi: 'साझेदार', roleEn: 'Partner' },
];
