# Manufacturing Order Tracking & Follow-up Web App

A production-ready ERP and customer pipeline web application designed specifically for Indian manufacturing companies (shuttering plates, scaffolding, cuplock systems, props, jacks, and steel construction materials).

Built with **Next.js 15 App Router**, **TypeScript (Strict)**, **React 19**, **Tailwind CSS**, **MongoDB Atlas (Mongoose)**, **Auth.js v5**, **Cloudinary**, and **Anthropic Claude 3.5 Sonnet**.

---

## 🏗 Business Problem Solved
Small manufacturing units deal with multiple parties simultaneously:
`Quotation Sent` → `Advance Payment Received` → `Manufacturing (Production)` → `Shipping (Bilty / LR / Challan)` → `Delivered`.

Old parties often get neglected while new ones arrive. This application enforces:
1. **The Data Wall (`ownerScope`)**: Each staff member strictly manages their own parties, quotations, shipments, and follow-ups. Parties never get mixed between staff.
2. **Company-wide Godown**: Real-time inventory with on-hand, reserved, and available stock levels. Reservation breakdowns by party are admin-only.
3. **Daily Follow-ups Pipeline**: Late, Today, and Next 7 Days tabs with direct phone dialer and WhatsApp click-to-chat links.
4. **Stage Rule Engine**: Enforced forward-only progression for staff with advance payment and production checks. Admin override with audit logging.
5. **Direct Browser Uploads**: Bypasses server payload limits by uploading directly to Cloudinary with backend cryptographic signing.
6. **Instant PDF Generation**: Generates formatted Quotations, Proforma/Tax Invoices, and Delivery Challans with Indian currency formatting and GST state split (CGST+SGST vs IGST).
7. **Document Scanning (PO Scan)**: Claude 3.5 Sonnet extracts party name, GSTIN, and line items directly from PO photos or PDFs into new orders.
8. **Public Live Tracking Page (`/track/[token]`)**: Secure link for parties with zero price/payment leaks and WhatsApp share button.

---

## 🛠 Tech Stack
- **Framework**: Next.js 15.1.7 (App Router), React 19, TypeScript (Strict)
- **Styling**: Tailwind CSS, Lucide React icons
- **Database**: MongoDB Atlas with cached Mongoose serverless connection helper
- **Authentication**: Auth.js (NextAuth v5 beta), Credentials provider with bcryptjs, rate limiting, and 15-minute brute-force lockout
- **Validation**: Zod (all inputs validated server-side)
- **Document AI**: Anthropic SDK (Claude 3.5 Sonnet) for PO extraction
- **Media Storage**: Cloudinary signed client-side direct uploads (with canvas compression to max 1600px)
- **PDF Engine**: `@react-pdf/renderer` in Node.js Route Handlers
- **Testing**: Vitest unit test suite

---

## 🔐 Roles and The Data Wall

Two roles exist: **`admin`** and **`staff`** (maximum 4 active staff accounts).

### `ownerScope(user)` Rule
Implemented in `src/lib/scope.ts`:
- Returns `{}` for **`admin`** (full company-wide access).
- Returns `{ ownerId: user.id }` for **`staff`** (strictly restricted to their own parties/orders).
- Every query, read, update, and delete in API routes and server components spreads `...ownerScope(user)`.
- If a staff member attempts to access an ID belonging to another staff member, the API returns **`404 Not Found`** (not 403), ensuring zero information disclosure.

### Admin Privileges
- Add and deactivate staff accounts (max 4 active staff), reset passwords.
- Company Settings (company name, GSTIN, bank details, logo, terms).
- Product Master edit & stock adjustments in Godown.
- View staff-wise performance reports and company summary.
- Filter dashboard, orders, and follow-ups by staff.
- Reassign a customer or order to another staff member.
- Reverse order stages or edit issued invoices (with logged audit override).

---

## ⚙️ Environment Variables for Vercel & Local

Configure the following variables in `.env.local` locally and in Vercel **Project Settings → Environment Variables**:

