# Order Tracking, Godown & Follow-up System

A production-ready ERP and order tracking web application built for Indian manufacturing businesses (shuttering plates, scaffolding, cuplock systems, props, jacks, and steel construction materials).

Built with **Next.js 15 App Router**, **TypeScript (Strict)**, **React 19**, **Tailwind CSS**, **MongoDB Atlas (Mongoose)**, **Auth.js v5**, **Cloudinary**, **`@react-pdf/renderer`**, and **Anthropic Claude AI**.

---

## Core Architecture

1. **The Data Wall (`ownerScope`)** — [`src/lib/scope.ts`](src/lib/scope.ts)
   - `admin` sees company-wide data across all staff.
   - `staff` strictly sees only their own customers, orders, payments, shipments, follow-ups, and attachments.
   - Accessing another user's document returns `404 Not Found` (never `403`), preventing data disclosure.
   - Company-wide Godown (`Product` & `StockMovement`) displays stock quantities to all staff while restricting party reservation breakdowns to Admin.
2. **Enforced Business Rules**
   - Maximum **4 active staff accounts** enforced server-side.
   - Sequential atomic document numbering in IST Financial Year (`QT/<FY>/0001`, `INV/<FY>/0001`, `CH/<FY>/0001`).
   - Authoritative server-side GST & total calculations (CGST + SGST intra-state, IGST inter-state).
   - Optimistic concurrency (`version` field) and idempotency keys (`x-idempotency-key`) preventing duplicate creates/payments/shipments.
3. **Live Godown Inventory**
   - Append-only `StockMovement` ledger (`OPENING`, `PURCHASE`, `PRODUCTION`, `DISPATCH`, `RETURN`, `ADJUSTMENT_IN`, `ADJUSTMENT_OUT`).
   - `On Hand`, `Reserved`, and `Available = On Hand - Reserved` computed dynamically via aggregation.
4. **Production, Partial Shipments & Public Tracking**
   - Item-level production progress (`IN_PRODUCTION`, `READY`, `PARTLY_DISPATCHED`, `DISPATCHED`), partial Delivery Challans & per-shipment Tax Invoices, and POD delivery tracking.
   - Public `/track/[token]` page (no login, `noindex`, rate-limited, 60-second client refresh, zero pricing/payment exposure, `visibleToCustomer`-filtered photos only).
5. **AI Document Scanner (`/orders/scan`)**
   - Uploads Party PO/Quotation directly to Cloudinary -> extracts party, items, totals, and confidence scores via `@anthropic-ai/sdk` -> highlights low-confidence fields or total mismatches -> blocks **Create Order** until reviewed and confirmed.

---

## Environment Variables

Copy `.env.example` to `.env.local` for local development and set all variables in Vercel **Project Settings → Environment Variables**:

| Variable | Required | Description |
| :--- | :---: | :--- |
| `MONGODB_URI` | **Yes** | MongoDB Atlas replica-set connection string |
| `AUTH_SECRET` | **Yes** | Random 32+ char secret (`openssl rand -base64 32`) |
| `AUTH_URL` | **Yes** | Canonical app URL (`http://localhost:3000` or `https://your-domain.vercel.app`) |
| `NEXT_PUBLIC_APP_URL` | **Yes** | Public app origin for tracking & sharing links |
| `CLOUDINARY_CLOUD_NAME` | **Yes** | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | **Yes** | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | **Yes** | Cloudinary API secret |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | **Yes** | Cloudinary cloud name exposed to browser |
| `ANTHROPIC_API_KEY` | Optional | Server-only Anthropic key for `/orders/scan` OCR (fallback if Gemini not set) |
| `ANTHROPIC_MODEL` | Optional | Claude model ID (defaults to `claude-3-5-sonnet-20241022`) |
| `GEMINI_API_KEY` | Optional | Free-tier Google AI Studio Gemini key for `/orders/scan` OCR (preferred if set) |
| `GEMINI_MODEL` | Optional | Gemini model ID (defaults to `gemini-2.5-flash`) |

> Company legal name, address, GSTIN, bank details, UPI ID, logo, GST defaults, prefixes, and scan daily limits are stored in MongoDB (`Settings` collection) and managed at `/admin/settings`.

---

## Setup & Operations Commands

