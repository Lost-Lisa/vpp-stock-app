# Flow status (as of 2026-12-21, after commit 4e3ae66 + the uncommitted redesign round)

Legend: [done] [partial] [todo]. Paths under `app/src/`. Design: `docs/FLOW.md`.
Rule tests (`firebase-tests/rules.test.mjs`) run only in CI (local Java is 8; the emulator needs 11+).

## 1. Locks, repair, Make bill
- [done] Lock guards in topUp/unpack/move-out/reject/bin: store/bags.ts `assertUnlocked`, store/storage.ts useMoveBags.
- [done] Lock in rules: firestore.rules `lockedOk()` on bags update.
- [done] Release only by order/sales approver, with reason: app/bags.tsx (release action), store/bags.ts `releaseOps`.
- [done] Repair of broken locks / container qty / orphan kids: store/bags.ts `brokenLockOps`, `useLockRepair` (runs for approvers/sales).
- [done] Make bill explains why an order can't load: app/sales.tsx `orderNote`.
- [done] Container moves with its bags; a bag inside a container can't move alone.
- [partial] Flag "locked bag released": kind exists (store/flags.ts), not yet written on release.

## 2. Production, material, negative switch
- [done] Recipe shortage → blocked (switch on) or flagged (noMaterial/negMaterial): components/sheets/ProductionSheet.tsx.
- [done] Switch "Block negative stock": app/machines.tsx (admin), settings/production.blockNegative.
- [done] Turned-down production returns material: store/approvals.ts decideProduction (prodUseEditOps).
- [done] Pending production not sellable / not packable: usePendingProduction in bags, sales, DeliverySheet.
- [done] Production entry offers "Own stock" or "Job: vendor →" (opens Job work).

## 3. Cancel flow, Cancelled tab, payment reversals
- [done] Cancel + bag release + cancelInfo in one save: store/orders.ts cancel/decideOrder.
- [done] Cancelled tab (asked by, approved by, reason, bags) + "Book again": app/orders.tsx CancelledTab.
- [done] Payment reversal: Statement "Reverse…" → reason → waits for Finance (apAmount) → reversal puts due back, statement shows both lines: store/paycheck.ts, app/statement.tsx.
- [done] UPI/bank slip check: amount, reference, payer name (OCR) and duplicate UTR (customer + supplier) → payment waits for Finance + flag: lib/ocr.ts slipIssues, store/paycheck.ts checkPayment, store/supplierPay.ts.
- [done] Switch "Block duplicate UTR": app/machines.tsx, settings/production.blockDupUtr.

## 4. Customer record and search
- [done] One CustomerPicker (name, phone, GSTIN; shows due): components/CustomerPicker.tsx; used in bill, quick sale form, book order, payment.
- [partial] Customer fields: gstin/stateCode/billAddress exist; B2B/B2C type, notes, aliases not yet.

## 5. Accountability, notifications, planner, job work, language
- [done] Flags list with "Mark explained" + note: app/approvals.tsx FlagsSection.
- [done] Stock check: components/sheets/StockCountSheet.tsx (approver: corrects + flag; others: flag only).
- [done] Notifications tab (bell, for everyone): Approvals / Flags / Low stock; low material → pre-filled purchase (qty, last supplier, rate).
- [done] More: Recently used / Most used (per user, on the phone): lib/usage.ts, app/more.tsx QuickPages.
- [done] Order priority Urgent/Normal/Low → planner order; urgent red; Home slide shows top 3: store/planner.ts, store/targets.ts, components/TodayCarousel.tsx.
- [done] Job work page: vendor material register, job orders (approval apTrials), made entries (vendor material used, flag on overuse), challan, bill → trial invoices: store/jobs.ts, app/jobs.tsx.
- [done] Language switch in every page header (instant); check script `npm run check:lang`.
- [todo] Flags: approved bill not delivered after 2 days; reservations older than 7 days; unapproved production used.
- [todo] Notifications "Due" section; planner "Order material" per row and suggested machine.
- [todo] Recently used saved in the user's profile (now phone only).
