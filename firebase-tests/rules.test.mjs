// Checks firestore.rules against the local emulator. Run: npm run test:rules  (needs Java 11+)
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, deleteDoc, writeBatch, increment } from 'firebase/firestore';
import { readFileSync } from 'node:fs';

const env = await initializeTestEnvironment({
  projectId: 'demo-vpp',
  firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
});
const db = (uid) => env.authenticatedContext(uid).firestore();
const stamp = (uid) => ({ at: new Date().toISOString(), byUid: uid, byName: uid, via: { channel: 'app', label: uid }, createdAt: serverTimestamp() });
let failed = 0;
const check = async (name, p) => {
  try { await p; console.log('  ok  ', name); } catch (e) { failed++; console.log('  FAIL', name, '-', e.message); }
};

// 1. first person sets up the firm
const ALL = { production: true, stockAdd: true, sales: true, payments: true, expenses: true, seeMoney: true, enterForOthers: true };
const owner = db('owner');
const b = writeBatch(owner);
b.set(doc(owner, 'users/owner'), { name: 'Owner', role: 'admin', group: 'owner', perms: ALL, status: 'active', provider: 'google', createdAt: serverTimestamp() });
b.set(doc(owner, 'meta/app'), { schemaVersion: 1, firmName: 'AE', dataStartDate: '2026-12-01', halfCutoffHour: 14 });
b.set(doc(owner, 'meta/stock'), { stock: {}, since: '2026-12-01' });
b.set(doc(owner, 'meta/partnerTotals'), { partners: {}, since: '2026-12-01' });
b.set(doc(owner, 'partners/p-father'), { nameHi: 'पिताजी', roleHi: 'पिताजी', roleEn: 'Father' });
await check('owner can set up the firm', b.commit());

// 2. a second person cannot make themselves admin
const sneaky = db('sneaky');
await check('stranger cannot self-create as admin', assertFails(setDoc(doc(sneaky, 'users/sneaky'), { name: 'X', role: 'admin', group: 'owner', perms: ALL, status: 'active', provider: 'pin' })));
await check('stranger can ask to join (pending)', assertSucceeds(setDoc(doc(sneaky, 'users/sneaky'), { name: 'X', role: 'member', group: 'custom', perms: {}, status: 'pending', provider: 'pin' })));
await check('pending person cannot read stock', assertFails(getDoc(doc(sneaky, 'meta/stock'))));
await check('pending person cannot approve self', assertFails(updateDoc(doc(sneaky, 'users/sneaky'), { status: 'active' })));

// 3. admin adds a worker
await check('admin adds worker', assertSucceeds(setDoc(doc(owner, 'users/worker'), { name: 'Rakesh', role: 'member', group: 'worker', perms: { production: true }, status: 'active', provider: 'pin', createdAt: serverTimestamp() })));
const worker = db('worker');

// 4. production + counter
const prod = writeBatch(worker);
prod.set(doc(worker, 'movements/m1'), { ...stamp('worker'), productId: 'mug-1l-red', type: 'production', qty: 5000, half: 1, forUid: 'worker', forName: 'Rakesh' });
prod.set(doc(worker, 'meta/stock'), { stock: { 'mug-1l-red': increment(5000) } }, { merge: true });
await check('worker adds production', assertSucceeds(prod.commit()));
await check('worker cannot log production for someone else', assertFails(setDoc(doc(worker, 'movements/m2'), { ...stamp('worker'), productId: 'mug-1l-red', type: 'production', qty: 10, forUid: 'owner' })));
await check('worker cannot add stock directly', assertFails(setDoc(doc(worker, 'movements/m3'), { ...stamp('worker'), productId: 'mug-1l-red', type: 'stock-add', qty: 10 })));
await check('worker cannot fake byUid', assertFails(setDoc(doc(worker, 'movements/m4'), { ...stamp('owner'), productId: 'mug-1l-red', type: 'production', qty: 10, forUid: 'worker' })));
await check('entries cannot be edited', assertFails(updateDoc(doc(worker, 'movements/m1'), { qty: 9000 })));
await check('worker cannot delete entries', assertFails(deleteDoc(doc(worker, 'movements/m1'))));
await check('worker cannot read sales', assertFails(getDoc(doc(worker, 'sales/s1'))));
await check('worker cannot add expense', assertFails(setDoc(doc(worker, 'expenses/e1'), { ...stamp('worker'), category: 'diesel', amount: 100, paidBy: 'p-father' })));
await check('worker cannot read partner totals', assertFails(getDoc(doc(worker, 'meta/partnerTotals'))));

