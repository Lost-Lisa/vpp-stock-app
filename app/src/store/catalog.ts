import { Batch, BatchQuality, ExpenseCategory, GroupId, PayMode, PermKey, Perms, Product, ProductCategory, ProductGroup, ProductId, RejectReason, Vehicle } from './types';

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

/** Id of the standard batch every group starts with. */
export const STD = 'std';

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
  groupId: 'g-mug-1l',
  batchId: STD,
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
  groupId: 'g-cap-96',
  batchId: STD,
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
export const PRODUCTS: Product[] = all.filter((p) => !p.hidden && !p.deleted);
/** Groups (Mug 1L, 96 Cap …) with their batches. Updated in place when the catalog loads. */
export const PRODUCT_GROUPS: ProductGroup[] = [];
const groupOfId = new Map<ProductId, string>();

/** Called by the store whenever meta/catalog is read. */
export function setCatalog(list: Product[] | null, groups?: ProductGroup[] | null): void {
  all = list && list.length ? list : BUILTIN_PRODUCTS.slice();
  PRODUCTS.splice(0, PRODUCTS.length, ...all.filter((p) => !p.hidden && !p.deleted));
  const g = resolveGroups(all, groups ?? null);
  // a coloured product in a group with batch types is named "<group> <batch> <colour>" ("Mug 1L Virgin Red")
  all = all.map((p) => {
    const c = colourById(p.colour);
    const grp = g.groups.find((x) => x.id === g.byProduct.get(p.id));
    if (!c || !grp) return p;
    const b = grp.batches.find((x) => x.id === p.batchId) ?? grp.batches.find((x) => x.standard) ?? grp.batches[0];
    if (!b || !(grp.batches.length > 1 || b.materialType)) return p;
    return { ...p, nameEn: `${grp.nameEn} ${b.name} ${c.en}`, nameHi: `${grp.nameHi || grp.nameEn} ${b.nameHi || b.name} ${c.hi}` };
  });
  PRODUCTS.splice(0, PRODUCTS.length, ...all.filter((p) => !p.hidden && !p.deleted));
  PRODUCT_GROUPS.splice(0, PRODUCT_GROUPS.length, ...g.groups);
  groupOfId.clear();
  for (const [k, v] of g.byProduct) groupOfId.set(k, v);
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

// ---- groups and batches ----

/** Name without its colour word: "Mug 1L Red" → "Mug 1L". */
export const baseName = (name: string, colour?: string) => {
  const c = colourById(colour);
  if (!c) return name.trim();
  return name.replace(new RegExp(`\\s*(${c.hi}|${c.en})\\s*$`, 'i'), '').trim();
};

const slug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';

export const QUALITIES: { id: BatchQuality; hi: string; en: string }[] = [
  { id: 'standard', hi: 'स्टैंडर्ड', en: 'Standard' },
  { id: 'premium', hi: 'प्रीमियम', en: 'Premium' },
  { id: 'economy', hi: 'इकॉनमी', en: 'Economy' },
  { id: 'other', hi: 'अन्य', en: 'Other' },
];
export const qualityLabel = (q?: BatchQuality) => QUALITIES.find((x) => x.id === q) ?? QUALITIES[0];

/** The batch a new group starts with: normal material, standard quality. */
export const standardBatch = (category: ProductCategory): Batch => ({
  id: STD,
  name: 'Standard',
  nameHi: 'स्टैंडर्ड',
  quality: 'standard',
  materialId: category === 'other' ? undefined : 'pp',
  standard: true,
});

export const BUILTIN_GROUPS: ProductGroup[] = [
  { id: 'g-mug-1l', nameHi: 'मग 1 लीटर', nameEn: 'Mug 1L', category: 'mug', batches: [standardBatch('mug')] },
  { id: 'g-cap-96', nameHi: '96 ढक्कन', nameEn: '96 Cap', category: 'cap', batches: [standardBatch('cap')] },
];

/**
 * Groups for a product list. Saved groups come first; a product without a (known) group joins the
 * group with the same name minus colour, or starts its own. Works on databases saved before groups
 * existed, so nothing has to be written for the app to show groups.
 */
export function resolveGroups(list: Product[], saved: ProductGroup[] | null): { groups: ProductGroup[]; byProduct: Map<ProductId, string> } {
  const groups: ProductGroup[] = (saved && saved.length ? saved : BUILTIN_GROUPS).map((g) => ({ ...g, batches: g.batches?.length ? g.batches : [standardBatch(g.category)] }));
  const byProduct = new Map<ProductId, string>();
  for (const p of list) {
    let g = p.groupId ? groups.find((x) => x.id === p.groupId) : undefined;
    if (!g) {
      const en = baseName(p.nameEn, p.colour);
      const cat = categoryOf(p);
      g = groups.find((x) => x.category === cat && x.nameEn.toLowerCase() === en.toLowerCase());
      if (!g) {
        let id = p.groupId ?? `g-${slug(en)}`;
        while (groups.some((x) => x.id === id)) id = `${id}-x`;
        g = { id, nameHi: baseName(p.nameHi, p.colour), nameEn: en, category: cat, batches: [standardBatch(cat)] };
        groups.push(g);
      }
    }
    byProduct.set(p.id, g.id);
  }
  return { groups, byProduct };
}

export const productGroupById = (id?: string): ProductGroup | undefined => PRODUCT_GROUPS.find((g) => g.id === id);

/** The group a product is in (always found once the catalog is loaded). */
export const groupOf = (p: Product | ProductId): ProductGroup => {
  const prod = typeof p === 'string' ? productById(p) : p;
  const g = productGroupById(groupOfId.get(prod.id) ?? prod.groupId);
  if (g) return g;
  const cat = categoryOf(prod);
  return { id: `g-${prod.id}`, nameHi: baseName(prod.nameHi, prod.colour), nameEn: baseName(prod.nameEn, prod.colour), category: cat, batches: [standardBatch(cat)] };
};

export const standardOf = (g: ProductGroup): Batch => g.batches.find((b) => b.standard) ?? g.batches[0] ?? standardBatch(g.category);

/** The batch a product is in (its group's standard batch when not set or no longer there). */
export const batchOf = (p: Product | ProductId): Batch => {
  const prod = typeof p === 'string' ? productById(p) : p;
  const g = groupOf(prod);
  return g.batches.find((b) => b.id === prod.batchId) ?? standardOf(g);
};

/** Colours (products) of a group, in catalog order. */
export const productsInGroup = (groupId: string, includeHidden = false): Product[] =>
  (includeHidden ? all.filter((p) => !p.deleted) : PRODUCTS).filter((p) => groupOfId.get(p.id) === groupId);

/** Groups that have at least one visible product, with those products. */
export const visibleGroups = (): { group: ProductGroup; products: Product[] }[] =>
  PRODUCT_GROUPS.map((group) => ({ group, products: productsInGroup(group.id) })).filter((x) => x.products.length > 0);

/** Whether a group's products are named with their batch ("Mug 1L Virgin Red"): more than one batch, or a material type set. */
export const showsBatch = (g: ProductGroup, b: Batch) => g.batches.length > 1 || !!b.materialType;
/** Group + batch, e.g. "Mug 1L Virgin" (just "Mug 1L" for a plain single-batch group). */
export const lineName = (g: ProductGroup, b: Batch, hi = false) => {
  const gn = hi ? g.nameHi || g.nameEn : g.nameEn;
  const bn = hi ? b.nameHi || b.name : b.name;
  return showsBatch(g, b) ? `${gn} ${bn}` : gn;
};
/** Full name of a product: group, batch, colour — "Mug 1L Virgin Red". */
export const productTitle = (p: Product | ProductId, hi = false) => {
  const prod = typeof p === 'string' ? productById(p) : p;
  const g = groupOf(prod);
  const c = colourById(prod.colour);
  if (!c) return hi ? prod.nameHi : prod.nameEn;
  return `${lineName(g, batchOf(prod), hi)} ${hi ? c.hi : c.en}`;
};

/** Products of one batch of a group (the standard batch also takes products with no batch set). */
export const productsInBatch = (g: ProductGroup, batchId: string, includeHidden = false): Product[] =>
  productsInGroup(g.id, includeHidden).filter((p) => batchOf(p).id === batchId);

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
  { id: 'orders', hi: 'ऑर्डर बुक और लक्ष्य', en: 'Order book & targets' },
  { id: 'bags', hi: 'बैग और टैग (भरना, निकालना)', en: 'Bags & tags (pack, take out)' },
  { id: 'billing', hi: 'GST बिल और तुरंत बिक्री', en: 'GST bills & quick sale' },
  { id: 'deliver', hi: 'डिलीवरी दर्ज करना', en: 'Record deliveries' },
  { id: 'recipes', hi: 'कच्चा माल प्रति उत्पाद बदलना', en: 'Edit raw material per product' },
  { id: 'reports', hi: 'रिपोर्ट देखना', en: 'See reports' },
  { id: 'trials', hi: 'मोल्ड ट्रायल', en: 'Mould trials' },
  { id: 'approve', hi: 'सब मंज़ूरियाँ', en: 'All approvals' },
  { id: 'apProduction', hi: 'उत्पादन मंज़ूरी', en: 'Approve production' },
  { id: 'apOrders', hi: 'ऑर्डर मंज़ूरी (नया / रद्द)', en: 'Approve orders (new / cancel)' },
  { id: 'apSales', hi: 'बिक्री मंज़ूरी (माल जाने से पहले)', en: 'Approve sales (before goods leave)' },
  { id: 'apAmount', hi: 'रकम मंज़ूरी (नकद ख़र्च)', en: 'Approve amounts (cash spending)' },
  { id: 'apStock', hi: 'कच्चा माल ऑर्डर / सप्लायर भुगतान मंज़ूरी', en: 'Approve stock orders (raw material, supplier pay)' },
  { id: 'apTrials', hi: 'ट्रायल मंज़ूरी (बुकिंग, बिल)', en: 'Approve trials (booking, invoice)' },
];

