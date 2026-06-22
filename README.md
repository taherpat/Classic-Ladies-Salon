# 🌸 Classic Ladies Salon — Booking System

> Full-stack appointment booking system for **Classic Ladies Salon**, Wanawadi, Pune.
> Customers book online, owner manages from a secure dashboard, both get notified via WhatsApp.

🌐 **Live site:** [classicladiessalon.com](https://classicladiessalon.com)

> **v1.0 — Actively maintained.** Currently in live production use. Bugs and edge cases identified during local development and post-deployment are tracked and resolved on an ongoing basis.

---

## 🗂 Project Structure

```
Classic-Ladies-Salon/
├── frontend/                  # Customer-facing website & booking page
│   ├── index.html             # Main landing page
│   ├── booking.html           # 4-step booking flow (no OTP — see Known Limitations)
│   ├── admin.html             # Owner dashboard (separate, no public link)
│   ├── status.html            # Customer booking status lookup (ref + phone)
│   └── system.html            # Hidden maintainer dashboard (no public link)
│
├── backend/                   # Node.js / Express REST API
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js          # PostgreSQL connection pool
│   │   │   └── env.js         # Environment variable validation
│   │   ├── middleware/
│   │   │   ├── auth.js        # JWT httpOnly cookie auth
│   │   │   ├── rateLimit.js   # Per-route rate limiters
│   │   │   └── validate.js    # Zod validation middleware
│   │   ├── routes/
│   │   │   ├── index.js       # Root router
│   │   │   ├── public.js      # Customer routes (no auth)
│   │   │   ├── admin.js       # Owner routes (JWT required)
│   │   │   └── system.js      # Maintainer routes (JWT required, hidden)
│   │   ├── controllers/
│   │   │   ├── publicController.js
│   │   │   ├── adminController.js
│   │   │   └── systemController.js
│   │   ├── services/
│   │   │   ├── slotService.js     # Availability engine, IST time logic
│   │   │   └── twilioService.js   # WhatsApp send helpers (built, not the live path — see Tech Stack)
│   │   └── app.js             # Express app + middleware
│   ├── database/
│   │   ├── schema.sql              # Phase 1/2 tables + indexes + trigger
│   │   ├── migration_phase3.sql    # Adds owner + audit_logs tables — REQUIRED, run after schema.sql
│   │   └── seed.sql                # Services seed data
│   ├── scripts/
│   │   ├── hashPassword.js     # Utility: generate bcrypt hash for .env
│   │   └── seedOwnerToDb.js    # One-time: move owner credentials from .env into the DB
│   ├── server.js              # Entry point
│   ├── package.json
│   ├── railway.toml           # Railway deployment config
│   ├── .env.example           # Environment variable template
│   ├── .env.production        # Real database credentials — gitignored
│   └── .env.test               # Test database credentials — gitignored
│
└── README.md
```

---

## ⚙️ Tech Stack

| Layer       | Technology                          |
|-------------|-------------------------------------|
| Frontend    | HTML, CSS, Vanilla JS               |
| Backend     | Node.js, Express                    |
| Database    | PostgreSQL (Railway)                |
| Auth        | JWT in httpOnly cookies (bcryptjs)  |
| Customer notifications | Plain `wa.me` WhatsApp deep links — owner taps to send from her own number, no API needed |
| Hosting     | Frontend → AWS S3 + CloudFront      |
|             | Backend → Railway                   |

**Built but not the live path:** Twilio's WhatsApp API and OTP verification are
fully implemented in the backend (see `twilioService.js`, `/api/public/otp/*`),
but neither is part of the actual customer flow today. The owner prefers
calling customers directly to confirm bookings — her established way of doing
business — so OTP was removed from `booking.html` entirely, and Twilio's
automated customer-facing messages were replaced by manual tap-to-send `wa.me`
buttons. Full reasoning in "Known Limitations & Decisions" below.

---

## 🗄️ Database Schema

| Table          | Purpose                                      |
|----------------|----------------------------------------------|
| `services`     | Salon services — owner can add/edit/hide from dashboard (duration/pricing internal only, never shown to customers) |
| `bookings`     | All customer appointments                    |
| `blocked_slots`| Owner-blocked times (walk-ins, breaks)       |
| `holidays`     | Full-day closures (Thursdays + special days) |
| `otps`         | WhatsApp OTP records — table exists, but OTP isn't used in the live booking flow (owner confirms by phone call instead) |

---

## 🚀 Local Development Setup

### Prerequisites
- Node.js >= 18
- PostgreSQL (or Railway account)
- WSL2 / Ubuntu (recommended)

### 1. Clone the repo
```bash
git clone git@github.com:BARBATDOS/Classic-Ladies-Salon.git
cd Classic-Ladies-Salon
```

### 2. Set up the backend
```bash
cd backend
npm install
cp .env.example .env
```

### 3. Configure environment variables
```bash
# Generate JWT secret
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"

# Generate owner password hash
node scripts/hashPassword.js
```

Edit `.env` and fill in:
```
DATABASE_URL=postgresql://...
JWT_SECRET=<generated above>
JWT_EXPIRES_IN=8h
OWNER_USERNAME=classic_owner
OWNER_PASSWORD_HASH=<generated above>
MAINTAINER_USERNAME=cls_maintainer
MAINTAINER_PASSWORD_HASH=<generate the same way, for a different password>
ALLOWED_ORIGINS=http://localhost:3000
TWILIO_ACCOUNT_SID=          # optional — leave blank if not using WhatsApp alerts
TWILIO_AUTH_TOKEN=           # optional
TWILIO_WHATSAPP_FROM=        # optional
SALON_OWNER_PHONE=           # optional
```

### 4. Run the database schema
```bash
export DATABASE_URL=$(grep '^DATABASE_URL=' .env | cut -d'=' -f2-)
npm run db:setup
psql $DATABASE_URL -f database/migration_phase3.sql
node scripts/seedOwnerToDb.js
```
⚠️ All four lines are required for a fresh database, not just `db:setup` — the
`owner` and `audit_logs` tables live in `migration_phase3.sql`, a separate file
that was never folded into `schema.sql`. Skipping it produces a confusing
`relation "owner" does not exist` error the moment you try to log in, since the
schema technically finishes "successfully" without it.

### 5. (Optional) Set up a separate test database
If you want to safely test new features without risking real customer data,
repeat steps 1-4 against a second, completely separate Postgres database, then
keep two env files:
```bash
cp .env .env.production   # points at your real database
cp .env .env.test         # edit just the DATABASE_URL line to point at the test one
```
Add these two lines to `package.json`'s `"scripts"` section:
```json
"use:prod": "cp .env.production .env",
"use:test": "cp .env.test .env",
```
Then switch between them anytime with `npm run use:test` or `npm run use:prod`
before starting the server. Both `.env.production` and `.env.test` are already
covered by the `.env*` wildcard in `.gitignore`, so neither ever gets committed.

### 6. Start the server
```bash
npm run dev
# API running at http://localhost:3001
# Quick test: http://localhost:3001/api/public/services
# (Note: there is no real /health route despite an old log line suggesting one —
#  worth adding a proper one later for production monitoring, but not built yet)
```

---

## 🌐 API Endpoints

### Public (no auth)
| Method | Endpoint                          | Description                    |
|--------|-----------------------------------|--------------------------------|
| GET    | `/api/public/services`            | List all active services       |
| GET    | `/api/public/slots?date=&service_id=` | Available time slots       |
| POST   | `/api/public/otp/send`            | Send WhatsApp OTP *(exists, unused — see Tech Stack)* |
| POST   | `/api/public/otp/verify`          | Verify OTP *(exists, unused — see Tech Stack)* |
| POST   | `/api/public/bookings`            | Create booking                 |
| GET    | `/api/public/bookings/status/:ref`| Check booking status           |
| POST   | `/api/public/bookings/cancel/:token` | Self-cancellation           |

### System / Maintainer (JWT required — hidden URL, separate from owner session)
| Method | Endpoint                              | Description                    |
|--------|---------------------------------------|--------------------------------|
| POST   | `/api/system/auth/login`              | Maintainer login                |
| POST   | `/api/system/auth/logout`             | Maintainer logout              |
| GET    | `/api/system/owner/status`            | Owner account status + lockout |
| POST   | `/api/system/owner/reset-password`    | Reset owner password           |
| POST   | `/api/system/owner/unlock`            | Unlock owner account           |
| GET    | `/api/system/audit-logs`              | View all audit logs            |

`system.html` is the browser UI for these six endpoints — see "Owner & Maintainer
Tools" below for exactly what it can (and deliberately can't) do.

### Admin (JWT required)
| Method | Endpoint                          | Description                    |
|--------|-----------------------------------|--------------------------------|
| POST   | `/api/admin/auth/login`           | Owner login                    |
| POST   | `/api/admin/auth/logout`          | Owner logout                   |
| POST   | `/api/admin/auth/change-password` | Change owner password          |
| GET    | `/api/admin/stats`                | Dashboard counts               |
| GET    | `/api/admin/bookings`             | All bookings (filterable)      |
| GET    | `/api/admin/bookings/today`       | Today's schedule               |
| PATCH  | `/api/admin/bookings/:id/approve` | Approve + WhatsApp client      |
| PATCH  | `/api/admin/bookings/:id/reject`  | Reject + WhatsApp client       |
| PATCH  | `/api/admin/bookings/:id/complete`| Mark booking completed         |
| PATCH  | `/api/admin/bookings/:id/cancel`  | Owner cancels (e.g. customer called in) |
| PATCH  | `/api/admin/bookings/:id/reschedule` | Owner moves date/time (re-validates availability) |
| GET    | `/api/admin/services`             | List all services (incl. hidden) |
| POST   | `/api/admin/services`             | Add a new service               |
| PATCH  | `/api/admin/services/:id`         | Edit a service                  |
| PATCH  | `/api/admin/services/:id/toggle`  | Show/hide a service             |
| GET    | `/api/admin/blocked-slots`        | List blocked slots             |
| POST   | `/api/admin/blocked-slots`        | Block a slot (walk-in)         |
| DELETE | `/api/admin/blocked-slots/:id`    | Unblock a slot                  |
| GET    | `/api/admin/holidays`             | List upcoming holidays          |
| POST   | `/api/admin/holidays`             | Mark a day as closed           |
| DELETE | `/api/admin/holidays/:date`       | Reopen a day                    |

---

## 📋 Booking Flow

```
Customer visits index.html
         ↓
Clicks "Book Appointment" → booking.html
         ↓
Step 1: Choose Service
Step 2: Pick Date & Time (Thursdays disabled)
Step 3: Enter Name + Phone + Notes → Submit
Step 4: Booking Confirmed (CLS-XXX reference)
         ↓
Owner gets WhatsApp notification → Calls customer to confirm
         ↓
Owner Approves/Rejects from dashboard
         ↓
Customer gets WhatsApp confirmation (if their number is reachable — see Known Limitations)
```

OTP verification (`/api/public/otp/send` + `/api/public/otp/verify`) still exists in the
backend and can be re-enabled in the frontend once WhatsApp Business API is approved —
it's currently skipped in `booking.html` since Twilio Sandbox can't deliver OTPs to
real customer numbers yet (see Known Limitations below).

---

## 🏗️ Build Phases

| Phase | Description                                | Status        |
|-------|--------------------------------------------|---------------|
| 1     | Express skeleton, DB schema, JWT auth      | ✅ Complete   |
| 2     | Slot engine, booking logic, admin APIs     | ✅ Complete   |
| 3     | Password change, maintainer account, security hardening | ✅ Complete |
| 4     | Twilio WhatsApp + OTP integration          | ✅ Built, not the live path — see Known Limitations |
| 5     | Admin dashboard HTML page                  | ✅ Complete   |
| 6     | Deploy: S3 + CloudFront + Railway          | ✅ Complete — live at https://classicladiessalon.com |

---

## 🌐 Live URLs

| Page                  | URL                                                    |
|-----------------------|--------------------------------------------------------|
| Homepage              | https://classicladiessalon.com                         |
| Book Appointment      | https://classicladiessalon.com/booking.html            |
| Check Booking Status  | https://classicladiessalon.com/status.html             |
| Owner Dashboard       | https://classicladiessalon.com/admin.html              |
| Maintainer Dashboard  | https://classicladiessalon.com/system.html             |

**Infrastructure:**
- Frontend: AWS S3 + CloudFront (`d1ei274p5vi7va.cloudfront.net`)
- Backend: Railway (`classic-ladies-salon-production.up.railway.app`)
- Database: Railway PostgreSQL (internal network, no egress fees)
- Domain: Porkbun → CloudFront via ALIAS record
- SSL: AWS ACM certificate (covers apex + www)

**Deployment notes:**
- Frontend updates: `aws s3 sync . s3://classicladiessalon.com --exclude "*" --include "*.html" --content-type "text/html"` then invalidate CloudFront cache
- Backend updates: push to GitHub — Railway auto-deploys on every push to `main`
- Cookies use `sameSite: 'none'` in production (required for cross-domain between CloudFront and Railway) and `sameSite: 'strict'` locally

---

**Services management** — owner can add, edit, hide, or permanently delete
services from `admin.html`'s Services tab. Hiding removes a service from
`index.html`/`booking.html` immediately but keeps it on past bookings.
Deletion is only allowed when a service has zero bookings ever associated
with it (checked server-side); anything with booking history can only be
hidden, never deleted, so historical records are never orphaned.

**Owner-initiated cancel/reschedule** — for when a customer calls or messages
the salon directly instead of using the website. From any pending or approved
booking, the owner can reschedule (pick a new date/time, fully re-validated
against Thursday/holiday closures, past times, conflicts, and blocked slots —
excluding the booking's own row) or cancel (with an optional reason). Both
actions get a "📲 Notify on WhatsApp" tap-to-send button, same pattern as
approve/reject.

**`system.html`** — a separate, hidden maintainer dashboard (dark slate/gold
theme, deliberately distinct from `admin.html`'s teal so the two are never
confused). Shows owner account status (locked/active, failed attempts, last
login), lets the maintainer reset the owner's password or unlock the account,
and includes a filterable, paginated audit log viewer. Not linked from any
public page — reached only via its direct URL once served locally.

This is intentionally the *full* scope of what `system.html` can do — it
cannot touch the database directly, change Twilio/environment settings, or
do anything to bookings/services. Terminal/server access remains a strictly
higher trust tier than the web page, on purpose: it's the only way to reset
the *maintainer's own* password (via the bcrypt one-liner in Phase 3, not a
web form), since allowing that through a web page would mean anyone who got
into the page could lock the maintainer out of their own recovery path.
`system.html` is a convenience layer for routine owner support; the harder,
terminal-only path stays reserved for the one scenario where everything else
is lost.

---

## ⚠️ Known Limitations & Decisions (Phase 4 & 5)

**The OTP step is removed from the booking frontend, and full WhatsApp automation
to customers is on hold — both for the same underlying reason: phone number
constraints.**

Twilio's WhatsApp Sandbox only delivers messages to numbers that have explicitly
joined the sandbox (`join <code>`). Real customers visiting the live site will
never have done this. The intended fix — WhatsApp Business API approval via
Meta — requires a phone number **dedicated exclusively** to the API; it cannot
be the same number actively used on the regular WhatsApp/WhatsApp Business app.
The owner (Priyanka) has used one number for 20+ years personally and 17+ years
for business, and is not willing to give up the consumer app on it or introduce
a second number. This is a firm constraint, not a temporary one, so full
WhatsApp automation to customers is **not** the near-term plan.

SMS OTP isn't a faster alternative either — sending transactional SMS to Indian
numbers requires TRAI DLT registration, a separate approval process regardless
of provider, and typically uses a Sender ID rather than a real phone number.

**Current behavior (v1 launch):**
- `booking.html` has no OTP step — customers submit name, phone, and notes,
  and the booking is created directly as `pending`
- The backend OTP endpoints (`/api/public/otp/send`, `/api/public/otp/verify`)
  still exist and work — they're just not called from the frontend
- `verified_token` is optional in `POST /api/public/bookings` — when absent,
  `otp_verified = false` and the owner's WhatsApp notification (sent via the
  Twilio sandbox number, to the owner only) shows "⚠️ Not OTP-verified —
  please call to confirm", matching the original spec where the owner calls
  the customer to confirm
