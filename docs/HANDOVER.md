# Handover notes: VPP – Virendra Plastic Products

Last updated 19 Dec 2026. This repo started as a copy of the Abhishek Enterprises (fly ash brick) app and
was set up for an injection moulding firm.

## What changed from the brick app
- **Removed:** solar / Renac inverter, Smart Life (Tuya) devices, generators + diesel run log, cameras,
  their permissions (`seeSolar`, `seeDevices`, `controlDevices`, `generators`, `seeCameras`), screens,
  sheets, Cloud Functions and Firestore rules. The bundled brick photos and the brick app icon are gone.
- **Weather kept**, but the app now asks Open-Meteo itself (free, no key, no Cloud Function). The admin sets
  the town in More → Weather place (`settings/weather`: `place`, `pinLat`, `pinLon`).
- **Products:** `Mug 1L <colour>` and `96 Cap <colour>`, categories `mug`, `cap`, `other`. Each product has a
  `colour` (ids in `COLOURS`, `store/catalog.ts`); `ProductArt` draws a mug or cap in that colour.
  Products → *Add another colour of this* copies a product as a new colour.
- **Raw material:** PP, HDPE, regrind, masterbatch (colours as sizes), carton, poly bag. Recipes show
  grams per piece.
- **Delivery vehicles:** tempo / pickup, truck, customer pickup. **Expenses:** electricity, labour,
  mould / machine repair, diesel / transport, other. **Challan prefix:** `VPP`.
- **Branding:** `app/src/config/brand.ts` (name, short name, logo letter, about text). App ids
  `com.virendraplastic.stock` and `com.virendraplastic.stock.lite`.

## Firebase
Project `vpp-15cef` (number 600940493623), web app "VPP Stock". `app/src/config/firebase.ts` holds its
web config. While `apiKey` is empty the app always runs in demo mode (data in the browser only). Sites:
`https://vpp-15cef.web.app` and `https://vpp-15cef-vivid.web.app`.

## Groups and batches (schema 4, 19 Dec 2026)
- **Groups:** colours of the same item form a group (`Mug 1L`, `96 Cap`). Stored in `meta/catalog.groups`;
  each product gains `groupId` + `batchId`. Product ids, stock, sales and history are unchanged.
- **Batches = quality grades** inside a group (Standard, Premium, Economy…), each with a material
  (raw material id, e.g. `pp`) and a quality label. One batch is the standard one; new colours join it.
- **Rates:** a batch's rate is written to every colour in it (`meta/prices`, per product as before, so old
  apps and sales keep working). Changing the group's Standard rate leaves colours in other batches alone.
  Edit in More → Products → *Edit group*, or More → Price list (one rate per batch).
- **Upgrade:** `MIGRATIONS[3]` in `store/migrations.ts` runs once when the admin opens the new app: it
  only adds `groups`, `groupId`, `batchId`. Until then groups are worked out from product names
  (`resolveGroups` in `store/catalog.ts`), so nothing breaks either way.
- **Classic site only:** grouped Stock screen (pick a colour → the mug/cap drawing and the overview follow
  it), grouped Home summary, grouped Products / Price list, visual refresh (`components/WebPolish.tsx`,
  tokens), festival colours on every page's header card. The vivid site keeps its old screens.

## Orders and production targets (classic, More → Order check & targets)
- **Order check** (`app/orders.tsx`): customer, required-by date, lines (group → colour → qty, rate from
  the price list). Shows live: from stock vs to make, ETD, late-by days, output needed per day vs the
  group's output, raw material needed vs stock (after earlier orders), cost (recipes at purchase rates +
  labour + other), profit and margin (only for people who can see money). Share quote, Place order.
- **Order book:** `orders/{id}` status open → confirmed | cancelled. An open order changes no money or
  stock; it counts toward targets. *Confirm as sale* books each line as a normal pending sale
  (`SaleInput.extra` stores `bookedLines` in the same write), so dues and deliveries work as before.
