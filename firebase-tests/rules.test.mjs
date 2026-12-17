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
const buy = (extra = {}) => ({ ...stamp('store'), materialId: 'cement', materialName: 'Cement', qty: 200, unit: 'bag', baseQty: 200, rate: 380, total: 76000, supplier: 'Shree Traders', status: 'ordered', orderedOn: '2026-12-13', ...extra });
await check('storekeeper orders cement', assertSucceeds(setDoc(doc(store, 'purchases/pu1'), buy())));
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
await check('usage records cannot be deleted', assertFails(deleteDoc(doc(owner, 'prodUse/m9'))));

await env.cleanup();
console.log(failed ? `\n${failed} rule check(s) FAILED` : '\nAll rule checks passed');
process.exit(failed ? 1 : 0);
