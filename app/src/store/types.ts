/** Built-in ids: mug-1l-<colour>, cap-96-<colour>. Products the admin adds get their own ids. */
export type ProductId = string;

export type ProductCategory = 'mug' | 'cap' | 'other';

export type RateUnit = 'per1000' | 'perPiece';

export interface Product {
  id: ProductId;
  nameHi: string;
  nameEn: string;
  /** short details shown under the name (size, colour…) */
  note: string;
  unit: string;
  category?: ProductCategory;
  /** colour id from COLOURS (catalog.ts); each colour is its own product with its own stock */
  colour?: string;
  /** stack icon height (courses drawn) */
  courses: number;
  /** below this on-hand count the product is flagged "Low" */
  lowStockAt: number;
  rateUnit: RateUnit;
  /** suggested rate pre-filled in the sale form (0 = none) */
  defaultRate: number;
  /** icon shown when there is no photo (Phosphor name) */
  icon?: string;
  /** productPhotos/{photoId}: small JPEG added by the admin */
  photoId?: string;
  /** hidden products keep their history but leave lists and pickers */
  hidden?: boolean;
  /** removed by the admin: gone from every list; old records still show its name */
  deleted?: boolean;
  /** group it belongs to (e.g. "Mug 1L"); each colour is one product in the group (schema 4) */
  groupId?: string;
  /** quality batch inside the group; missing = the group's standard batch */
  batchId?: string;
}

/** Quality of a batch: the label shown on stock, price list and products. */
export type BatchQuality = 'standard' | 'premium' | 'economy' | 'other';

/**
 * A quality grade inside a group, e.g. Standard (normal PP), Premium (virgin PP), Economy (with
 * regrind). Every colour of the group is in one batch; the batch rate is the sale rate of all its
 * colours. The rate itself lives in meta/prices per product, so older apps keep working.
 */
export interface Batch {
  id: string;
  name: string;
  nameHi?: string;
  quality: BatchQuality;
  /** material it is made from (raw material id, e.g. pp, hdpe, regrind) */
  materialId?: string;
  materialSize?: string;
  /** type of that material (Virgin, Medium, Low …): the batch is named after it */
  materialType?: string;
  note?: string;
  /** the group's normal batch: new colours join it and a group rate update applies to it */
  standard?: boolean;
}

/** Products that are the same item in different colours ("Mug 1L" → Red, Blue, Green …). */
export interface ProductGroup {
  id: string;
  nameHi: string;
  nameEn: string;
  category: ProductCategory;
  batches: Batch[];
  /** planned output per working day, all colours together (order planning); 0/missing = use history */
  dailyCapacity?: number;
  /** pieces one bag holds (packing production into tagged bags) */
  bagSize?: number;
}

export type Via =
  | { channel: 'app'; label: string }
  | { channel: 'whatsapp'; label: string }
  | { channel: 'sheet'; label: string };

/** Stock only goes up by production/stock-add/opening and down by sale/rejection (breakage = old name). */
export type MovementType = 'opening' | 'production' | 'stock-add' | 'sale' | 'rejection' | 'breakage';
export type Half = 1 | 2;
export type RejectReason = 'breakage' | 'quality' | 'other';

/** Who did it: byUid typed it in; forUid is who actually produced (when entered on someone's behalf). */
export interface Stamp {
  at: string; // ISO, client clock
  byUid: string;
  byName: string;
  via: Via;
}

export interface Movement extends Stamp {
  id: string;
  productId: ProductId;
  type: MovementType;
  qty: number; // always positive; sign comes from `type`
  half?: Half;
  forUid?: string;
  forName?: string;
  reason?: RejectReason;
  note?: string;
  refId?: string; // sale id for sale movements
  /** production entries wait for an approver; stock counts them at once, a rejection takes them back out */
  approval?: 'pending' | 'approved' | 'rejected';
  approvedBy?: string;
  approvedAt?: string;
  machineName?: string;
}

export type Vehicle = 'tempo' | 'truck' | 'self';
/** pending = nothing delivered yet, partial = some loads gone, delivered = full order delivered ('transit' = v1). */
export type SaleStatus = 'pending' | 'partial' | 'delivered' | 'transit';

export interface Sale extends Stamp {
  id: string;
  /** a bill by someone without sales approval waits; no goods leave until approved (missing = approved) */
  approval?: 'pending' | 'approved' | 'rejected';
  customerId: string;
  customer: string;
  productId: ProductId;
  qty: number; // ordered
  rate: number;
  goodsTotal?: number; // qty × rate (v2)
  deliveryFee?: number; // v2
  total: number; // goods + delivery fee
  received: number; // paid at the time of sale
  deliveredQty?: number; // v2; missing on v1 sales = fully delivered at sale time
  vehicle: Vehicle;
  trips: number;
  status: SaleStatus;
  /** closed by Finish: delivered in full and paid (from the customer's payments) */
  finished?: boolean;
  geo?: { lat: number; lon: number };
  driverId?: string;
  driver?: string;
  challanNo?: string;
  /** billed sales (schema 4+): B2B / B2C, GST and the invoice the line belongs to */
  type?: 'b2b' | 'b2c';
  gstRate?: number;
  taxable?: number;
  tax?: number;
  invoiceId?: string;
  invoiceNo?: string;
  orderId?: string;
}

/** One load sent against an order. */
export interface Delivery extends Stamp {
  id: string;
  saleId: string;
  customerId: string;
  customer: string;
  productId: ProductId;
  qty: number;
  vehicle: Vehicle;
  trips: number;
  driverId?: string;
  driver?: string;
  driverPhone?: string;
}

export interface Driver {
  id: string;
  name: string;
  phone: string;
  vehicleNo?: string;
  active: boolean;
}