// 5. admin sale with payment and counters
const sale = writeBatch(owner);
sale.set(doc(owner, 'sales/s1'), { ...stamp('owner'), customerId: 'c1', customer: 'Sharma', productId: 'mug-1l-red', qty: 2000, rate: 6500, total: 13000, received: 5000, vehicle: 'tempo', trips: 1, status: 'pending' });
sale.set(doc(owner, 'movements/s1-m'), { ...stamp('owner'), productId: 'mug-1l-red', type: 'sale', qty: 2000, refId: 's1' });
sale.set(doc(owner, 'meta/stock'), { stock: { 'mug-1l-red': increment(-2000) } }, { merge: true });
sale.set(doc(owner, 'customers/c1'), { name: 'Sharma', lastAt: new Date().toISOString() }, { merge: true });
sale.set(doc(owner, 'customers/c1'), { sold: increment(13000) }, { merge: true });
sale.set(doc(owner, 'payments/s1-p'), { ...stamp('owner'), customerId: 'c1', customer: 'Sharma', amount: 5000, mode: 'cash', saleId: 's1' });
sale.set(doc(owner, 'customers/c1'), { paid: increment(5000) }, { merge: true });
await check('admin adds sale with payment', assertSucceeds(sale.commit()));
await check('sale status can change', assertSucceeds(updateDoc(doc(owner, 'sales/s1'), { status: 'transit', statusAt: 'x', statusBy: 'owner' })));
await check('sale amount cannot change', assertFails(updateDoc(doc(owner, 'sales/s1'), { total: 1 })));
const exp = writeBatch(owner);
exp.set(doc(owner, 'expenses/e1'), { ...stamp('owner'), category: 'diesel', amount: 3200, paidBy: 'p-father' });
exp.set(doc(owner, 'meta/partnerTotals'), { partners: { 'p-father': { spent: increment(3200) } } }, { merge: true });
await check('admin adds expense', assertSucceeds(exp.commit()));
const stock = await getDoc(doc(owner, 'meta/stock'));
await check('stock counter is 3000', stock.data().stock['mug-1l-red'] === 3000 ? Promise.resolve() : Promise.reject(new Error(JSON.stringify(stock.data()))));

// 6. products: admin edits the list, photos are write-once
await check('admin creates product list', assertSucceeds(setDoc(doc(owner, 'meta/catalog'), { products: [{ id: 'pillar-6ft', nameEn: 'RCC Fencing Pillar 6 ft' }] })));
await check('admin edits product list', assertSucceeds(updateDoc(doc(owner, 'meta/catalog'), { products: [{ id: 'pillar-6ft', nameEn: 'Pillar 6 ft', icon: 'columns' }] })));
await check('worker reads product list', assertSucceeds(getDoc(doc(worker, 'meta/catalog'))));
await check('worker cannot edit product list', assertFails(updateDoc(doc(worker, 'meta/catalog'), { products: [] })));
await check('admin adds product photo', assertSucceeds(setDoc(doc(owner, 'productPhotos/ph1'), { data: 'data:image/jpeg;base64,AAAA', createdAt: serverTimestamp() })));
await check('photo cannot be replaced', assertFails(setDoc(doc(owner, 'productPhotos/ph1'), { data: 'x' })));
await check('worker cannot add photo', assertFails(setDoc(doc(worker, 'productPhotos/ph2'), { data: 'x' })));
await check('worker sees photos', assertSucceeds(getDoc(doc(worker, 'productPhotos/ph1'))));

// 7. test copy: admin only, freely writable and deletable
await check('admin writes test data', assertSucceeds(setDoc(doc(owner, 'test/env/sales/t1'), { qty: 1, anything: true })));
await check('admin reads test data', assertSucceeds(getDoc(doc(owner, 'test/env/meta/stock'))));
await check('admin deletes test data', assertSucceeds(deleteDoc(doc(owner, 'test/env/sales/t1'))));
await check('worker cannot read test data', assertFails(getDoc(doc(worker, 'test/env/meta/stock'))));
await check('worker cannot write test data', assertFails(setDoc(doc(worker, 'test/env/movements/t2'), { qty: 1 })));

// 8. live reset: backup first, then only the admin may delete
await check('admin writes backup', assertSucceeds(setDoc(doc(owner, 'backups/b1/movements/m1'), { qty: 5000 })));
await check('backup cannot be changed', assertFails(setDoc(doc(owner, 'backups/b1/movements/m1'), { qty: 1 })));
await check('worker cannot read backups', assertFails(getDoc(doc(worker, 'backups/b1/movements/m1'))));
await check('admin deletes a live entry', assertSucceeds(deleteDoc(doc(owner, 'movements/m1'))));
await check('admin deletes chart totals', assertSucceeds(deleteDoc(doc(owner, 'stockDays/2026-12-01'))));
await check('nobody deletes users', assertFails(deleteDoc(doc(owner, 'users/worker'))));
await check('nobody deletes partners', assertFails(deleteDoc(doc(owner, 'partners/p-father'))));

