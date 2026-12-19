# Handover notes: VPP – Virendra Plastic Products

Last updated 17 Dec 2026. This repo started as a copy of the Abhishek Enterprises (fly ash brick) app and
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
npx expo start --web --port 8081     # http://127.0.0.1:8081/?demo=1
./node_modules/.bin/tsc --noEmit -p .  # type-check; then `git checkout -- app/tsconfig.json`
```

## Open items
- Product rates are 0: set them in More → Price list.
- Recipes (grams per piece, masterbatch %) are empty until the admin adds them.
- Partners are "Owner" and "Partner": rename them in More → Partners.
- The showcase page has no phone or address yet (More → Showcase page).
- Masterbatch colours, mug and cap colours are a starting guess: add or hide as needed.
