# VPP stock app — flow reference (single source)

Read this before code. Status per item: `docs/FLOW-STATUS.md`. Paths are under `app/src/`.
Notation: `perm` = permission key; `ap*` = approver kind; **A** = approval point; **F** = flag (planned list).

## 0. Global rules
- Every write is stamped: `at, byUid, byName, via` (`Stamp` in store/types.ts). Planned: + device id.
- Nothing deleted (admin delete only in rules). Mistake → reversal entry with reason (planned).
- Waiting items show "⏳ Under approval"; nothing physical moves before approval.
- Approval field everywhere: `approval: 'pending'|'approved'|'rejected'`, `approvedBy`, `approvedAt`.
  Rules helpers (firestore.rules:19-29): `waitsOr(k)` create = pending or approver; `approvalKept(k)`; `decided(k)` pending→approved/rejected once.
- Approver's own entry is auto-approved (`can('approve') || can(apX)`).
- Planned settings (settings/*): `blockNegativeStock` (on=refuse, off=allow+F), `blockDuplicateUtr`.

## 1. Data model (Firestore collections → key fields)
- `meta/stock` `stock{pid:n}` (finished goods, includes pending production) · `meta/money{sold,paid}` · `meta/materialStock{stock{key:n}, lastUse}` · `meta/catalog` (products, groups→batches).
- `movements` type opening|production|stock-add|sale|rejection|breakage, `qty`, `approval` (production only), `forUid/forName`, `machineId/Name`, `refId` (sale id).
- `stockDays/stockMonths/moneyDays/moneyMonths` aggregates (`stockAgg`, `moneyAgg`).
- `bags/{no padded}` `kind bag|container`, `productId`, `qty`, `status filled|empty|gone`, `lockedFor {kind:'order'|'sale', id, customer}`, `inside` (container no), `area` ('bin' = dustbin), `customer`, `saleId`, `log[≤40]`. `bagMoves` = permanent tag history (kinds: pack topup unpack move-in move-out sale reject empty gone lock unlock into container place deleted).
- `orders` `no, customer, customerId, phone, dueDate, lines[{productId,qty,rate}], deliveryFee, status open|confirmed|cancelled, bookedLines, cancelRequest{by,at,reason}, approval, approvedSnap` (last approved version).
- `invoices/inv-{key}` `no, fy, type b2b|b2c, customer*, gstin, stateCode, inter, lines[saleId…], taxes, total, received, orderId/No, approval`.
- `sales` one per bill line: `qty, rate, total, received, deliveredQty, status pending|partial|delivered|transit, approval, invoiceId, orderId, finished`. `deliveries` `{saleId, qty, vehicle, driver, bags[]}`.
- `payments` `{customerId, amount, mode cash|upi|bank, ref (UTR), proofId, receivedBy}` — no approval, update=false. `paymentProofs` (jpeg data URL).
- `customers` `{name, nameLower, phone, address, sold, paid, due, lastAt}` — no gstin/state/type yet (invoice carries gstin).
- `purchases` `{materialId, qty, unit, baseQty, rate, total, supplier, status ordered|delivered|cancelled, deliveredQty, truckNo, approval}` · `materialMoves {type use|opening|return, purpose, refId}` · `recipes` · `prodUse/{movementId}` (lines used per production).
- `supplierPayments` `{supplier, amount, mode, ref, proofId, proofStatus, approval}`.
- `cashUses {holder, amount, purpose, status pending|approved|rejected}` · `cashDeposits`.
- `partyMaterial {party, material, kind in|used|return|scrap, qty, unit, challan, trialId}` (vendor material register, flat).
- `moulds`, `trials {machine, plannedHours, ratePerHour, materialBy us|party, approval}`, `trialInvoices {lines, total, paid, payments[], approval}`.
- `settings/{production,storage(areas),machines,billing,brand,modules,weather}`, `users` (Member: `group`, `perms`), `profiles`.

## 2. Roles (store/catalog.ts GROUPS) and perms
- Perms (types.ts PermKey): production stockAdd sales payments expenses seeMoney enterForOthers settle setPrices materials orders bags billing deliver recipes reports trials approve apProduction apOrders apSales apAmount apStock apTrials.
- Fallbacks (PERM_FALLBACK): orders←sales|seeMoney|payments|materials; bags←production|stockAdd|sales; billing,deliver←sales; recipes←materials.
- owner = ALL (incl. `approve` = every ap*). manager = ALL − setPrices.
- approver = approve, sales, seeMoney, orders, materials, trials, reports.
- approverProd (Production manager) = apProduction, apTrials, production, stockAdd, bags, trials, reports, enterForOthers. No prices.
- finance = payments, expenses, seeMoney, settle, materials, apAmount, apStock, reports.
- approverSales = apSales, apOrders, apAmount, sales, seeMoney, orders, reports.
- sales = sales, payments, seeMoney, orders, bags, billing, deliver, reports. worker = production, bags. viewer = seeMoney, reports.
- Approval kinds (store/approvals.ts AP_KINDS): apProduction (production movements), apOrders (new/edited order, cancel), apSales (invoices/bills), apAmount (cashUses), apStock (purchases, supplierPayments), apTrials (trials, trialInvoices). Planned: apAmount/Finance also = payment reversals, OCR-flagged payments, stock-check adjustments.

## Flow 1 — Raw material
- Order: perm materials → `purchases` status ordered, **A** apStock (`decidePurchase`; reject → status cancelled).
- Arrive: materials, only if approved → status delivered, deliveredQty, truckNo → `meta/materialStock.stock[key] += baseQty`.
- Supplier payment: payments/materials → `supplierPayments`, **A** apStock (`decideSupplierPay`); balance via `useSupplierPayments`.
- today: store/materials.ts purchaseOps, usePurchases; store/supplierPay.ts add/attachProof; store/approvals.ts decidePurchase/decideSupplierPay; app/materials.tsx.
- planned: supplier payment reversal (Flow 7); low raw material → Notifications refill (Flow 11).

## Flow 2 — Production
- Entry: perm production → `movements` type production, `approval` pending (auto-approved for apProduction) + `meta/stock += qty` + stockAgg produced + optional `prodUse` + `materialMoves` use (−materialStock) from recipe plan.
- Pending = counted in stock, NOT sellable (`pendingProduction()` subtracted in createBill / `sellable`).
- **A** apProduction `decideProduction`: reject → stock −qty, aggregates −qty.
- today: components/sheets/ProductionSheet.tsx save → store.tsx addStock(extra=prodUseOps); components/ProductionUse.tsx (short material = warning only); store/approvals.ts decideProduction; store/pending.ts.
- planned: shortage blocked (switch on) or **F** "production without material" (off); reject must also return material (prodUse reverse); pending stock excluded from pack; **F** pending production used (packed/sold) naming user; Own vs Job: vendor selector (Flow 13).

## Flow 3 — Pieces → bag → container
- Pack (perm bags): loose → bag(s); empties reused lowest no., else new numbers (`withNumbers`). Optional `lock`.
- Reserve (`reserve`): picks (+top-up) get `lockedFor`; with container → bags `inside=cNo`, container `kind container, lockedFor, customer, qty=sum`.
- Locked bag/container: NO unpack, reject, topUp, move-out, bin, move out of container alone. Only **Release** (apOrders, reason) → `unlock` log.
- Release (`release(owner, bags, reason)`): bags lockedFor=null, inside=null; container emptied → status empty.
- Container moves (`useMoveBags`) carry its bags; empty container auto-released.
- Dispatch from bag (`dispatch`): only if bag free or locked to that sale; `takeOps` → bag gone/partial, container gone when all kids leave.
- today: store/bags.ts pack/addEmpty/topUp/unpack/move/reserve/release/dispatch/reject/takeOps/suggestBags; store/storage.ts useMoveBags; app/bags.tsx.
- In progress (uncommitted): `assertUnlocked` in topUp/unpack/move/reject + bin + "inside container" guard; release reason.
- planned: rules enforcement (firestore.rules `bags` update has no lock check); release perm = apOrders only + **F** "locked bag released"; pack only approved stock; container qty kept in sync when a child changes.

## Flow 4 — Book order
- Customer (search planned) → lines → dueDate → `place()` → `orders` status open, `approval` pending (auto for apOrders; approver writes `approvedSnap`).
- **A** apOrders `decideOrder`: ok → approvedSnap=snap; reject edit → approvedSnap restored; reject new → status cancelled (+caller releases bags).
- Edit by non-approver → approval pending again; UI shows `orderChanges()` diff vs approvedSnap.
- Approved → reserve bags (Flow 3, lock kind order) → Make bill (Flow 6, `i.order`): order bags not taken → relocked to the sale (`order → sale`), order status confirmed, bookedLines all.
- Old path `confirm()` books lines as pending sales via addSale (no invoice).
- today: store/orders.ts place/decideOrder/confirm, orderChanges, snapOf; app/orders.tsx; components/useApprovalItems.ts; components/ApprovalBar.tsx; store/planner.ts (plan/health per order).
- planned: `priority` Urgent/Normal/Low (apOrders sets); customer search fill.

## Flow 5 — Cancelled orders
- Non-approver: `requestCancel(o, reason)` → `cancelRequest`. **A** apOrders: approve → `release(order)` then `cancel(o)`; deny → `keepOrder`.
- Approver: cancel directly (orders.tsx:650) → release + cancel.
- today: store/orders.ts cancel/requestCancel/keepOrder; components/useApprovalItems.ts:80-92; app/orders.tsx:645-655.
- planned: one atomic commit (cancel + release now two commits); record `cancelledBy, cancelReason, releasedBags[]`; **Cancelled tab** (who asked/approved/why/bags); "Re-open as new order".

## Flow 6 — Sale (bill) and Quick sale
- `createBill(i, settings, bags)` (perm sales/billing): b2b → no loose; stock check = totals − pendingProduction; writes invoice + one `sales` per line + deliveries/movements/takeOps for what leaves now + customer sold/due + money aggs; `received` → payments.
- Non-approver: `approval` pending, picks/loose dropped (nothing leaves). **A** apSales `decideBill`: ok → invoice+sales approved; reject → void: sales finished, customer sold/due −total, bags `lockedFor sale` unlocked.
- Deliver later: components/sheets/DeliverySheet.tsx → addDelivery (refused while sale pending; rules check sale approved) + `deliveryBagOps`; packs loose when bags short.
- Quick sale: components/QuickSale.tsx → same createBill.
- today: store/billing.ts createBill/decideBill/deliveryBagOps; app/sales.tsx, app/invoice.tsx; store.tsx addSale/addDelivery.
- planned: non-order pending bill should lock picked bags as "Pending delivery" (today picks dropped, nothing reserved); **F** approved bill not delivered 2 days; customer search.

## Flow 7 — Payments, bank statement, reversals
- Payment in: perm payments|sales → `payments` (cash: receivedBy; upi/bank: ref + `proofId` via components/ProofPicker.tsx → `paymentProofs`). Customer paid/due + meta/money.
- Cash: `cashUses` **A** apAmount (store/cash.ts decide), `cashDeposits`.
- OCR: lib/ocr.ts `readSlip`/`parseSlip` → {amount, ref, date, bank}; used only to prefill in ProofPicker.
- planned: `reversals` (or payment `reversal{reason,status}`) **A** Finance → due back up, statement shows both; supplier payment reversal same; OCR check → **F** + pending approval if amount ≠, payer name ≠ customer/alias, duplicate UTR (any payment/supplierPayment), unreadable; `blockDuplicateUtr` switch. Needs payments rules change (today update=false, no approval).

## Flow 8 — Customer data and search
- today: `customers` id = customerId(name); name/phone/address + counters; app/customers.tsx, app/statement.tsx, app/ledger.tsx.
- planned: gstin, stateCode, type b2b|b2c, notes, aliases (for OCR), search by name/phone/GSTIN in order/sale/quick sale; customer page with reversals + reserved bags.

## Flow 9 — Accountability (Flags) and stock check
- planned collection `flags {kind, refCol, refId, uid, byName, at, note, explained{by,at,text}}`; kinds: unapprovedUsed, negativeStock, noMaterial, lockReleased, billNotDelivered2d, reservedOld7d, ocrMismatch, dupUtr, vendorOverUse, jobShort, stockCheckDiff.
- Stock check: counts → adjustment waiting approval + **F** naming last mover (bagMoves/movements).
- today: nothing (only app/activity.tsx log).

## Flow 10 — More page per user
- planned: recent (last 4) + most used (top 4), counted per open locally and saved to `profiles/{uid}.usage`. today: app/more.tsx static list; lib/visits.ts counts site visits only.

## Flow 11 — Notifications (replaces Approvals tab)
- today: tab `approvals` (app/_layout.tsx:95) → app/approvals.tsx + components/useApprovalItems.ts; ApprovalBar on opened pages; polling 20 s in useApprovals.
- planned: rename tab Notifications + red count; sections Approvals / Flags / Low stock (goods `lowStockAt`, material `lowAt`) / Due; tap low material → purchase prefilled (supplier, qty to reorder, last rate via useMaterialRates); tap low goods → production/plan prefilled.

## Flow 12 — Production planner
- today: store/planner.ts plan()/health()/historyCapacity used in app/orders.tsx (order ETA); orders.ts useCapacity, materialNeed.
- planned: planner page: open approved orders by priority + dueDate, then low stock; row = product, short pcs, material need vs stock, machine, days; "Order material"; Home slide "Make next" top 3 (urgent red).

## Flow 13 — Job work
- today: `partyMaterial` register (store/partyMaterial.ts, components/PartyMaterial.tsx in materials "vendor" view); trials with `materialBy party`, trialInvoices (hours × rate + charges, **A** apTrials).
- planned: job orders (vendor, mould, product, qty, rate/hr|/pc, due) **A**; production "Own / Job: vendor" — job uses only that vendor's material, pieces to vendor finished stock (not meta/stock); challan dispatch (no GST goods value); job invoice; trials = one job type; **F** vendor over-use (no negative), job short.