// 9. weather place, visits, showcase
await env.withSecurityRulesDisabled(async (ctx) => {
  await setDoc(doc(ctx.firestore(), '_server/x'), { token: 'secret' });
});
await check('admin sets the weather town', assertSucceeds(setDoc(doc(owner, 'settings/weather'), { place: 'Prayagraj', pinLat: null, pinLon: null })));
await check('any active member reads the weather town', assertSucceeds(getDoc(doc(worker, 'settings/weather'))));
await check('people not yet approved cannot read it', assertFails(getDoc(doc(sneaky, 'settings/weather'))));
await check('worker cannot change the weather town', assertFails(setDoc(doc(worker, 'settings/weather'), { place: 'X' })));
await check('admin pins exact weather location', assertSucceeds(setDoc(doc(owner, 'settings/weather'), { pinLat: 25.4358, pinLon: 81.8463 }, { merge: true })));
await check('pinned location must be a real coordinate', assertFails(setDoc(doc(owner, 'settings/weather'), { pinLat: 125, pinLon: 81.87 }, { merge: true })));
await check('weather settings refuse unknown keys', assertFails(setDoc(doc(owner, 'settings/weather'), { place: 'X', evil: true }, { merge: true })));
await check('anyone reads the visit count', assertSucceeds(getDoc(doc(sneaky, 'stats/visits'))));
await check('nobody writes the visit count from the app', assertFails(setDoc(doc(owner, 'stats/visits'), { total: 999999 })));
await check('anyone reads the showcase', assertSucceeds(getDoc(doc(sneaky, 'public/showcase'))));
await check('admin edits the showcase', assertSucceeds(setDoc(doc(owner, 'public/showcase'), { about: 'Plastic mugs and caps', phone: '9999999999', certs: [{ title: 'Food grade', grade: 'A', detail: '' }] })));
await check('others cannot edit the showcase', assertFails(setDoc(doc(worker, 'public/showcase'), { about: 'x' })));
await check('nobody reads server data', assertFails(getDoc(doc(owner, '_server/x'))));
await check('old solar paths are closed', assertFails(getDoc(doc(owner, 'power/live'))));

// raw material
await check('admin adds storekeeper', assertSucceeds(setDoc(doc(owner, 'users/store'), { name: 'Store', role: 'member', group: 'custom', perms: { materials: true }, status: 'active', provider: 'pin' })));
const store = db('store');
const buy = (extra = {}) => ({ ...stamp('store'), materialId: 'cement', materialName: 'Cement', qty: 200, unit: 'bag', baseQty: 200, rate: 380, total: 76000, supplier: 'Shree Traders', status: 'ordered', orderedOn: '2026-12-13', approval: 'pending', ...extra });
await check('storekeeper cannot self-approve a purchase', assertFails(setDoc(doc(store, 'purchases/pu0'), buy({ approval: 'approved' }))));
await check('storekeeper cannot record a waiting purchase as delivered', assertFails(setDoc(doc(store, 'purchases/pu0'), buy({ status: 'delivered' }))));
await check('storekeeper orders cement (waits for approval)', assertSucceeds(setDoc(doc(store, 'purchases/pu1'), buy())));
await check('waiting purchase cannot be received', assertFails(updateDoc(doc(store, 'purchases/pu1'), { status: 'delivered', deliveredOn: '2026-12-14', deliveredQty: 200, deliveredBy: 'Store' })));
await check('storekeeper cannot approve own purchase', assertFails(updateDoc(doc(store, 'purchases/pu1'), { approval: 'approved', approvedBy: 'Store', approvedAt: 'x' })));
await check('owner approves the purchase', assertSucceeds(updateDoc(doc(owner, 'purchases/pu1'), { approval: 'approved', approvedBy: 'Owner', approvedAt: 'x' })));
await check('worker cannot order material', assertFails(setDoc(doc(worker, 'purchases/pu2'), { ...buy(), ...stamp('worker') })));
await check('purchase needs a supplier', assertFails(setDoc(doc(store, 'purchases/pu3'), buy({ supplier: '' }))));
await check('purchase qty must be positive', assertFails(setDoc(doc(store, 'purchases/pu4'), buy({ qty: -5 }))));
const recv = writeBatch(store);
recv.update(doc(store, 'purchases/pu1'), { status: 'delivered', deliveredOn: '2026-12-14', deliveredQty: 200, deliveredBy: 'Store', truckNo: 'UP70AB1234', driverName: 'Ramesh', updatedAt: serverTimestamp() });
recv.set(doc(store, 'meta/materialStock'), { stock: { cement: increment(200) } }, { merge: true });
await check('storekeeper marks it delivered + stock', assertSucceeds(recv.commit()));
await check('delivered order cannot change again', assertFails(updateDoc(doc(store, 'purchases/pu1'), { status: 'cancelled' })));
await check('purchase price cannot be edited', assertFails(updateDoc(doc(store, 'purchases/pu1'), { rate: 1 })));
await check('worker cannot read purchases', assertFails(getDoc(doc(worker, 'purchases/pu1'))));
await check('worker reads material stock', assertSucceeds(getDoc(doc(worker, 'meta/materialStock'))));
await check('worker cannot change material stock', assertFails(setDoc(doc(worker, 'meta/materialStock'), { stock: { cement: increment(1) } }, { merge: true })));
await check('generator runs are gone', assertFails(setDoc(doc(owner, 'genRuns/r1'), { ...stamp('owner'), machineId: 'g', day: '2026-12-13', hours: 1 })));