export type PayMode = 'cash' | 'upi' | 'bank';

export interface Payment extends Stamp {
  id: string;
  customerId: string;
  customer: string;
  amount: number;
  mode: PayMode;
  saleId?: string;
  /** when the money actually moved, as written on the bank / UPI slip (local "YYYY-MM-DD HH:MM") */
  paidOn?: string;
  /** UTR / UPI / cheque number */
  ref?: string;
  /** bank or UPI app it came through */
  bank?: string;
  note?: string;
  /** paymentProofs/{id}: compressed photo or screenshot of the transaction */
  proofId?: string;
  /** cash: who took the money in hand (they hold it until a cash deposit) */
  receivedBy?: string;
  receivedByName?: string;
  /** missing = fine; pending = slip mismatch / reversal asked, waits for Finance; rejected = reversed */
  approval?: 'pending' | 'approved' | 'rejected';
  /** what did not match on the slip */
  issues?: string[];
  slip?: { amount?: number | null; ref?: string | null; payer?: string | null };
  reversalRequest?: { by: string; at: string; reason: string } | null;
  reversed?: boolean;
  reversedBy?: string;
  reversedAt?: string;
  reversalReason?: string;
}

/** Cash someone was holding, paid into the firm's bank account. */
export interface CashDeposit extends Stamp {
  id: string;
  amount: number;
  /** who handed the cash over */
  fromUid?: string;
  fromName: string;
  bank?: string;
  ref?: string;
  paidOn?: string;
  note?: string;
  proofId?: string;
}

export interface PaymentDetails {
  paidOn?: string;
  ref?: string;
  bank?: string;
  note?: string;
  /** JPEG data URL */
  proof?: string;
  receivedBy?: string;
  receivedByName?: string;
  /** what the OCR read off the slip (checked against the entry) */
  slip?: { amount?: number; ref?: string; payer?: string };
}

export type ExpenseCategory = 'diesel' | 'electricity' | 'labour' | 'repair' | 'other';

export interface Expense extends Stamp {
  id: string;
  category: ExpenseCategory;
  note?: string;
  amount: number;
  paidBy: string; // partner id, or 'other' (someone outside the partners paid on the firm's behalf)
  /** who paid when paidBy is 'other' */
  paidByName?: string;
}

export interface Repayment extends Stamp {
  id: string;
  partnerId: string;
  amount: number;
}

export interface Partner {
  id: string;
  nameHi: string;
  roleHi: string;
  roleEn: string;
}

export interface Customer {
  id: string;
  name: string;
  nameLower?: string;
  phone?: string;
  address?: string; // one short line, max 50 characters
  sold: number;
  paid: number;
  due?: number; // sold − paid, kept as a counter so the biggest dues can be queried
  lastAt?: string;
  gstin?: string;
  stateCode?: string;
  billAddress?: string;
}

export interface PriceList {
  /** rate per 1,000 for per1000 products, per piece otherwise */
  prices: Partial<Record<ProductId, number>>;
  deliveryFee?: number; // default fee per load
}

// ---- people & permissions ----
export type PermKey =
  | 'production' | 'stockAdd' | 'sales' | 'payments' | 'expenses' | 'seeMoney' | 'enterForOthers' | 'settle' | 'setPrices'
  // raw material purchases & use
  | 'materials'
  // finer access (unset = follows the older permission it came from, see PERM_FALLBACK)
  | 'orders' | 'bags' | 'billing' | 'deliver' | 'recipes' | 'reports' | 'trials' | 'approve' | 'apProduction' | 'apOrders' | 'apSales' | 'apAmount' | 'apStock' | 'apTrials';
export type Perms = Partial<Record<PermKey, boolean>>;
export type GroupId = 'owner' | 'manager' | 'approver' | 'approverProd' | 'approverSales' | 'finance' | 'sales' | 'worker' | 'viewer' | 'custom';
export type MemberStatus = 'pending' | 'active' | 'disabled';

export interface Member {
  id: string; // = auth uid
  name: string;
  username?: string;
  email?: string;
  role: 'admin' | 'member';
  group: GroupId;
  perms: Perms;
  status: MemberStatus;
  photo?: string; // small jpeg data URL
  provider: 'google' | 'pin';
  createdAt?: string;
}

/** Private details, readable only by the person and admins. */
export interface Profile {
  id: string;
  phone?: string;
  address?: string;
  dob?: string;
  emergency?: string;
  notes?: string;
}

export interface AppMeta {
  schemaVersion: number;
  firmName: string;
  /** Entries before this day (YYYY-MM-DD) are ignored everywhere. */
  dataStartDate: string;
  halfCutoffHour: number;
}

export interface Totals {
  stock: Partial<Record<ProductId, number>>;
  partners: Record<string, { spent?: number; returned?: number }>;
  since?: string;
}

export interface AppData {
  meta: AppMeta | null;
  /** meta/catalog (null = not in the database yet → built-in list) */
  catalog: Product[] | null;
  /** meta/catalog.groups (null = not saved yet → worked out from the product names) */
  groups: ProductGroup[] | null;
  /** changes when an admin resets data; phones then drop their saved lists */
  resetAt?: string;
  totals: Totals;
  prices: PriceList;
  /** all-time sales and payments (since the data start date) */
  money: { sold: number; paid: number };
  members: Member[];
  partners: Partner[];
  drivers: Driver[];
  /** top 10 customers with dues (never the whole list) */
  customers: Customer[];
  /** recent entries only (see store window) */
  movements: Movement[];
  sales: Sale[];
  deliveries: Delivery[];
  payments: Payment[];
  expenses: Expense[];
  repayments: Repayment[];
}
