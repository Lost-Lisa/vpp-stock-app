# VPP – Virendra Plastic Products · Stock & Accounts

Stock, production, sales, dues, expenses and raw material for an injection moulding firm (1 L mugs and
96 caps in colour variants). Adapted from the Abhishek Enterprises app: same code, with solar, Smart Life
devices, generator log and cameras removed.

> Read [docs/HANDOVER.md](docs/HANDOVER.md) for features, data and deploys.

One React (Expo) codebase → the **website** and the **Android app** look and work the same.
Data lives in **Firebase Firestore** (free Spark plan is enough), cached on each phone/browser and synced live.

```
app/                 the app (React Native + Expo, web + Android)
firestore.rules      who may read/write what (nothing can ever be deleted)
firebase.json        Firebase Hosting (website) + rules deploy settings
firebase-tests/      automatic checks for the rules (local emulator)
```

**Until step 1 is done the app runs in demo mode** (data kept only in that browser), so you can try it first.

---

## 1. Create the Firebase project (once)

1. https://console.firebase.google.com → *Add project* → name it e.g. `vpp-stock`. Note the **project id**
   it gives you (if `vpp-stock` is taken it adds a suffix, e.g. `vpp-stock-1a2b3`).
2. **Authentication → Sign-in method**: enable **Google** and **Email/Password** (username + PIN logins use it).
3. **Firestore Database → Create database** → production mode → region **asia-south1 (Mumbai)**.
4. **Project settings → Your apps → Web (</>)** → register an app → copy the `firebaseConfig` values into
   `app/src/config/firebase.ts` (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId).
5. If your project id is not exactly `vpp-stock`, replace `vpp-stock` with it in `.firebaserc`
   (3 places) and set the GitHub repo variable `FIREBASE_PROJECT` to it (step 2).

## 2. Automatic deploy from GitHub
Every push to `main` builds the website and publishes it plus `firestore.rules` (`.github/workflows/deploy.yml`).
- Repo **secret** `FIREBASE_SERVICE_ACCOUNT` = JSON key of a service account with the roles *Firebase Admin*,
  *Service Account User* and *Service Usage Consumer* (Google Cloud console → IAM → Service accounts).
- Repo **variable** `FIREBASE_PROJECT` = your project id.

Site: `https://<project-id>.web.app` (second design: `https://<project-id>-vivid.web.app`).
Cloud Functions are only used for the website visit counter and need the paid Blaze plan; without it that
step shows a warning and everything else still deploys.

## 3. Try it on your PC (Windows)

Install **Node.js 22 LTS**, then in PowerShell in this folder:
```
npm install
cd app
npm install --legacy-peer-deps
npx expo start --web
```
Open `http://localhost:8081`. The **first person to sign in** sees "First-time setup", becomes **Admin**,
and creates the firm. Everyone after that waits for the admin's approval.
Then: More → **Weather place** (e.g. your town), More → **Products** (rates, more colours),
More → **Raw material per product** (grams per piece).

## 4. Android APK
Put `[apk]` in a commit message on `main` (or Actions → Run workflow → tick *Also build the Android APK*).
The APK appears as the GitHub release `android-latest`. Optional signing secrets:
`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD` (key alias `vpp`).
For Google sign-in inside the APK fill `googleClientIds.web` in `app/src/config/firebase.ts`.

---

## How it works

**Products and colours** – every colour is its own product with its own stock (Mug 1L Red, Mug 1L Blue,
96 Cap Red …), drawn in its colour. More → Products → open one → *Add another colour of this* makes the
next colour with the same type, unit, rate and low-stock level. Hide a colour you stop making; its history stays.

**Raw material** – PP and HDPE granules (kg, bought by the 25 kg bag or ton), regrind, masterbatch
(one stock line per colour), cartons and poly bags. More → Raw material per product: for a batch (e.g.
1,000 mugs) type the kg of each material; the app shows grams per piece and cost per piece, and takes
it out of stock automatically whenever production is added.


**People & permissions** (More → People, admin only)
- Google sign-in or "New here? Sign up" (username + PIN) → shows up as *Pending* → admin approves and picks a group.
- Groups: Owner, Manager, Sales, Worker (production only), Viewer, or Custom switches per person:
  add production · add stock/reject · add sales · add payments · add expenses · see money · enter for others.
- Workers never download sales/expense data at all (enforced by `firestore.rules`, not just hidden).
- Admin can add username + PIN people directly. A forgotten PIN: the person changes it in their profile,
  or the admin disables that login and adds a new username.

**Production & stock**
- No shift picker. Before 2 PM = 1st half, after = 2nd half (set in `config/firebase.ts`).
- "Entered by" = whoever is logged in. People with *enter for others* can pick who produced it.
- Stock only goes **up** (production, add stock) and **down** by a sale or a **reject** (breakage / quality / other).
  Nothing is edited or deleted; every entry keeps who, when, and from which device.
- Tap any product on the Stock tab to add stock or reject.

**Home** – the top card slides by itself: today's production (all products, 1st/2nd half) → sales → dues →
week/month totals. The weather for the town set in More → Weather place shows in the header.
Workers only see production.

**Clearing test data** – More → Data → *Change start date*. Everything before that day is ignored in stock,
dues and lists (never deleted). *Recount totals* rebuilds the counters from the entries if ever needed.

**Free-plan usage** – stock/dues are counters, and lists load only the last 7 days (expenses: this month), so
~10 people opening the app many times a day stays well inside the free 50,000 reads/day.

## Updating the app later (compatibility promise)
- `APP_SCHEMA` in `app/src/config/firebase.ts` is the database layout version.
- Every new version only **adds** fields/collections, never renames or removes, and bumps `APP_SCHEMA` with a
  step in `app/src/store/migrations.ts`, run once by the first admin who opens the new app.
- An older app opening a newer database shows "Update the app" instead of writing wrong data.
- The Google Sheets export (next phase) reads the same field names, so it keeps working across versions.

## Checking the rules (optional, needs Java 11+)
```
npm run test:rules
```

## Not built yet (next phases)
Calendar with charts · Google Sheets two-way sync with
daily/weekly/monthly Drive backups · WhatsApp OTP and group bot · reports.