- **Owner → customer messages (confirm/reject) are sent manually, not via
  Twilio.** The admin dashboard shows a "📲 Confirm on WhatsApp" /
  "📲 Notify on WhatsApp" button on approved/rejected bookings. Tapping it
  opens a `wa.me` deep link — a normal WhatsApp chat with the customer's
  number and the full message already typed out — from the **owner's own
  number**. She just reviews and hits send. No Twilio, no Business API, no
  second number, works today, costs nothing.
- The backend's automated `notifyCustomerApproved`/`notifyCustomerRejected`
  Twilio calls still run in parallel and will succeed for any sandbox-joined
  number (harmless if redundant), but the `wa.me` button is the dependable
  path regardless of sandbox status
- The floating WhatsApp button on `index.html` and the dashboard's tap-to-send
  buttons both use plain `wa.me` links — these are unrelated to Twilio
  entirely and always work for any number, no approval needed

**If full automation becomes worth pursuing later:** a WhatsApp Business API
sender number doesn't have to be anything the owner personally uses — it can
be a fully invisible backend-only number (even a cheap throwaway SIM used once
for OTP verification) that customers only ever see as a branded display name.
Revisit only if manual tap-to-send becomes too much friction at higher volume.

---

## 🐛 Notable Bugs Fixed

- **Slot picker showed times already in the past as bookable.** The backend
  now computes "today" and "current time" in IST explicitly (never relies on
  server/UTC time) and excludes any slot at or before the current time from
  the available list — enforced both in the slots API and as a second
  server-side guard inside booking creation itself, so it can't be bypassed.
