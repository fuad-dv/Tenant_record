# Shiraji Villa — Tenant Management System

A web app for running one rental building: register tenants, record monthly rent and advance deposits, track dues, print thermal receipts that anyone can verify by scanning a QR code, and text tenants in Bangla from your own phone.

![Status](https://img.shields.io/badge/status-in%20development-d4a64e?style=flat-square)
![Platform](https://img.shields.io/badge/platform-web-8aa4c8?style=flat-square)
![Firebase](https://img.shields.io/badge/backend-Firebase-6f7279?style=flat-square)
![License](https://img.shields.io/badge/license-proprietary-e07a73?style=flat-square)

**Live app:** [tenant-record-three.vercel.app](https://tenant-record-three.vercel.app)

![Dashboard](screenshots/dashboard.png)

> Screenshots use sample tenants and figures, not real records.

---

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Data model](#data-model)
- [Getting started](#getting-started)
- [Deployment](#deployment)
- [Configuration notes](#configuration-notes)
- [Security](#security)
- [License](#license)

---

## Features

**Dashboard**
- Number of active tenants, expected monthly rent and average rent per tenant
- Quick actions for the four most common tasks

**Tenants**
- Register tenants with name, phone, email, NID, monthly rent and prepaid meter number
- Search by name, phone or NID
- Edit tenant details, or deactivate and reactivate a tenant without losing their history
- Payment history per tenant, combining rent and advance records with the newest first

**Payments**
- Record monthly rent with the rent month, paid amount and due amount
- Optional gas bill per payment, ৳1,080 by default
- Record advance or security deposits, with their own due tracking
- Pay off an outstanding due later from the history view; the record updates in place
- Every payment gets an invoice number automatically: `INV-YYYY-XXXX` for rent and `ADV-YYYY-XXXX` for advances

**Receipts**
- One-click printing to an 80mm thermal POS printer
- Each printed receipt carries a QR code linking to a public verification page
- The verification page (`receipt.html`) shows the paid amount, any due, and the building's prepaid meter codes

**SMS notifications (no gateway, no API key)**
- After every rent payment, advance payment or **Pay Due**, a *Send SMS to tenant* card shows the tenant, their number and an editable Bangla message
- **Open SMS app** opens the phone's own messaging app with the number and text filled in; you tap Send there. **WhatsApp**, **Copy message** and **Skip** are on the same card
- **Send due reminder** buttons on tenants and history rows that still owe money
- **Send SMS / Notice** page: write to one tenant, several tenants (select all or only active) or any typed numbers, with quick Bangla templates, `{name}` personalisation and a live SMS-part counter
- A one-by-one send queue (Send / Next) plus **Copy all numbers** and **Copy message**
- Every opened SMS is logged in `sms_logs` and listed under *SMS history*
- Templates and the contact number are editable in **Settings**
- The receipt page has a **Download / Save as PDF** button, because the SMS invites tenants to download their invoice there

**Access**
- Admin sign-in with Firebase email and password
- Guest mode signs in anonymously and shows demo data; saving and editing are disabled
- Settings let you change the property name printed on every invoice

**Interface**
- Dark graphite "rent ledger" theme with amounts set in a monospace face
- Responsive layout: the sidebar becomes a slide-out menu on tablets and phones
- Toast notifications replace browser alerts, and there are keyboard-friendly focus states

---

## Screenshots

### Sign in
![Sign in](screenshots/login.png)

### Tenant list
Search, view a tenant's history, edit details, or switch their status.

![Tenant list](screenshots/tenant-list.png)

### Payment history
Rent and advance records for one tenant. Rows with a due amount show a **Pay Due** button.

![Payment history](screenshots/payment-history.png)

### Collect rent
![Collect rent](screenshots/collect-rent.png)

### Add tenant
![Add tenant](screenshots/add-tenant.png)

### Settings
![Settings](screenshots/settings.png)

### Receipts

<table>
<tr>
<td width="50%" valign="top">

**Thermal print (80mm)**
The printed copy also includes a QR code that links to the verification page.

<img src="screenshots/thermal-receipt.png" alt="Thermal receipt" width="320">

</td>
<td width="50%" valign="top">

**Public verification page**
What a tenant sees after scanning the QR code.

<img src="screenshots/invoice-receipt.png" alt="Invoice verification page" width="320">

</td>
</tr>
</table>

### Mobile

<p>
<img src="screenshots/mobile-dashboard.png" alt="Mobile dashboard" width="280">
&nbsp;&nbsp;
<img src="screenshots/mobile-menu.png" alt="Mobile menu" width="280">
</p>

---

## How it works

```
Admin records a payment ──► Firestore (rent_records / advance_records)
        │
        ▼
Print receipt ──► thermal printer
        │           └─ QR code → /receipt.html?inv=INV-2026-8841
        ▼
Tenant scans QR ──► receipt.js signs in anonymously
                    └─ looks up the invoice ID → shows the verified receipt
```

1. **Collect rent:** pick a tenant, a month, the paid amount and any due. You can include or leave out the gas bill. The app saves the record and shows the new invoice number.
2. **Print:** open the tenant's payment history and click **Print**. This fills the hidden thermal layout in `index.html` and opens the print dialog. The final total is the paid amount plus the gas bill.
3. **Verify:** the QR code points to `receipt.html?inv=<invoice>`. That page first reads `public_receipts/<invoice>`; for older invoices without a public copy it falls back to searching `rent_records`, then `advance_records`.
4. **Settle dues:** in the history view, **Pay Due** opens a small form. The payment is added to the paid amount and subtracted from the due. It can't exceed the amount still due.
5. **Text the tenant:** after any of the saves above, the *Send SMS to tenant* card appears. Nothing is sent automatically.

### SMS without a gateway

```
Payment saved ──► "Send SMS to tenant" card (editable Bangla text)
        │
        ├─ Open SMS app ──► sms:+8801XXXXXXXXX?body=…   (Android)
        │                   sms:+8801XXXXXXXXX&body=…   (iOS)
        ├─ WhatsApp ──────► https://wa.me/8801XXXXXXXXX?text=…
        └─ click logged ──► sms_logs (status "opened")
```

- The app never sends SMS itself, so there is no gateway, API key or cost in the code. The admin's phone sends the message.
- Browsers block `sms:` links that open after an `await`, so the card waits for your own tap on **Open SMS app**.
- Numbers are normalised to `+8801XXXXXXXXX`. `01XXXXXXXXX`, `8801XXXXXXXXX` and `+8801XXXXXXXXX` are accepted, and the local part must match `^01[3-9]\d{8}$`. Invalid numbers show an error and get no link.
- The body always goes through `encodeURIComponent`, so newlines, Bangla text and the `& ? # : / =` characters in the receipt link survive.
- A Bangla (Unicode) SMS holds 70 characters, or 67 per part when it's split. An English (GSM-7) SMS holds 160, or 153 per part. The counter warns when a message will be split.
- `sms:` links with many recipients don't work reliably across phones, so the notice page builds a queue and opens one message per person.
- On a desktop browser without an SMS app, use **WhatsApp** or **Copy message**.

**Templates and placeholders**

| Placeholder | Filled with |
|---|---|
| `{month}` | Rent month in English, e.g. `December 2026` (from `YYYY-MM`, no timezone shift) |
| `{paid}`, `{due}` | English digits with thousands separators, e.g. `12,000` |
| `{dueLine}` | ` বকেয়া: {due} টাকা।` when something is still due, otherwise nothing |
| `{invoice}` | e.g. `INV-2026-7KQ2MX9D` or `ADV-2026-…` (older invoices keep the 4-digit format) |
| `{link}` | Receipt URL, from the same helper as the QR code (`receiptUrl()` in `sms.js`) |
| `{contact}` | **Contact number** from Settings (default `+8801911336245`) |
| `{name}`, `{property}` | Tenant name, property name |

For the rent SMS, `{paid}` is the rent paid; the gas bill isn't included. For an advance-deposit due reminder, `{month}` reads `অগ্রিম/জামানত`.

**Unit-test checklist** (the same list is at the top of `sms.js`)

| Input | Expected |
|---|---|
| `normalizeBdPhone('01712345678')`, `('8801712345678')`, `('+8801712345678')` | all give `+8801712345678` |
| `normalizeBdPhone('017-1234 5678')` | valid (spaces and dashes ignored) |
| `normalizeBdPhone('01212345678')`, `('0171234567')` | invalid, no link |
| `buildSmsLink('01712345678', 'a&b', false)` | `sms:+8801712345678?body=a%26b` |
| `buildSmsLink('01712345678', 'a&b', true)` | `sms:+8801712345678&body=a%26b` |
| Body with newline, `?`, `#`, `:`, `/`, `=`, Bangla | `%0A`, `%3F`, `%23`, `%3A`, `%2F`, `%3D`, `%E0%A6…`; decoding gives back the exact text |
| `formatMonth('2026-12')` | `December 2026` |
| `formatAmount(12000)` | `12,000` |
| `buildDueLine(0)` / `buildDueLine(1500)` | `''` / ` বকেয়া: 1,500 টাকা।` |
| 160 / 161 English chars | 1 / 2 SMS |
| 70 / 71 Bangla chars | 1 / 2 SMS |

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3 (custom properties, Grid, Flexbox), vanilla JavaScript (ES modules) |
| Database | Firebase Cloud Firestore |
| Auth | Firebase Authentication (email/password and anonymous) |
| QR codes | [goqr.me API](https://goqr.me/api/) (`api.qrserver.com`) |
| Fonts | Plus Jakarta Sans and JetBrains Mono (Google Fonts) |
| Hosting | Vercel, deploying automatically from GitHub |

There's no build step or package manager; the Firebase SDK v10.8.1 is loaded from the gstatic CDN.

---

## Project structure

```
tenant_record/
├── index.html        # Admin app: login, dashboard, forms, modals, thermal print layout
├── style.css         # Ledger theme, responsive rules, print styles
├── ui.js             # UI layer: toasts, nav state, mobile menu, modal close, number formatting
├── app.js            # Firebase logic: auth, tenants, rent/advance records, dues, printing, SMS wiring
├── sms.js            # SMS module: phone normalisation, sms:/WhatsApp links, templates, segment counter,
│                     #   "Send SMS to tenant" card, Send SMS / Notice page, SMS history
├── firestore.rules        # Step 1 rules (current access + sms_logs + public_receipts)
├── firestore.secure.rules # Step 2 rules (admin-only tenant data), optional
├── receipt.html      # Public invoice verification page (paper-slip design)
├── receipt.js        # Reads public_receipts/<inv> (falls back to the old lookup) and fills the receipt
├── meter-codes.png   # Prepaid meter code reference shown on the receipt page
└── screenshots/      # Images used in this README
```

---

## Data model

Firestore collections used by the app:

**`tenants`**
| Field | Type | Notes |
|---|---|---|
| `name` | string | |
| `phone` | string | |
| `email` | string | optional |
| `nid` | string | national ID |
| `rent` | number | monthly rent in ৳ |
| `meter` | string | prepaid meter number |
| `status` | string | `active` or `inactive` |
| `registrationDate` | string | locale date |

**`rent_records`**
| Field | Type | Notes |
|---|---|---|
| `tenantId` | string | ID of the tenant document |
| `invoiceId` | string | `INV-YYYY-XXXX` |
| `rentMonth` | string | `YYYY-MM` |
| `paidAmount` | number | |
| `gasBill` | number | `1080` or `0` |
| `dueAmount` | number | |
| `paymentDate` | string | locale date |
| `timestamp` | timestamp | used to sort history |

**`advance_records`**: `tenantId`, `invoiceId` (`ADV-YYYY-XXXX`), `advanceAmount`, `dueAmount`, `paymentDate`, `timestamp`

**`settings/config`**
| Field | Type | Notes |
|---|---|---|
| `propertyName` | string | name printed on invoices |
| `contactNumber` | string | `{contact}` in SMS, default `+8801911336245` |
| `smsTemplates` | map | `rent`, `advance`, `payDue`, `reminder` (Bangla text with placeholders); defaults are in `sms.js` |

**`sms_logs`**: one entry each time the admin opens the SMS app or WhatsApp
| Field | Type | Notes |
|---|---|---|
| `tenantId` | string or null | null for a custom number |
| `tenantName` | string | empty for a custom number |
| `phone` | string | `+8801XXXXXXXXX` |
| `message` | string | the text that was opened |
| `type` | string | `payment`, `advance`, `due`, `reminder`, `announcement` (tenant on the notice page) or `custom` (typed number) |
| `channel` | string | `sms` or `whatsapp` |
| `status` | string | always `opened`, because delivery can't be confirmed |
| `timestamp` | timestamp | server time |
| `sentBy` | string | admin UID |

**`public_receipts/{invoiceId}`**: public-safe copy of one invoice for `receipt.html`
| Field | Type | Notes |
|---|---|---|
| `invoiceId`, `type` | string | `rent` or `advance` |
| `tenantName` | string | the only tenant detail stored here |
| `rentMonth`, `paidAmount`, `gasBill` | | rent invoices |
| `advanceAmount` | number | advance invoices |
| `dueAmount`, `paymentDate`, `updatedAt` | | |

Written when a payment is saved or a due is paid. **Settings → Publish copies for existing invoices** creates copies for older invoices. No phone, NID or tenant ID is stored here.

---

## Getting started

### 1. Clone

```bash
git clone https://github.com/fuad-dv/tenant_record.git
cd tenant_record
```

### 2. Connect Firebase

1. Create a project in the [Firebase console](https://console.firebase.google.com/).
2. Turn on **Authentication**, with both the **Email/Password** and **Anonymous** providers.
3. Create a **Cloud Firestore** database.
4. Add an admin user under Authentication → Users.
5. Replace the `firebaseConfig` object in **both** `app.js` and `receipt.js` with your project's web config.

### 3. Run locally

The scripts are ES modules, so serve the folder over HTTP instead of opening the file directly:

```bash
# any static server works
npx serve .
# or
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

### 4. Security rules

The web config in the client code is public by design; the Firestore rules are what protect the data. Paste `firestore.rules` into Firebase console → Firestore → Rules. Then read [Security](#security) and move to `firestore.secure.rules` when you can.

---

## Deployment

The project is static, so any static host works. Production runs on **Vercel**:

1. Import the GitHub repo into Vercel. No framework preset or build command is needed.
2. Every push to the main branch redeploys automatically.
3. If your domain differs from `tenant-record-three.vercel.app`, change `RECEIPT_PAGE_URL` at the top of `sms.js`. The QR code and the SMS `{link}` both use it:

```js
export const RECEIPT_PAGE_URL = 'https://tenant-record-three.vercel.app/receipt.html';
```

---

## Configuration notes

| What | Where |
|---|---|
| Property name on invoices | **Settings** page in the app (`settings/config` in Firestore) |
| Gas bill amount (৳1,080) | `app.js` (rent form submit and history fallback), `receipt.js`, and the label in `index.html` |
| QR code and SMS receipt URL | `RECEIPT_PAGE_URL` in `sms.js` (used by `printInvoice()` and `{link}`) |
| SMS contact number | **Settings** page (`settings/config.contactNumber`), default in `sms.js` |
| SMS templates | **Settings** page (`settings/config.smsTemplates`); defaults and notice templates in `sms.js` |
| Thermal receipt width | `.pos-receipt` in `style.css` (300px, sized for 80mm paper) |
| Prepaid meter codes image | replace `meter-codes.png` |

### SMS notes
- No secrets: the SMS feature has no keys or gateway, so nothing extra goes into the public repo.
- If a tenant's phone number is invalid, the card says so; fix it under **Tenant list → Edit**.
- Most phones show a Bangla SMS correctly. Very old feature phones may show boxes.

### Printing tips
- In the print dialog, choose your thermal printer and set margins to **None**.
- Turn off the browser's headers and footers so they don't print on the slip.

---

## Security

**What's exposed today.** The old rules allowed `read: if request.auth != null` on everything, and the receipt page signs in anonymously. Anyone can call anonymous sign-in with the public web config (it's in this public repo), so anyone can read **every tenant's phone number and NID** and all payment records, no app needed. With the SMS feature, phone numbers matter even more.

A second issue is that `isAdmin()` only checked that the user signed in with a password. If email/password sign-up is open in Firebase Auth (the default when the provider is on), anyone can create an account and get write access.

**The fix, in two steps** (the SMS feature works after step 1):

1. **Now:** deploy the code and paste `firestore.rules`. Existing behaviour stays the same. `sms_logs` is admin-only and append-only, `public_receipts` can be opened one invoice at a time but not listed, and unknown collections are closed.
2. **Optional, recommended:**
   1. In the app, open **Settings → Publish copies for existing invoices** once.
   2. Open a few old receipt links and check that they still load.
   3. In `firestore.secure.rules`, replace `PASTE_ADMIN_UID_HERE` with the admin's UID (Firebase console → Authentication → Users) and paste the file.

   After step 2, `tenants`, `rent_records`, `advance_records` and `sms_logs` are admin-only. The receipt page reads only `public_receipts/<invoice>`, which holds the tenant name and amounts. Guest mode keeps working because it uses demo data and only reads `settings/config`.
3. **Also check:** in Firebase console → Authentication → Settings, turn off user sign-up if your project shows that option, so nobody else can create an email/password account.

**Invoice IDs.** New invoices get 8 random characters (`INV-2026-7KQ2MX9D`), from `crypto.getRandomValues`. The old 4-digit IDs (`INV-2026-1234`) had only 9,000 options a year, so two invoices could get the same ID (about a 42% chance by 100 invoices) and one public receipt copy would overwrite the other; they were also easy to guess. Old invoices keep their IDs, and their links still work.

## License

**Proprietary. All rights reserved.**

This project is in active development. The source code is not licensed for public distribution, modification or commercial use. Contact the repository owner for permission.