// production uses raw material automatically
await check('admin saves a recipe', assertSucceeds(setDoc(doc(owner, 'recipes/rc1'), { productId: 'mug-1l-red', name: 'Standard', batchQty: 4000, items: [{ materialId: 'cement', qty: 40 }], labour: 6, labourCost: 3000, otherCost: 0, isDefault: true, note: '', updatedAt: serverTimestamp() })));
await check('worker cannot edit recipes', assertFails(setDoc(doc(worker, 'recipes/rc2'), { productId: 'mug-1l-red', name: 'X', batchQty: 1, items: [] })));
const pr = writeBatch(worker);
pr.set(doc(worker, 'movements/m9'), { ...stamp('worker'), productId: 'mug-1l-red', type: 'production', qty: 4000, forUid: 'worker', forName: 'Rakesh' });
pr.set(doc(worker, 'meta/stock'), { stock: { 'mug-1l-red': increment(4000) } }, { merge: true });
pr.set(doc(worker, 'prodUse/m9'), { ...stamp('worker'), productId: 'mug-1l-red', productName: 'Mug 1L Red', qty: 4000, lines: [{ materialId: 'cement', qty: 40 }], labour: 6, labourCost: 3000, otherCost: 0, edits: [] });
pr.set(doc(worker, 'materialMoves/mv9'), { ...stamp('worker'), materialId: 'cement', type: 'use', qty: 40, purpose: 'production', refId: 'm9' });
pr.set(doc(worker, 'meta/materialStock'), { lastUse: 'm9' }, { merge: true });
pr.set(doc(worker, 'meta/materialStock'), { stock: { cement: increment(-40) } }, { merge: true });
await check('worker production takes raw material in the same save', assertSucceeds(pr.commit()));
const up = writeBatch(worker);
up.set(doc(worker, 'movements/m10'), { ...stamp('worker'), productId: 'mug-1l-red', type: 'production', qty: 10, forUid: 'worker', forName: 'Rakesh' });
up.set(doc(worker, 'meta/stock'), { stock: { 'mug-1l-red': increment(10) } }, { merge: true });
up.set(doc(worker, 'prodUse/m10'), { ...stamp('worker'), productId: 'mug-1l-red', productName: 'Mug 1L Red', qty: 10, lines: [], labour: 0, labourCost: 0, otherCost: 0, edits: [] });
up.set(doc(worker, 'meta/materialStock'), { lastUse: 'm10', stock: { cement: increment(50) } }, { merge: true });
await check('worker cannot add material stock even with a production', assertFails(up.commit()));
await check('worker cannot reuse an old production to take stock', assertFails(setDoc(doc(worker, 'meta/materialStock'), { lastUse: 'm9', stock: { cement: increment(-1) } }, { merge: true })));
await check('worker cannot take material without a production', assertFails(setDoc(doc(worker, 'materialMoves/mv10'), { ...stamp('worker'), materialId: 'cement', type: 'use', qty: 5, purpose: 'production', refId: 'nope' })));
await check('worker cannot give material back', assertFails(setDoc(doc(worker, 'materialMoves/mv11'), { ...stamp('worker'), materialId: 'cement', type: 'return', qty: 5, purpose: 'adjust', refId: 'm9' })));
await check('worker cannot correct the usage', assertFails(updateDoc(doc(worker, 'prodUse/m9'), { lines: [] })));
const fix = writeBatch(owner);
fix.update(doc(owner, 'prodUse/m9'), { lines: [{ materialId: 'cement', qty: 36 }], edits: [{ at: 'x', byName: 'Owner', changes: '−4 bag' }], reversed: false, editedAt: serverTimestamp() });
fix.set(doc(owner, 'materialMoves/mv12'), { ...stamp('owner'), materialId: 'cement', type: 'return', qty: 4, purpose: 'adjust', refId: 'm9' });
fix.set(doc(owner, 'meta/materialStock'), { stock: { cement: increment(4) } }, { merge: true });
await check('admin corrects usage and gives material back', assertSucceeds(fix.commit()));
await check('worker cannot delete usage records', assertFails(deleteDoc(doc(worker, 'prodUse/m9'))));
await check('admin can delete usage records (reset)', assertSucceeds(deleteDoc(doc(owner, 'prodUse/m9'))));