/** New permissions nobody has set yet follow the older one they were split from, so nothing changes until the admin decides. */
export const PERM_FALLBACK: Partial<Record<PermKey, (p: Perms) => boolean>> = {
  orders: (p) => !!(p.sales || p.seeMoney || p.payments || p.materials),
  bags: (p) => !!(p.production || p.stockAdd || p.sales),
  billing: (p) => !!p.sales,
  deliver: (p) => !!p.sales,
  recipes: (p) => !!p.materials,
  reports: () => true,
};

const ALL: Perms = { production: true, stockAdd: true, sales: true, payments: true, expenses: true, seeMoney: true, enterForOthers: true, settle: true, setPrices: true, materials: true, orders: true, bags: true, billing: true, deliver: true, recipes: true, reports: true, trials: true, approve: true };
const MANAGER: Perms = { ...ALL, setPrices: false };
export const GROUPS: { id: GroupId; hi: string; en: string; perms: Perms }[] = [
  { id: 'owner', hi: 'मालिक', en: 'Owner', perms: ALL },
  { id: 'manager', hi: 'मैनेजर', en: 'Manager', perms: MANAGER },
  { id: 'approver', hi: 'मंज़ूरी देने वाला (सब)', en: 'Approver (all)', perms: { approve: true, sales: true, seeMoney: true, orders: true, materials: true, trials: true, reports: true } },
  // production side: quantities only, never prices (no seeMoney / sales)
  { id: 'approverProd', hi: 'प्रोडक्शन मैनेजर (मंज़ूरी)', en: 'Production manager', perms: { apProduction: true, apTrials: true, production: true, stockAdd: true, bags: true, trials: true, reports: true, enterForOthers: true } },
  // money side: payments, expenses, cash, raw material purchases and supplier payments
  { id: 'finance', hi: 'हिसाब / फ़ाइनेंस', en: 'Finance / accounts', perms: { payments: true, expenses: true, seeMoney: true, settle: true, materials: true, apAmount: true, apStock: true, reports: true } },
  { id: 'approverSales', hi: 'बिक्री व रकम मंज़ूरी', en: 'Sales approver', perms: { apSales: true, apOrders: true, apAmount: true, sales: true, seeMoney: true, orders: true, reports: true } },
  { id: 'sales', hi: 'बिक्री', en: 'Sales', perms: { sales: true, payments: true, seeMoney: true, orders: true, bags: true, billing: true, deliver: true, reports: true } },
  { id: 'worker', hi: 'मज़दूर', en: 'Worker', perms: { production: true, bags: true } },
  { id: 'viewer', hi: 'सिर्फ़ देखना', en: 'Viewer', perms: { seeMoney: true, reports: true } },
  { id: 'custom', hi: 'अपने हिसाब से', en: 'Custom', perms: {} },
];
export const groupById = (id: GroupId) => GROUPS.find((g) => g.id === id) ?? GROUPS[GROUPS.length - 1];

export const DEFAULT_PARTNERS = [
  { id: 'p-owner', nameHi: 'मालिक', roleHi: 'मालिक', roleEn: 'Owner' },
  { id: 'p-partner', nameHi: 'साझेदार', roleHi: 'साझेदार', roleEn: 'Partner' },
];

// start with the built-in list until the database's catalog is read
setCatalog(null);

/**
 * Current rate of a batch: the rate most of its colours have (they are kept equal; a colour added
 * later or changed by an older app may differ). `mixed` = not all colours have it.
 */
export function batchRateOf(prices: Partial<Record<ProductId, number>>, g: ProductGroup, batchId: string): { rate: number; mixed: boolean } {
  const ps = productsInBatch(g, batchId);
  const count = new Map<number, number>();
  for (const p of ps) {
    const r = prices[p.id] ?? p.defaultRate ?? 0;
    count.set(r, (count.get(r) ?? 0) + 1);
  }
  let rate = 0;
  let n = 0;
  for (const [r, c] of count) if (c > n || (c === n && r > rate)) [rate, n] = [r, c];
  return { rate, mixed: count.size > 1 };
}