| Variable | Required | Description | Example |
| :--- | :---: | :--- | :--- |
| `MONGODB_URI` | **Yes** | MongoDB Atlas connection string | `mongodb+srv://user:pass@cluster0.xxx.mongodb.net/ordertracking` |
| `AUTH_SECRET` | **Yes** | 32+ character random string for JWT sessions | `openssl rand -hex 32` |
| `AUTH_URL` | **Yes** | Canonical app URL (Vercel domain or custom domain) | `https://your-domain.vercel.app` |
| `NEXT_PUBLIC_APP_URL` | **Yes** | Public app URL for customer tracking links | `https://your-domain.vercel.app` |
| `CLOUDINARY_CLOUD_NAME` | **Yes** | Cloudinary Cloud Name | `your_cloud_name` |
| `CLOUDINARY_API_KEY` | **Yes** | Cloudinary API Key | `123456789012345` |
| `CLOUDINARY_API_SECRET` | **Yes** | Cloudinary API Secret | `your_api_secret` |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`| **Yes** | Cloudinary Cloud Name for client | `your_cloud_name` |
| `ANTHROPIC_API_KEY` | Optional | Anthropic API key for PO document OCR | `sk-ant-...` |
| `ANTHROPIC_MODEL` | Optional | Model identifier (defaults to sonnet) | `claude-3-5-sonnet-20241022` |

---

## 🚀 Quick Start & Seeding

### 1. Install Dependencies
```bash
npm install
```

### 2. Seed Initial Admin Account
Creates the super-admin user:
```bash
npm run seed:admin
```
- **Email:** `admin@mahavirsteel.com`
- **Password:** `Admin@123456`

### 3. Seed Comprehensive Realistic Demo Data
Creates 2 staff members, master Godown products with stock, 5 parties across North India, and 8 orders across all 5 stages (with advance payments, ready-to-ship orders,challans, and late follow-ups):
```bash
npm run seed:demo
```
- **Staff 1:** `ramesh@mahavirsteel.com` / `Staff@123456`
- **Staff 2:** `suresh@mahavirsteel.com` / `Staff@123456`

### 4. Run Development Server
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

---

## 🧪 Testing & Verification

Run the full Vitest unit test suite (89+ tests covering data wall isolation, stage rules, totals calculations, GST state splitting, godown reservations, challans, uploads, and public tracking privacy):

```bash
npm run test
```

Run linter:
```bash
npm run lint
```

Run production build:
```bash
npm run build
```

---

## 🚢 Deploying to Vercel (Step-by-Step)

1. **Push to Git**: Push your repository to GitHub / GitLab.
2. **Import Project**: In [Vercel Dashboard](https://vercel.com), click **Add New** → **Project** and import your repository.
3. **Configure Environment Variables**:
   Add `MONGODB_URI`, `AUTH_SECRET`, `AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `CLOUDINARY_*`, and `ANTHROPIC_*`.
4. **Deploy**: Click **Deploy**. Vercel will build and deploy the Next.js App Router application.
5. **Initialize Production Database**:
   Run the seed scripts locally targeting your Atlas production database:
   ```bash
   npm run seed:admin
   ```
6. **Set up Uptime Monitoring**:
   Add a monitor (BetterStack, UptimeRobot, or Pingdom) hitting:
   `https://your-domain.vercel.app/api/health`

---

## ✅ Production Go-Live Checklist

- [ ] **MongoDB Atlas Whitelist**: Ensure Network Access allows `0.0.0.0/0` (includes all serverless Vercel IP nodes).
- [ ] **Admin Credentials**: Log in with initial admin account, update email and set a strong master password.
- [ ] **Company Profile**: Complete company legal name, address, GSTIN, and Bank A/C details in `/admin/settings`.
- [ ] **Staff Accounts**: Add up to 4 staff accounts in `/admin/users` and distribute credentials.
- [ ] **Godown Catalog**: Import or enter standard products (plates, cuplock, props, jacks) in `/godown`.
- [ ] **Direct Cloudinary Uploads**: Verify image and PDF uploads for receipts and bilty in order attachments.
- [ ] **Delivery Challans**: Confirm serial numbering (`CH/<FY>/0001`) and PDF generation for partial shipments.
- [ ] **Customer Tracking Privacy**: Open a public tracking link (`/track/[token]`) in incognito to verify zero price/rate leaks.
- [ ] **Mobile Responsiveness**: Test `/dashboard`, `/orders`, and `/godown` on mobile device or responsive emulator (360px width).
- [ ] **Daily Follow-ups**: Verify overdue follow-ups display red badges and quick WhatsApp/Call links work properly.