- **Frontend used a denylist instead of an allowlist for slot rendering,**
  which meant late-evening slots beyond a service's last valid start time
  (omitted by the backend entirely, given duration + buffer) defaulted to
  "enabled" since they were never explicitly marked unavailable. Fixed by
  switching to an allowlist: a slot is only enabled if the backend explicitly
  returns it as available.
- **No explanation shown when a date has zero bookable slots.** Closed days
  (Thursday/holiday) now show the backend's actual reason text instead of a
  wall of crossed-out buttons; fully-booked-or-past-closing days show a
  "No more slots available — choose another day" banner.
- **"Today's Schedule" tab was missing `appointment_date` in its API
  response,** so the WhatsApp tap-to-send message showed a blank date when
  triggered from that tab specifically (worked fine from "All Bookings",
  which did include it). Now both views return identical fields.
- **Login rate limiter counted successful logins toward the same 5-attempts/
  15-minutes ceiling as failed ones,** so repeated *correct* logins during
  normal use could lock the owner or maintainer out. Fixed with
  `skipSuccessfulRequests: true` — only wrong passwords count now.

---

## 🕐 Salon Hours
**Mon – Wed & Fri – Sun:** 11:00 AM – 8:30 PM
**Thursday:** Closed

## 📍 Location
Anusaya Enclave, Shop No. 22, Jagtap Chowk, Wanawadi, Pune – 411 040

---

## 👩 Owner
Built for **Priyanka** — Classic Ladies Salon, Pune.
Developer: **Yoseph** ([@BARBATDOS](https://github.com/BARBATDOS))