- **Planning** (`store/planner.ts`, pure): open sales (undelivered part) and open orders, sorted by date,
  take free stock first; the rest queues per group at its output per working day. Output per day =
  *Planned output* set in Edit group (`group.dailyCapacity`), else the average of the last 30 days'
  production (≥3 days), else unknown. Off weekdays: `settings/production.offDays` (admin, default Sunday).
- **Production targets** tab: per group today's target vs made today, total to make, per-day need to meet
  every date, per colour orders / stock / to make.

## Home first slide, logo and card details (classic)
- Home's top card now opens on **Open orders · today's target** (`useHomeTargets` in `store/targets.ts`):
  open orders, pieces still to make, late count, next order + ETD, today's made / target per group,
  then **Not in bags (loose)** = stock − pieces in bags, top colours. Tap → Orders / Bags. People who
  can't see sales only get the loose part (orders hold customers and rates).
- Logo: `assets/brand/vpp-logo.png` (cropped from the firm's logo) via `components/BrandLogo.tsx` in the
  sidebar, sign-in, opening screen and showcase. App icons / favicon are unchanged.
- Visiting card details in `config/brand.ts` (`tagline`, `ranges`, `contact`): shown on the public
  showcase page (contact people, email, address with map link) and the sign-in tagline.

## Bags and tags (classic, More → Bags & tags; `app/bags.tsx`, `store/bags.ts`)
- `bags/{no padded to 3}`: no, productId|null, qty, status filled|empty|gone, born, customer?, saleId?,
  log (last 40). Doc id = the number, and `born` can't change, so two phones can't create the same
  number (the app retries with the next one).
- Bags are a layer over product stock: **loose = stock − pieces in bags**. Pack / move / to loose / top up
  change no stock. *For a sale* records a normal delivery (stock down) with the bag change
  (`DeliveryInput.extra`); *Reject* records a rejection. *Send whole bag* marks it **gone**: number
  retired for good. Emptied bags are reused first (lowest number) when packing.
- Pieces per bag: Edit group → *Pieces per bag* (`group.bagSize`); any bag can hold any product.
- Tags: Code 128 barcode `VPP-BAG-007` (`components/Barcode.tsx`, checked with ZXing), printed via the
  browser (only the tag sheet prints). Scanning: a USB/Bluetooth scanner types into the scan box + Enter;
  the camera button appears where the browser has BarcodeDetector (Chrome on Android); or type the number.
  Scanning a retired number says which customer it went to.

## Features (unchanged from the original)
Production (1st/2nd half by time), stock add / reject, sales with deliveries and drivers, payments, dues,
expenses paid by partners and settling them, price list, reports, activity, raw material purchases
(ordered → delivered) and auto-use in production, public showcase page, test-data copy for the admin,
English / Hindi / both, festival themes, offline banner.

## Data (Firestore)
Same as the brick app minus `power`, `iot`, `iotLog`, `iotEvents`, `machines`, `genRuns`, `cameras`, plus
`settings/weather`. Rules: `firestore.rules`; checks: `firebase-tests/rules.test.mjs` (run in CI on every
deploy; locally `npm run test:rules`, needs Java 11+).

## Deploy
Push to `main` → `.github/workflows/deploy.yml`: build both website designs, rule checks, publish rules +
sites, then Cloud Functions (visit counter only, Blaze plan; allowed to fail). `[apk]` / `[lite]` in the
commit message builds the Android apps. Status of each run: branch `ci-status`.

## Working on it locally
```
cd app
npx expo start --web --port 8082     # http://127.0.0.1:8082/?demo=1  (ALWAYS ?demo=1: the real config is filled in)
./node_modules/.bin/tsc --noEmit -p .  # type-check; then `git checkout -- app/tsconfig.json`
```

## Open items
- Product rates are 0: set them in More → Price list.
- Recipes (grams per piece, masterbatch %) are empty until the admin adds them.
- Partners are "Owner" and "Partner": rename them in More → Partners.
- The showcase page has no phone or address yet (More → Showcase page).
- Masterbatch colours, mug and cap colours are a starting guess: add or hide as needed.

## GST bills, bag locks, tag history (classic only)
- **Reserve bags for an order** (Orders → Pack bags): bags get `lockedFor {kind:'order', id, customer}`, optionally inside one container tag. Locked bags count as "Packed & reserved"; it is still not a sale. Cancelling the order releases them to stock.
- **Bills** (Sales → New bill, or Orders → Make bill): several items, B2B (rate + GST) or B2C (GST included), CGST/SGST or IGST by buyer state. B2B pieces must leave in bags; B2C may go loose. Bag suggestion order: the owner's bags, then full bags, then the nearest bag for the rest, with an optional top-up from loose. One commit writes the sales, the stock, the bags, the `invoices/inv-{key}` document and the customer GSTIN. Invoice numbers are `PREFIX/FY/0001`.
- **PDF**: `/invoice?id=` (tax invoice) and `/invoice?order=` (order confirmation); A4 colour, stamp and signature boxes on B2B. `lib/printDoc.ts` prints only the sheet.
- **Billing & GST** (More, admin): `settings/billing`, which holds the GSTIN, the default 18% rate, HSN, prefix, bank details and terms.
- **Tag history**: every bag change also writes `bagMoves/{id}` (never edited); see the Bags → Tag history tab.
- Rules and tests: `bags` (kind, lockedFor, inside), `bagMoves`, `invoices`, `settings/billing`, plus customer gstin, stateCode and billAddress.
- **Quick sale** (Bags → open a bag → Quick sale): enter name, phone and pieces; it makes a B2C bill from that bag and saves the browser's location in `sale.geo`. These sales show on **Sales map** (`/salesmap`, Leaflet/OSM loaded from unpkg, web only).
- **Sales page**: today's sales are grouped into one card per customer, sorted open → delivered → finished. "Take payment ₹X" opens Add payment with the amount filled in. Once everything is delivered and the customer's dues are covered, **Finish** sets `finished` on those sales (the rules allow finished, finishedAt and finishedBy).
- **Printing**: `printDoc()` opens the document alone in a new tab, and that tab starts the print dialog by itself.
- **Recipes by group**: a recipe saved with productId `g:<groupId>` covers every colour in the group; a recipe for one colour overrides it (`recipesFor`).
- **Reports**: filter by group, then by colour; the "All" view adds a table of produced and sold per group.
- **Raw material groups**: Granules, Colour, Packing, Consumables & maintenance, Other (`MAT_GROUPS`; built-in materials have a default group). Built-in Silicone spray (pcs) and Hydraulic oil (L) added. The admin's pencil button edits name, group, quality grades (Virgin/Medium/Low, each kept as its own stock line like sizes), low level, or hides a material. Edits are saved in `meta/materials.edits`, so built-in materials can be changed too; hidden materials drop out of pickers and the stock list.
- **Quick sale** (Home): sells loose pieces straight from stock (group → colour → pieces), with no bag needed; pieces sitting in bags are not offered. Quick sale from inside a bag still works.
- **Sales page on phones**: field pairs and button rows wrap to full width.
- **Material type / colour / size** are kept as three separate lists (`qualities`, `colours`, `sizes`). Every combination becomes a stock line, e.g. "PP granules · Virgin · Red" (`withVariants`). Stock entered before a type was set stays on its own line.
- **Delete**: the admin can delete a raw material (added ones leave the list; built-in ones are marked `deleted`, and history keeps the name) and a bag (pieces inside become loose; logged as `deleted` in tag history).
- **Reset** (More → Reset data): new choices are orders/bags/tag history, raw material (purchases, use, stock), recipes, and setup (product list, prices, material list). "Everything except logins & access control" ticks every choice. Users, logins, permissions, partners and GST settings are always kept, and live resets back up everything first.
- **New permissions**: orders, bags, billing (GST bills & quick sale), deliver, recipes, reports. If an admin hasn't set one, it follows the older permission it was split from (`PERM_FALLBACK`), so existing users see no change. These are checked in the app only; the Firestore rules still use the older permissions.
- **Material types** (redesign): `Material.types = [{name, colours[], sizes[]}]`, so each type has its own options. Stock lines are "Type · Colour · Size". `VariantPicker` picks type → colour → size in the purchase, use and recipe sheets. The Raw material screen shows a tree per material (total → type subtotal → each line) with buying rates (average and last, from delivered purchases; `useVariantRates`). Older qualities/colours/sizes saves are read through `typesOf`.
- **Machines** (`/machines`, `settings/machines`): add production records `machineId`/`machineName`, and the sheet remembers the last machine.
- **Reports → performance** (`components/Performance.tsx`), for 30 days to 1 year:
  - Production by machine and by person (per day, share, rejections, top products).
  - Sales by month, product group and salesperson (B2B/B2C split).
  - Vendor payments: payments are matched to the oldest bills first, and checked against `creditDays` (Billing & GST, default 30) for on time / late / overdue; plus the month-end dues trend overall and per customer.
- Quick sale refuses products with no price.
- **Bag tags** show the quality type's initial (`bagTagNo`: Premium bag 12 → P012) and the product's icon/photo. Barcodes stay plain numbers, and typing "P012" still finds bag 12.
- **Expenses** can be paid by "someone else" (`paidBy: 'other'`, `paidByName`). These are recorded only and are not added to partner totals.
- **Payments** can carry `paidOn`, `ref` (UTR), `bank`, `note`, plus a screenshot: a 720px JPEG at quality 0.5 in `paymentProofs/{paymentId}` (write-once, ≤400 KB, readable by sales viewers). The ledger shows the details and a "Proof" button.
- **Product picker** (`components/ProductPicker.tsx`): group → type (quality batch, shown only if more than one) → colour, with stock. Used in quick sale, GST bill lines and production.
- **OCR** (`lib/ocr.ts`): Tesseract.js 5 from jsDelivr is loaded on first use. The browser caches the script and the English data stays in IndexedDB. Images never leave the device. `parseSlip` pulls out amount (₹ often misread as %), UTR, date-time and bank. Used on customer payments, cash deposits and supplier payments.
- **Cash:** cash payments record `receivedBy/receivedByName` (at-sale cash = the seller). `cashDeposits` records cash handed to the firm's bank, with an optional slip.
- **Statement** (`/statement`, More): sales, payments received, cash deposits and supplier payments for a period (this month / last month / FY / all / dates). Shows cash held per person. Tapping a line opens its proof or bill. CSV download.
- **Company** (`/company`, admin): name (meta/app + billing firmName), short name and logo (`settings/brand`, publicly readable, cached in localStorage), and the Trials on/off switch (`settings/modules`).
- **Supplier payments** (`supplierPayments`, Raw material screen): balance per supplier = delivered − paid, with a payment form. Paid from the company or a named person. Proof can be attached later (`proofStatus` pending → attached is the only update allowed).
- **Party material** (`partyMaterial`): a write-once register of material that belongs to a party (job work), kept apart from own stock (in / used / return / scrap, with challan no.). A trial with `materialBy: 'party'` isn't charged for material and books its kg as "used".
- **Trials** (`/trials`, tab next to Home when on; permission `trials`, admin-only by default):
  - `moulds` (tag TM001, barcode VPP-MLD-001, status, corrections count) and `trials` (T0/T1… per mould, machine, plan, actual hours, cost = hours × machine rate + material + setup + delivery + other).
  - Machine board with the next free slot; `trialInvoices` (GST from Billing, CGST/SGST only, SAC 998898) with payments.
  - Machines now have `tonnage` and `ratePerHour`.
- The bottom bar (classic) is Home · Trials · Stock · Sales · More. Accounts and Reports are in More.
- The old cement / fly-ash defaults in the purchase and use sheets were removed.
- **Page views:**
  - Raw material has view buttons along the top (Stock / Purchase history / Supplier dues / Vendor stock / Usage; `?view=` opens one).
  - Sales (classic) has New sale / Open orders, plus buttons to the Order book and the Customer ledger.
- **Customer ledger** (`/ledger`, `?c=` preselects): customer dropdown, search, recent customers as chips, month chips with opening and closing, running balance, tap for bill or proof, CSV.
- **Home:**
  - A trials slide on the carousel (running X / active machines, booked, out for correction, unbilled).
  - A "Book order" quick tile opens `/orders?tab=book`. The Order check tab is renamed "Book order".
- **More:** links are grouped (`MoreGroup`): Sales & money, Production & stock, Reports & activity, Firm setup.
- **Cart flow:**
  - Sales "New bill" is a 2-step cart. Step 1: pick a product + qty → Add to cart; bags are auto-picked per line and shown with their place (Edit opens qty/rate/bag choice). Step 2, Checkout: customer, GST, totals and payment (Paid in full / On credit, mode cash/UPI/bank + UTR); `createBill` takes `payMode`/`payRef`.
  - Book order (orders.tsx) is the same: cart, then customer & date and Place order.
- **Bag storage** (`store/storage.ts`):
  - `settings/storage {areas}` holds the firm-named places; the built-in `BIN` area is "Dustbin / Recycle".
  - Each bag has `area` / `areaAt`. A move writes a bag log entry plus a bagMoves line of kind `place`.
  - Bags in the bin are never auto-picked (`suggestBags`).
  - Bags page gets a "Storage & rooms" tab (filter by place, pick many and move, manage places), and the bag detail shows its place with a "Move to" option.
  - Rules: settings/storage (stockWriter); bag `area` ≤ 24 chars.
- **Products by batch type:**
  - A batch picks its material, then that material's type (`Batch.materialType`: Virgin / Medium / Low), and the type names the batch. Colour is no longer part of the batch.
  - Coloured products in a group with several batches, or with a type set, are named "<group> <batch> <colour>" ("Mug 1L Virgin Red"). The name is built in `setCatalog`; `lineName` / `productTitle` give the same.
  - ProductPicker's first list is group × batch ("Mug 1L Virgin"), then colours.
  - The Products page lists colours under each batch, with "Add a colour to <batch>" (the sheet takes `batchId`) and per-row Hide/Show and Remove.
  - Remove sets `deleted` and asks twice. It is blocked while stock > 0. Old records keep the name via `productById`.
- **Payment proof:**
  - `components/ProofPicker` (Upload image / Camera) is used in the payment sheet, sale checkout, cash deposit and supplier pay.
  - `pickProof` (lib/photo) compresses on web with a canvas in steps until the data URL is ≤ 300 KB; native uses the image picker.
  - Proof is required for every non-cash customer payment (sheet + checkout; `createBill` `payProof` → `paymentProofs/{invoiceId}-p`) and for deposits.
  - Supplier payments still allow "proof pending".
- **Cash in hand** (`/cash`, `store/cash.ts`):
  - Per person: cash payments received (`receivedBy`), minus deposits (`fromUid`), minus approved `cashUses`.
  - A cash holder logs "spent cash on something" (pending, optional bill photo). Someone with perm `approve` approves or rejects it once.
  - Rules: cashUses create is pending only; update is status only, once.
- **Approvals:**
  - New perm `approve` (it replaced the unpushed `cashApprove`) and a new role "Approver" (approve, seeMoney, orders, reports). Owner and Manager have it.
  - Bottom tab **Approvals** (`app/approvals.tsx`, `store/approvals.ts`) is shown only to approvers, with a badge count. It has three queues:
    - **Production:** movements with `approval: 'pending'`. Stock counts them at once. Turning one down sets `rejected`, takes stock and the day's produced total back out, and `rebuild` / today flow / Performance skip it. An approver's own entry is saved `approved`.
    - **Order cancel requests:** non-approvers set `orders.cancelRequest`; the order stays open. An approver cancels (bags released) or picks "Keep order" (request cleared).
    - **Cash spending** (cashUses).
  - Nothing auto-expires: undecided items stay pending.
  - Rules:
    - movements: update only `approval` / `approvedBy` / `approvedAt`, by an approver, once.
    - orders: `cancelled` needs approve.
    - `stockWriter` includes approve, so an approver can release bags and fix stock.