// order book: sales people place / change / cancel open orders; workers cannot; closed orders are history
const order = { customer: 'Sharma Traders', customerId: 'c1', no: 'O-1219-ABC', lines: [{ productId: 'mug-1l-red', qty: 500, rate: 25 }], deliveryFee: 0, status: 'open', bookedLines: [], updatedAt: serverTimestamp() };
await check('owner places an order', assertSucceeds(setDoc(doc(owner, 'orders/o1'), { ...stamp('owner'), ...order })));
await check('worker cannot place an order', assertFails(setDoc(doc(worker, 'orders/o2'), { ...stamp('worker'), ...order })));
await check('worker cannot read orders', assertFails(getDoc(doc(worker, 'orders/o1'))));
await check('order needs at least one line', assertFails(setDoc(doc(owner, 'orders/o3'), { ...stamp('owner'), ...order, lines: [] })));
await check('order cannot start confirmed', assertFails(setDoc(doc(owner, 'orders/o4'), { ...stamp('owner'), ...order, status: 'confirmed' })));
await check('owner changes an open order', assertSucceeds(updateDoc(doc(owner, 'orders/o1'), { lines: [{ productId: 'mug-1l-red', qty: 600, rate: 25 }], dueDate: '2026-12-30', updatedAt: serverTimestamp() })));
await check('order stamp cannot change', assertFails(updateDoc(doc(owner, 'orders/o1'), { byUid: 'someone' })));
await check('owner cancels the order', assertSucceeds(updateDoc(doc(owner, 'orders/o1'), { status: 'cancelled', statusAt: 'x', statusBy: 'Owner', updatedAt: serverTimestamp() })));
await check('cancelled order cannot reopen', assertFails(updateDoc(doc(owner, 'orders/o1'), { status: 'open' })));
await check('admin sets production off days', assertSucceeds(setDoc(doc(owner, 'settings/production'), { offDays: [0], updatedAt: serverTimestamp() })));
await check('worker reads production days', assertSucceeds(getDoc(doc(worker, 'settings/production'))));
await check('worker cannot change production days', assertFails(setDoc(doc(worker, 'settings/production'), { offDays: [] })));