### 1. Install Dependencies & Seed First Admin
```bash
npm install
npx tsx scripts/seed-admin.ts
```
Follow the interactive prompt to enter the Admin name, email, and strong password (`mustChangePassword` applies on first login for created users).

### 2. Add Staff Accounts (Max 4 Active)
1. Sign in as **Admin** at `/login`.
2. Navigate to `/admin/users` and create up to **4 active staff accounts**.
3. New staff users are automatically required to change their initial password upon first login.

### 3. Reset Business Data (Clean Wipe)
Wipes all operational collections (Orders, Customers, Payments, Shipments, Products, StockMovements, FollowUps, Activities, Attachments, ScanLogs, Counters) while keeping Users and Company Settings:
```bash
npx tsx scripts/reset-data.ts
```
Requires typing `DELETE ALL DATA` (and `--force` in `NODE_ENV=production`).

### 4. Migrate Legacy Single-Shipping Orders & Import Products CSV
Converts legacy orders carrying `order.shipping` fields (without `Shipment` rows) into Shipment #1 records:
```bash
# Preview only (default dry-run)
npm run migrate:shipments

# Apply changes
npm run migrate:shipments -- --apply
```
Bulk import Godown products + opening stock from CSV (`--dry-run` default):
```bash
npm run import:products -- --file products.csv
npm run import:products -- --file products.csv --apply
```

### 5. MongoDB Atlas Backup & Restore
Set automated daily snapshots in MongoDB Atlas (**Backup → Continuous Cloud Backup**). For manual CLI backups:
```bash
# Backup
mongodump --uri="$MONGODB_URI" --out=./backups/$(date +%Y-%m-%d)

# Restore
mongorestore --uri="$MONGODB_URI" --drop ./backups/YYYY-MM-DD
```

---

## Quality & Build Verification

```bash
npx tsc --noEmit
npm run lint
npm test
npm run build
```

---

## Deploying to Vercel

1. Push the repository to GitHub (`main` branch).
2. In **Vercel Dashboard**, click **Add New → Project** and import the repository.
3. Under **Environment Variables**, add `MONGODB_URI`, `AUTH_SECRET`, `AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `CLOUDINARY_*`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `ANTHROPIC_API_KEY`, and `ANTHROPIC_MODEL`.
4. Ensure MongoDB Atlas **Network Access** permits Vercel IP connections (`0.0.0.0/0` or Atlas Vercel Integration).
5. Trigger **Deploy**.
6. Run `npx tsx scripts/seed-admin.ts` targeting the production `MONGODB_URI` to create your live Admin account.
7. Configure uptime monitoring (UptimeRobot / BetterStack) against `https://your-domain.vercel.app/api/health`.

---

## Production Go-Live Checklist

- [ ] **Backups Verified**: MongoDB Atlas snapshots enabled and one manual `mongodump` backup verified.
- [ ] **Real Admin & Settings**: Initial Admin created; company name, logo, GSTIN, state, bank/UPI details, prefixes, and terms saved in `/admin/settings`.
- [ ] **Real Users Added**: Up to 4 active staff accounts created in `/admin/users`; first-login password change verified.
- [ ] **Real Products & Opening Stock**: Shuttering plates / steel products imported or created in `/godown` with accurate HSN codes and minimum stock thresholds.
- [ ] **One Real Order End-to-End**: Create party -> create quotation (or test `/orders/scan`) -> download Quotation PDF (`₹` renders cleanly) -> record Advance payment -> log Production (`In production X%`) -> dispatch partial Shipment & verify Challan/Invoice PDF -> mark Delivered with POD photo -> confirm stage transitions to `DELIVERED` and stock On Hand/Reserved updates accurately.
- [ ] **Data Wall Test**: Sign in as Staff A, verify Staff B's customer/order IDs return `404`, and confirm reservation party details remain hidden on `/godown` while Admin `/admin/reports` shows full pipeline & scan usage.
- [ ] **Public Link Privacy Test**: Open `/track/[token]` in Incognito; verify zero prices, payments, or internal notes are visible and 60s refresh works.
- [ ] **Mobile Phone Test (360px)**: Verify login, global search, dashboard cards, `/orders/new`, `/orders/[id]`, `/followups` Call/WhatsApp links, `/godown`, and `/orders/scan` camera capture on a real mobile screen or 360px viewport.