// bags: numbered containers over product stock
const bag = { no: 7, productId: 'mug-1l-red', qty: 50, status: 'filled', born: '2026-12-19T10:00:00.000Z', log: [], updatedAt: serverTimestamp() };
await check('worker packs bag 007', assertSucceeds(setDoc(doc(worker, 'bags/007'), bag)));
await check('same number cannot be made twice', assertFails(setDoc(doc(owner, 'bags/007'), { ...bag, born: '2026-12-19T11:00:00.000Z' })));
await check('filled bag needs a product', assertFails(setDoc(doc(worker, 'bags/008'), { ...bag, no: 8, productId: null })));
await check('worker takes pieces out', assertSucceeds(updateDoc(doc(worker, 'bags/007'), { qty: 20, updatedAt: serverTimestamp() })));
await check('bag number cannot change', assertFails(updateDoc(doc(worker, 'bags/007'), { no: 9 })));
await check('bag sent whole is gone', assertSucceeds(updateDoc(doc(worker, 'bags/007'), { qty: 0, status: 'gone', updatedAt: serverTimestamp() })));
await check('gone bag is never reused', assertFails(updateDoc(doc(worker, 'bags/007'), { qty: 10, status: 'filled' })));
await check('pending person cannot read bags', assertFails(getDoc(doc(sneaky, 'bags/007'))));
await check('bag reserved for an order', assertSucceeds(setDoc(doc(worker, 'bags/011'), { ...bag, no: 11, lockedFor: { kind: 'order', id: 'o1', customer: 'Sharma Trades' }, inside: 12 })));
await check('lock must name its customer', assertFails(setDoc(doc(worker, 'bags/013'), { ...bag, no: 13, lockedFor: { kind: 'order', id: 'o1' } })));
await check('container holds bags, no product', assertSucceeds(setDoc(doc(worker, 'bags/012'), { ...bag, no: 12, kind: 'container', productId: null, qty: 50, lockedFor: { kind: 'order', id: 'o1', customer: 'Sharma Trades' } })));
await check('worker cannot empty a reserved bag', assertFails(updateDoc(doc(worker, 'bags/011'), { qty: 0, status: 'empty', lockedFor: null, inside: null, updatedAt: serverTimestamp() })));
await check('worker cannot take pieces out of a reserved bag', assertFails(updateDoc(doc(worker, 'bags/011'), { qty: 10, updatedAt: serverTimestamp() })));
await check('worker cannot bin a reserved bag', assertFails(updateDoc(doc(worker, 'bags/011'), { area: 'bin', updatedAt: serverTimestamp() })));
await check('worker moves a reserved bag to another place', assertSucceeds(updateDoc(doc(worker, 'bags/011'), { area: 'a1', updatedAt: serverTimestamp() })));
await check('owner releases a reserved bag', assertSucceeds(updateDoc(doc(owner, 'bags/011'), { lockedFor: null, inside: null, updatedAt: serverTimestamp() })));
await check('plain bag still needs a product', assertFails(setDoc(doc(worker, 'bags/014'), { ...bag, no: 14, kind: 'bag', productId: null })));
await check('unknown bag kind refused', assertFails(setDoc(doc(worker, 'bags/015'), { ...bag, no: 15, kind: 'box' })));
await check('tag history entry written', assertSucceeds(setDoc(doc(worker, 'bagMoves/h1'), { ...stamp('worker'), no: 11, kind: 'lock', qty: 50, productId: 'mug-1l-red', customer: 'Sharma Trades' })));
await check('tag history cannot be changed', assertFails(updateDoc(doc(worker, 'bagMoves/h1'), { qty: 1 })));
await check('tag history needs a stamp', assertFails(setDoc(doc(worker, 'bagMoves/h2'), { no: 11, kind: 'lock', qty: 50, at: 'x', byUid: 'owner', via: { channel: 'app' }, createdAt: serverTimestamp() })));
// GST bills and billing settings
const inv = { ...stamp('owner'), key: 2026_00001, no: 'VPP/26-27/0001', type: 'b2b', customer: 'Sharma Trades', lines: [{ productId: 'mug-1l-red', qty: 10, rate: 20 }], total: 236, received: 0, gstRate: 18 };
await check('seller makes a bill with its number as id', assertSucceeds(setDoc(doc(owner, 'invoices/inv-202600001'), inv)));
await check('bill number cannot be used twice', assertFails(setDoc(doc(owner, 'invoices/inv-202600001'), inv)));
await check('bill id must match its key', assertFails(setDoc(doc(owner, 'invoices/inv-999'), { ...inv, key: 202600002 })));
await check('bill cannot be edited', assertFails(updateDoc(doc(owner, 'invoices/inv-202600001'), { total: 1 })));
await check('worker cannot see bills', assertFails(getDoc(doc(worker, 'invoices/inv-202600001'))));
await check('admin saves billing settings', assertSucceeds(setDoc(doc(owner, 'settings/billing'), { firmName: 'VPP', gstin: '', stateCode: '09', gstRate: 18, prefix: 'VPP', updatedAt: serverTimestamp() })));
await check('worker cannot change billing settings', assertFails(setDoc(doc(worker, 'settings/billing'), { firmName: 'X', gstRate: 18, prefix: 'X' })));
await check('GST rate above 28% refused', assertFails(setDoc(doc(owner, 'settings/billing'), { gstRate: 40, prefix: 'VPP' })));
await check('admin saves a payment proof', assertSucceeds(setDoc(doc(owner, 'paymentProofs/pp1'), { data: 'data:image/jpeg;base64,AAAA', at: 'x', byUid: 'owner' })));
await check('payment proof cannot be changed', assertFails(setDoc(doc(owner, 'paymentProofs/pp1'), { data: 'data:image/jpeg;base64,BBBB', at: 'x', byUid: 'owner' })));
await check('payment proof over 400 KB refused', assertFails(setDoc(doc(owner, 'paymentProofs/pp2'), { data: 'x'.repeat(400001), at: 'x', byUid: 'owner' })));
await check('admin pays a supplier, proof pending', assertSucceeds(setDoc(doc(owner, 'supplierPayments/sp1'), { ...stamp('owner'), supplier: 'Reliance', amount: 50000, mode: 'bank', paidFrom: 'company', proofStatus: 'pending' })));
await check('proof added later to a supplier payment', assertSucceeds(updateDoc(doc(owner, 'supplierPayments/sp1'), { proofId: 'sp1', proofStatus: 'attached', updatedAt: serverTimestamp() })));
await check('supplier payment amount cannot change', assertFails(updateDoc(doc(owner, 'supplierPayments/sp1'), { amount: 1 })));
await check('worker cannot read moulds without trials permission', assertFails(getDoc(doc(worker, 'moulds/x'))));
await check('admin adds a mould', assertSucceeds(setDoc(doc(owner, 'moulds/m1'), { name: 'Lid', party: 'Gupta', no: 1, status: 'received', corrections: 0 })));
await check('trial invoice cannot start as paid', assertFails(setDoc(doc(owner, 'trialInvoices/i1'), { no: 'T1', party: 'Gupta', total: 100, paid: 100 })));
await check('party material received', assertSucceeds(setDoc(doc(owner, 'partyMaterial/pm1'), { ...stamp('owner'), party: 'Gupta', material: 'PP natural', kind: 'in', qty: 50, unit: 'kg' })));
await check('cash use starts pending', assertSucceeds(setDoc(doc(owner, 'cashUses/cu1'), { ...stamp('owner'), holderUid: 'owner', holderName: 'O', amount: 500, purpose: 'diesel', status: 'pending' })));
await check('cash use cannot start approved', assertFails(setDoc(doc(owner, 'cashUses/cu2'), { ...stamp('owner'), holderUid: 'owner', holderName: 'O', amount: 500, purpose: 'diesel', status: 'approved' })));
await check('manager approves cash use', assertSucceeds(updateDoc(doc(owner, 'cashUses/cu1'), { status: 'approved', decidedByName: 'O', decidedAt: 'x' })));
await check('approved cash use is final', assertFails(updateDoc(doc(owner, 'cashUses/cu1'), { status: 'rejected' })));
// approvals: production waits for an approver; only an approver cancels an order
await check('worker cannot mark own production approved', assertFails(setDoc(doc(worker, 'movements/ap1'), { ...stamp('worker'), productId: 'mug-1l-red', type: 'production', qty: 10, forUid: 'worker', approval: 'approved' })));
await check('worker logs production pending approval', assertSucceeds(setDoc(doc(worker, 'movements/ap2'), { ...stamp('worker'), productId: 'mug-1l-red', type: 'production', qty: 10, forUid: 'worker', approval: 'pending' })));
await check('worker cannot approve production', assertFails(updateDoc(doc(worker, 'movements/ap2'), { approval: 'approved', approvedBy: 'Rakesh', approvedAt: 'x' })));
await check('admin adds approver', assertSucceeds(setDoc(doc(owner, 'users/appr'), { name: 'Appr', role: 'member', group: 'approver', perms: { approve: true, seeMoney: true, orders: true }, status: 'active', provider: 'pin' })));
await check('admin adds seller', assertSucceeds(setDoc(doc(owner, 'users/seller'), { name: 'Seller', role: 'member', group: 'sales', perms: { sales: true }, status: 'active', provider: 'pin' })));
const appr = db('appr');
const seller = db('seller');
await check('approver turns down production', assertSucceeds(updateDoc(doc(appr, 'movements/ap2'), { approval: 'rejected', approvedBy: 'Appr', approvedAt: 'x' })));
await check('decided production cannot change again', assertFails(updateDoc(doc(appr, 'movements/ap2'), { approval: 'approved' })));
await check('approver cannot change the quantity', assertFails(updateDoc(doc(appr, 'movements/m1'), { qty: 1 })));
await check('seller cannot place an approved order', assertFails(setDoc(doc(seller, 'orders/oc0'), { ...stamp('seller'), ...order })));
await check('seller places an order (waits for approval)', assertSucceeds(setDoc(doc(seller, 'orders/oc1'), { ...stamp('seller'), ...order, approval: 'pending' })));
await check('seller cannot approve the order', assertFails(updateDoc(doc(seller, 'orders/oc1'), { approval: 'approved' })));
await check('seller cannot set the approved version', assertFails(updateDoc(doc(seller, 'orders/oc1'), { approvedSnap: { lines: [] } })));
await check('approver approves the order and keeps its version', assertSucceeds(updateDoc(doc(appr, 'orders/oc1'), { approval: 'approved', approvedBy: 'Appr', approvedAt: 'x', approvedSnap: { customer: 'x' } })));
await check('seller edit goes back for approval', assertSucceeds(updateDoc(doc(seller, 'orders/oc1'), { deliveryFee: 10, approval: 'pending' })));
await check('waiting order cannot be confirmed', assertFails(updateDoc(doc(seller, 'orders/oc1'), { status: 'confirmed', statusAt: 'x', statusBy: 'S' })));
await check('seller bill waits and sends nothing', assertFails(setDoc(doc(seller, 'sales/ps1'), { ...stamp('seller'), customerId: 'c1', customer: 'Sharma', productId: 'mug-1l-red', qty: 10, rate: 5, total: 50, received: 0, status: 'partial', deliveredQty: 5, approval: 'pending' })));
await check('seller bill under approval', assertSucceeds(setDoc(doc(seller, 'sales/ps2'), { ...stamp('seller'), customerId: 'c1', customer: 'Sharma', productId: 'mug-1l-red', qty: 10, rate: 5, total: 50, received: 0, status: 'pending', deliveredQty: 0, approval: 'pending' })));
await check('no delivery for a sale under approval', assertFails(setDoc(doc(seller, 'deliveries/pd1'), { ...stamp('seller'), saleId: 'ps2', qty: 5 })));
await check('approver approves the sale', assertSucceeds(updateDoc(doc(appr, 'sales/ps2'), { approval: 'approved', approvedBy: 'Appr', approvedAt: 'x' })));
await check('delivery after approval', assertSucceeds(setDoc(doc(seller, 'deliveries/pd2'), { ...stamp('seller'), saleId: 'ps2', qty: 5 })));
await check('seller cannot cancel directly', assertFails(updateDoc(doc(seller, 'orders/oc1'), { status: 'cancelled', statusAt: 'x', statusBy: 'S' })));
await check('seller asks to cancel', assertSucceeds(updateDoc(doc(seller, 'orders/oc1'), { cancelRequest: { by: 'Seller', at: 'x', reason: null } })));
await check('approver cannot edit order lines', assertFails(updateDoc(doc(appr, 'orders/oc1'), { deliveryFee: 5 })));
await check('approver cancels the order', assertSucceeds(updateDoc(doc(appr, 'orders/oc1'), { status: 'cancelled', statusAt: 'x', statusBy: 'Appr', cancelRequest: null })));
await check('seller saves a payment waiting for Finance (slip mismatch)', assertSucceeds(setDoc(doc(seller, 'payments/py1'), { ...stamp('seller'), customerId: 'c1', customer: 'Sharma', amount: 500, mode: 'upi', ref: '634512987654', approval: 'pending', issues: ['Amount on slip ₹600 ≠ entered ₹500'] })));
await check('payment cannot start reversed', assertFails(setDoc(doc(seller, 'payments/py2'), { ...stamp('seller'), customerId: 'c1', customer: 'Sharma', amount: 500, mode: 'upi', reversed: true })));
await check('seller cannot approve own payment', assertFails(updateDoc(doc(seller, 'payments/py1'), { approval: 'approved', approvedBy: 'S', approvedAt: 'x' })));
const rev = writeBatch(appr);
rev.update(doc(appr, 'payments/py1'), { approval: 'rejected', reversed: true, reversedBy: 'Appr', reversedAt: 'x', reversalReason: 'UPI failed', updatedAt: serverTimestamp() });
rev.set(doc(appr, 'customers/c1'), { paid: increment(-500), due: increment(500) }, { merge: true });
await check('Finance reverses a payment with the customer balance', assertSucceeds(rev.commit()));
await check('reversed payment cannot be reversed again', assertFails(updateDoc(doc(appr, 'payments/py1'), { approval: 'approved' })));
await check('seller pays normally', assertSucceeds(setDoc(doc(seller, 'payments/py3'), { ...stamp('seller'), customerId: 'c1', customer: 'Sharma', amount: 300, mode: 'cash' })));
await check('seller asks Finance to reverse', assertSucceeds(updateDoc(doc(seller, 'payments/py3'), { approval: 'pending', reversalRequest: { by: 'Seller', at: 'x', reason: 'cheque bounced' }, updatedAt: serverTimestamp() })));
const job = { ...stamp('owner'), no: 'JOB-1', party: 'Vendor', item: 'Crate mould', basis: 'pieces', rate: 2, planned: 1000, made: 0, hours: 0, sent: 0, billedQty: 0, status: 'open', approval: 'approved' };
await check('worker cannot create a job order', assertFails(setDoc(doc(worker, 'jobOrders/j1'), { ...job, ...stamp('worker'), approval: 'pending' })));
await check('admin creates a job order', assertSucceeds(setDoc(doc(owner, 'jobOrders/j1'), job)));
const made = writeBatch(worker);
made.set(doc(worker, 'jobEntries/je1'), { ...stamp('worker'), jobId: 'j1', jobNo: 'JOB-1', party: 'Vendor', kind: 'made', pcs: 200, hours: 3 });
made.update(doc(worker, 'jobOrders/j1'), { made: increment(200), hours: increment(3) });
await check('worker records pieces made for a job (not our stock)', assertSucceeds(made.commit()));
await check('worker cannot change the job rate', assertFails(updateDoc(doc(worker, 'jobOrders/j1'), { rate: 5 })));
await check('worker cannot lower made count', assertFails(updateDoc(doc(worker, 'jobOrders/j1'), { made: 10 })));
await check('worker cannot bill a job', assertFails(updateDoc(doc(worker, 'jobOrders/j1'), { billedQty: increment(100) })));
await check('admin turns on Block negative stock', assertSucceeds(setDoc(doc(owner, 'settings/production'), { blockNegative: true, updatedAt: serverTimestamp() }, { merge: true })));
await check('worker cannot change Block negative stock', assertFails(setDoc(doc(worker, 'settings/production'), { blockNegative: false }, { merge: true })));
await check('worker writes a flag about own entry', assertSucceeds(setDoc(doc(worker, 'flags/f1'), { ...stamp('worker'), kind: 'noMaterial', text: 'Mug 100 pcs made without raw material', ref: { col: 'movements', id: 'ap2' }, explained: false })));
await check('flag cannot start explained', assertFails(setDoc(doc(worker, 'flags/f2'), { ...stamp('worker'), kind: 'noMaterial', text: 'x', explained: true })));
await check('worker cannot read flags', assertFails(getDoc(doc(worker, 'flags/f1'))));
await check('worker cannot explain a flag', assertFails(updateDoc(doc(worker, 'flags/f1'), { explained: true, explainedBy: 'W', explainedAt: 'x', note: 'ok' })));
await check('approver explains a flag', assertSucceeds(updateDoc(doc(appr, 'flags/f1'), { explained: true, explainedBy: 'Appr', explainedAt: 'x', note: 'material was in the shed, entered late' })));
await check('admin adds a storage place', assertSucceeds(setDoc(doc(owner, 'settings/storage'), { areas: [{ id: 'a1', name: 'Storage 1', active: true }] })));
await check('storage list rejects extra fields', assertFails(setDoc(doc(owner, 'settings/storage'), { areas: [], x: 1 })));
await check('anyone can read the company logo', assertSucceeds(getDoc(doc(env.unauthenticatedContext().firestore(), 'settings/brand'))));

await env.cleanup();
console.log(failed ? `\n${failed} rule check(s) FAILED` : '\nAll rule checks passed');
process.exit(failed ? 1 : 0);
