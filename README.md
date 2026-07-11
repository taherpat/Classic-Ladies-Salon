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
│   ├── cls-owner-view.html    # Owner dashboard (renamed from admin.html — obscured URL, no public link)
│   ├── status.html            # Customer booking status lookup (ref + phone)
│   └── cls-maint-j23f.html    # Hidden maintainer dashboard (renamed from system.html — obscured URL, no public link)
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
│   │   │   └── twilioService.js   # WhatsApp send helpers (Sandbox-limited — see Known Limitations)
│   │   ├── utils/
│   │   │   ├── asyncHandler.js    # Eliminates repeated try/catch boilerplate in controllers
│   │   │   └── auditLog.js
│   │   └── app.js             # Express app + middleware
│   ├── database/
│   │   ├── schema.sql              # Phase 1/2 tables + indexes + trigger
│   │   ├── migration_phase3.sql    # Adds owner + audit_logs tables — REQUIRED, run after schema.sql
│   │   └── seed.sql                # Services seed data
│   ├── scripts/
│   │   ├── hashPassword.js     # Utility: generate bcrypt hash for .env
│   │   └── seedOwnerToDb.js    # One-time: move owner credentials from .env into the DB
│   ├── tests/
│   │   ├── slotService.utils.test.js  # Pure time/date utility functions — no DB needed
│   │   └── slotService.test.js        # Availability engine — DB mocked, no real Postgres needed
│   ├── server.js              # Entry point
│   ├── package.json
│   ├── Dockerfile             # Containerized build — works on Render, or any Docker-compatible host
│   ├── .dockerignore
│   ├── .env.example           # Environment variable template
│   ├── .env.production        # Real database credentials — gitignored
│   └── .env.test               # Test database credentials — gitignored
│
├── docs/
│   ├── architecture-diagram.svg
│   ├── notification-flow-diagram.svg
│   └── booking-lifecycle-diagram.svg
│
└── README.md
```

---

## ⚙️ Tech Stack

![Architecture diagram](docs/architecture-diagram.svg)


| Layer       | Technology                          |
|-------------|-------------------------------------|
| Frontend    | HTML, CSS, Vanilla JS               |
| Backend     | Node.js, Express (containerized via Docker) |
| Database    | PostgreSQL (Neon — serverless, free tier) |
| Auth        | JWT in httpOnly cookies (bcryptjs)  |
| Customer notifications | Plain `wa.me` WhatsApp deep links — owner taps to send from her own number — **plus** automated Twilio WhatsApp Sandbox messages, which only reach numbers that have joined the sandbox (see Known Limitations) |
| Hosting     | Frontend → AWS S3 + CloudFront      |
|             | Backend → Render (free tier)        |
| Monitoring  | UptimeRobot (frontend + backend health checks, 5 min interval) |

**Migration note:** this project ran on Railway (backend + database) through early
July 2026. Railway's free trial credit expired, so both were migrated: backend to
Render, database to Neon. No application code changed as part of this — both
platforms are read from `DATABASE_URL`/environment variables the same way Railway
was, which is the direct payoff of following twelve-factor config practices from
the start.

**Notification model — deliberate, not temporary:** after testing both approaches in
production, `wa.me` tap-to-send links (owner reviews, taps, sends from her own
WhatsApp) are the **permanent** path for all customer-facing messages — booking
confirmed, rejected, or cancelled. A production WhatsApp Business API sender (Meta
Business verification + approved templates) was seriously evaluated and
deliberately **not pursued**: the owner already calls every customer personally
to confirm regardless, so full automation would have added real cost and
maintenance for a workflow that's already solved. Twilio's Sandbox is still used,
but only for one thing — alerting the owner's own number the moment a new booking
comes in, which the Sandbox handles fine since it's always the same one
pre-joined number. Full reasoning in "Known Limitations & Decisions" below.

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
# Health check: http://localhost:3001/health — used by Render and UptimeRobot in production
```

---

## 🧪 Testing

```bash
npm test
```

23 unit tests (Jest), covering `slotService.js` — the availability/conflict
engine, which is where every real bug found during the July 2026 migration
actually lived (a server-crashing scope bug, a backwards sort order, a
double-booking slot-exclusion gap, a phone-validation regex hole — every one
of these was pure logic, not a database issue). Runs in under a second, with
**no real database connection needed** — `tests/slotService.test.js` fakes
("mocks") the database layer entirely, so it can check things like "does a
Thursday correctly refuse bookings without even looking at the database?" in
complete isolation. `tests/slotService.utils.test.js` covers the smaller
pure-math pieces underneath that (time conversions, the tricky 12 AM/12 PM
parsing edge case, day-of-week checks).

**What this doesn't cover, on purpose, for now:** controllers, the reschedule
endpoint's operating-hours guard, and anything needing a real database
(booking creation end-to-end, auth flows) — those would be *integration*
tests, which need a real test database connection first. The original test
DB (on Railway) died along with everything else there; setting up a fresh
one (another free Neon project, same pattern as production) is the natural
next step if broader coverage becomes worth the setup effort.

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

`cls-maint-j23f.html` is the browser UI for these six endpoints — see "Owner & Maintainer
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
| GET    | `/api/admin/bookings/:id/reschedule-slots?date=` | Real available slots for rescheduling — reuses the customer-booking availability engine, excludes this booking's own slot, skips the 2-hour lead time |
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

![Booking lifecycle diagram](docs/booking-lifecycle-diagram.svg)


```
Customer visits index.html
         ↓
Clicks "Book Appointment" → booking.html
         ↓
Step 1: Choose Service
Step 2: Pick Date & Time (Thursdays disabled, min. 2-hour lead time)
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
| 6     | Deploy: S3 + CloudFront + Railway          | ✅ Complete — later migrated (see Phase 7) |
| 7     | Migrate off Railway (trial expired): backend → Render, database → Neon; security audit (stored XSS fix, leaked credential file scrubbed from git history); UptimeRobot monitoring added | ✅ Complete — live at https://classicladiessalon.com |
| 8     | Real-world bug hunt (double-booking, reschedule bypassing the slot system, message drift across duplicate templates); unit test suite (23 tests, `slotService.js`); DRY cleanup (`asyncHandler`, dead reminder code removed); Google Maps links unified | ✅ Complete |

---

## 🌐 Live URLs

| Page                  | URL                                                    |
|-----------------------|--------------------------------------------------------|
| Homepage              | https://classicladiessalon.com                         |
| Book Appointment      | https://classicladiessalon.com/booking.html            |
| Check Booking Status  | https://classicladiessalon.com/status.html             |
| Owner Dashboard       | https://classicladiessalon.com/cls-owner-view.html      |
| Maintainer Dashboard  | https://classicladiessalon.com/cls-maint-j23f.html      |

**Infrastructure:**
- Frontend: AWS S3 + CloudFront (`d1ei274p5vi7va.cloudfront.net`)
- Backend: Render (`classic-ladies-salon.onrender.com`) — free tier, spins down after 15 min idle
- Database: Neon serverless PostgreSQL (`ap-southeast-1`, Singapore) — free tier, scales to zero when inactive
- Domain: Porkbun → CloudFront via ALIAS record
- SSL: AWS ACM certificate (covers apex + www)
- Monitoring: UptimeRobot, two monitors (frontend + backend `/health`), 5 min interval

**Deployment notes:**
- Frontend updates: `aws s3 sync . s3://classicladiessalon.com --exclude "*" --include "*.html" --content-type "text/html"` then invalidate CloudFront cache — run from inside `frontend/`
- Backend updates: push to GitHub — Render auto-deploys on every push to `main`
- Cookies use `sameSite: 'none'` in production (required for cross-domain between CloudFront and Render) and `sameSite: 'strict'` locally

---

## 🔧 Owner & Maintainer Tools

**Services management** — owner can add, edit, hide, or permanently delete
services from `cls-owner-view.html`'s Services tab. Hiding removes a service from
`index.html`/`booking.html` immediately but keeps it on past bookings.
Deletion is only allowed when a service has zero bookings ever associated
with it (checked server-side); anything with booking history can only be
hidden, never deleted, so historical records are never orphaned.

**Owner-initiated cancel/reschedule** — for when a customer calls or messages
the salon directly instead of using the website. From any pending or approved
booking, the owner can reschedule or cancel (with an optional reason).
Reschedule uses a real dropdown of valid slots — not a free-form time field —
reusing the exact same availability engine (`slotService.js`) as customer
booking: same 30-minute grid, same operating hours, same conflict checking,
with the booking's own current slot excluded so it doesn't block itself. The
2-hour minimum lead time is deliberately **not** applied here, since the
owner is doing this herself, usually already on the phone with the customer.
Approve/reject/cancel/reschedule all get a "📲 Notify on WhatsApp" (or
"📲 Notify Reschedule") tap-to-send button — reschedule's message is a
distinct template that explicitly says "rescheduled" and shows the new
date/time, never reusing the confirmation wording.

**Request Review** — after marking a booking "Completed," a "⭐ Request
Review" button becomes active (visible but greyed out before then, so it's
clear the option exists). Deliberately owner-gated rather than automatic —
her call each time whether to ask, not a blanket message to every customer
regardless of how the visit went. Same tap-to-send pattern, message includes
the Google Maps review link.

**`cls-maint-j23f.html`** — a separate, hidden maintainer dashboard (dark slate/gold
theme, deliberately distinct from `cls-owner-view.html`'s teal so the two are never
confused). Shows owner account status (locked/active, failed attempts, last
login), lets the maintainer reset the owner's password or unlock the account,
and includes a filterable, paginated audit log viewer. Not linked from any
public page — reached only via its direct URL once served locally.

This is intentionally the *full* scope of what `cls-maint-j23f.html` can do — it
cannot touch the database directly, change Twilio/environment settings, or
do anything to bookings/services. Terminal/server access remains a strictly
higher trust tier than the web page, on purpose: it's the only way to reset
the *maintainer's own* password (via the bcrypt one-liner in Phase 3, not a
web form), since allowing that through a web page would mean anyone who got
into the page could lock the maintainer out of their own recovery path.
`cls-maint-j23f.html` is a convenience layer for routine owner support; the harder,
terminal-only path stays reserved for the one scenario where everything else
is lost.

---

## ⚠️ Known Limitations & Decisions (Phase 4 & 5)

![Notification flow diagram](docs/notification-flow-diagram.svg)


**The OTP step is removed from the booking frontend, and full WhatsApp automation
to customers was evaluated and deliberately dropped — not a gap waiting to be
closed, a considered decision.**

Twilio's WhatsApp Sandbox only delivers messages to numbers that have explicitly
joined the sandbox (`join <code>`), so it was never viable for reaching real
customers directly. The alternative — a production WhatsApp Business API sender
via Meta — was seriously considered, including the practical path (a phone
number dedicated exclusively to the API, since it can't share a number with the
owner's personal/business WhatsApp app). It was ultimately **not pursued**, for
a better reason than the phone-number constraint: **the owner already calls every
customer personally to confirm bookings, and manually sends confirmations via
`wa.me` tap-to-send.** Full automation would have meant real ongoing cost and
Meta Business verification overhead, for a workflow gap that doesn't actually
exist — she was never blocked without it. Revisit only if that changes (e.g.
real volume from customers who never call in).

SMS OTP was ruled out for the same reasons plus its own: sending transactional
SMS to Indian numbers requires TRAI DLT registration, a separate approval
process regardless of provider, and typically uses a Sender ID rather than a
real phone number.

**Automated reminders were considered and also dropped** — not a technical
limitation this time, but a real-world one: the owner has never once needed to
call a customer to remind them of an appointment. Building automation (even the
lighter "auto-detect, manual send" version) for a problem that doesn't exist
yet would be solving for a spec, not a need. Easy to revisit later if no-shows
become an actual pattern.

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

⚠️ **Two copies of each customer-facing message exist, and only one is the
live path.** `backend/src/services/twilioService.js` has the automated
Twilio-API version; `frontend/cls-owner-view.html`'s `buildApprovedMessage()`
/ `buildRejectedMessage()` / `buildCancelledMessage()` are the actual ones the
"📲 Confirm/Notify on WhatsApp" buttons use. **Editing wording, links, or
formatting? Both need updating, and the frontend one is the one that actually
reaches customers today.** This bit us once already — the Google Maps link
was added to the backend copy first, deployed, and appeared to have "no
effect" until the frontend copy was found and fixed too.

**If full automation becomes worth pursuing later:** a WhatsApp Business API
sender number doesn't have to be anything the owner personally uses — it can
be a fully invisible backend-only number (even a cheap throwaway SIM used once
for OTP verification) that customers only ever see as a branded display name.
Revisit only if manual tap-to-send becomes too much friction at higher volume.

**Sandbox session upkeep:** Twilio's WhatsApp Sandbox requires the owner's
number to resend `join <code>` roughly every 2-3 days, or new-booking alerts
silently stop arriving. This can't be automated away — the join message has
to come from the owner's own WhatsApp client, not a script — but it can be
made effortless: a one-tap pre-filled link,
`https://wa.me/14155238886?text=join%20certainly-loud`, opens WhatsApp with
the join message already typed in. Put that link in a recurring calendar
event (every 2 days, with a notification) rather than trying to remember it.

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
- **Stored XSS via booking `customer_name`/`notes`/`rejection_reason`.** These
  fields came from the public, unauthenticated booking form and were rendered
  into `innerHTML` on the owner/maintainer dashboards with zero escaping —
  anyone submitting a booking could run arbitrary JS in the owner's/
  maintainer's authenticated session the moment they viewed it. Fixed with an
  `escapeHtml()` helper applied to every customer-controlled field before
  rendering, in both `cls-owner-view.html` and `cls-maint-j23f.html`.
- **Completed bookings didn't block their own time slot,** so once a booking
  was marked "Completed," the exact same date+time became bookable again by
  someone else. All slot-conflict queries (`slotService.js`,
  `publicController.js`, `adminController.js`) now treat `completed` the same
  as `pending`/`approved` for availability purposes — only `rejected`/
  `cancelled` free a slot.
- **Phone validation accepted any 10 digits,** including `1234567890` or
  `6000000000`. Tightened to require a valid Indian mobile prefix (`[6-9]`)
  and reject numbers where the last 9 digits are all identical.
- **Generic "Validation failed" shown to customers** regardless of which
  field actually failed or why. The backend already returned a specific
  per-field `details[].message` — the frontend just wasn't reading it.
  `booking.html` now surfaces the actual reason (e.g. "Enter a valid 10-digit
  Indian mobile number") instead of the generic top-level message.
- **"This Week" stat card had an empty `onclick=""`** — never wired up, did
  nothing when clicked. Added a `dateFrom` filter (backend) and a
  `goToThisWeek()` handler (frontend) matching the same Monday-onward IST
  date range already used by the stats counter.
- **A cookie jar file (`system-cookies.txt`) containing a real maintainer JWT
  was committed to the public repo,** re-added across multiple commits despite
  once being removed. The token itself had already expired by the time this
  was found, but the file and its full git history were scrubbed with
  `git filter-repo`, and `.gitignore` was fixed (`*cookies*.txt`) to stop it
  recurring.
- **A customer could book a slot as little as 1 minute before it started,**
  leaving the owner no realistic time to notice the alert, call to confirm,
  and reach the customer before the appointment time arrived — a real problem
  given every booking is confirmed by phone, not automatically. Added a
  `MIN_LEAD_MINUTES = 120` (2-hour) minimum, enforced both in the slot
  listing (`slotService.js`) and as a second guard inside booking creation
  itself (`publicController.js`), matching the same double-guard pattern
  already used for past-date checks.
  - **Self-inflicted bug caught before it reached customers:** the first
    version of this fix declared `MIN_LEAD_MINUTES` *inside* the
    `getAvailableSlots` function but tried to export it from module scope —
    a `ReferenceError` that crashed the entire server on boot. Render
    correctly refused to cut over to the broken deploy and kept the previous
    working version live, so the site was never actually down, but it's why
    `node --check` on any edited file is now a standard step before every
    push, not just for larger changes.
- **The "All Bookings" list sorted by furthest-future date first**
  (`ORDER BY appointment_date DESC`), which had nothing to do with when a
  booking was created — a booking made today for next week would appear
  above one made three weeks ago for tomorrow, which read as random/broken
  ordering. Fixed to show upcoming appointments soonest-first, and only
  after those, past appointments most-recent-first — not a plain `ASC`/`DESC`
  flip, since either alone breaks down differently as booking history grows.
- **Dashboards required a full page reload to see brand-new bookings**
  submitted from the public site — owner-initiated actions (approve/reject/
  complete) already auto-refreshed, but there was no way to check for
  *incoming* bookings without reloading. Added a manual "🔄 Refresh" button
  to both `cls-owner-view.html` and `cls-maint-j23f.html`, wired to re-fetch
  stats and whatever tab is currently active.
- **Reschedule completely bypassed the slot system.** The "New Time" field
  was a raw `<input type="time">` accepting *any* minute value, and the
  backend only checked for conflicts/closures — not operating hours or
  30-minute grid alignment. A booking could be rescheduled to 12:47 AM or
  any arbitrary time. Fixed properly rather than just patched: extended
  `getAvailableSlots()` with optional `excludeBookingId`/`skipLeadTime`
  parameters (fully backward-compatible with the existing customer-booking
  call), added a new `GET /api/admin/bookings/:id/reschedule-slots`
  endpoint that reuses this same engine, and replaced the frontend's free
  time input with a dropdown populated from real availability. Also added
  operating-hours and grid-alignment checks directly in the reschedule
  handler as a second guard, in case the endpoint is ever called directly.
- **Google Maps links were inconsistent across the site — fixed twice, fully resolved on the second pass.** First found: a generic "classic ladies salon pune" search link (risked resolving to the wrong business entirely) on the homepage's "Get Directions" button/map card, versus a different, correct direct-listing link used in WhatsApp messages. Both got pointed at the correct listing — but that still left **two different valid links** in use (one for messages, one for directions), an open question at the time. Resolved by unifying everything to a single link (`https://maps.app.goo.gl/9HGkKpBLxJb8mV5E9`) across `index.html`, `cls-owner-view.html`, and `twilioService.js` — one link, one source of truth, nothing left to drift apart again.
- **Message template drift, again — this time a hardcoded phone number.**
  The backend's rejection message (`twilioService.js`) still had the
  owner's personal number hardcoded, and its cancellation message included
  extra service/date/time detail the frontend version doesn't — the same
  "two copies, only one is live" problem from the Maps-link incident,
  just in a file that hadn't been touched yet. Aligned both files' wording
  and spacing, and removed the hardcoded number entirely (replaced with a
  link back to the site, matching the frontend).
- **Empty "Before & After" gallery placeholder removed.** It was always
  just four blank boxes and a "Coming Soon" label, never real content.
  Removed the section, its nav links (desktop, mobile, footer), and its
  now-dead CSS. Revisiting with real photos is a future goal, not active
  work — see "Future Goals" below.
- **`logout` had zero error handling in both `adminController.js` and
  `systemController.js`** — `async` functions that called `logAction()`
  with no try/catch at all, unlike every other handler. If that call ever
  threw, the request would just hang with no response. Found while doing
  the DRY pass below; fixed by wrapping both in `asyncHandler` like
  everything else, rather than leaving them as a quiet exception.
- **DRY cleanup: 35 repeated `try { ... } catch (err) { next(err); }` blocks
  across all three controllers reduced to one reusable `asyncHandler`
  wrapper** (`utils/asyncHandler.js`). Two functions were deliberately left
  as exceptions — `getAvailableSlotsHandler` and `createBookingHandler` in
  `publicController.js` — since their catch blocks do real work (mapping
  specific errors to 404/409 with a user-facing message), not just
  boilerplate forwarding; wrapping them blindly would have silently
  swallowed that logic and shown customers a generic error instead of
  "this slot was just taken, try another time." Verified with a full
  require-time app load (catches the same class of crash that broke the
  `MIN_LEAD_MINUTES` deploy earlier) plus the existing test suite, both
  clean.
- **Removed the reminder feature's dead code** (`src/jobs/reminderJob.js`,
  `sendAppointmentReminder` in `twilioService.js`, the `node-cron`
  dependency) after the reminder feature itself was deliberately dropped —
  see "Notification model" in Tech Stack. The dead reminder message also
  had its own hardcoded personal phone number, same pattern as two earlier
  fixes above — gone along with the rest of the function.
- **Logout didn't actually log anyone out in production — two stacked bugs,
  found by real-device testing (click logout, refresh, you're back in).**
  Security-relevant: on a shared/borrowed device, "logout" left the session
  fully alive. Dev was unaffected, which is why it never showed up locally.
  - *Bug 1 (both dashboards):* the session cookie is set at login with
    `secure: true` in production, but `res.clearCookie()` omitted the
    `secure` flag. Browsers **reject any `SameSite=None` cookie
    instruction without `Secure`** — so the delete instruction was
    silently discarded and the original cookie survived. Fix: clearCookie
    options now exactly mirror the set options, in all three call sites
    (both logouts + the change-password force-logout, which had the same
    silent failure).
  - *Bug 2 (maintainer only, pre-existing since the page was built):* the
    logout route deliberately sits before `verifyMaintainer` (so expired
    sessions can still log out), meaning `req.maintainer` is never
    populated there — but the handler called `req.maintainer.username`
    unguarded, throwing a TypeError on every maintainer logout before
    `clearCookie` could even run. The admin version had an `if (req.owner)`
    guard; the maintainer version never did. The frontend ignored the 500
    and showed the login screen anyway, hiding the failure completely.
  - *Follow-up improvement:* logout events were never audit-logged on
    either dashboard (the guards above always evaluated falsy on the
    pre-auth route). Both logout handlers now verify the session cookie
    themselves, best-effort: a valid token gets its logout recorded in the
    audit log; an expired/invalid one just skips the entry. The cookie is
    cleared either way — logging never blocks the actual logout.

---

## 🎯 Active / Up Next

- **Mobile UI polish** — general pass on phone layout/alignment across the
  dashboards and booking flow. Promoted from "future goal" to active —
  worth doing sooner rather than parking indefinitely.

## 🔭 Future Goals (parked, deliberately not active work)

- **Cloudflare Pages + full DNS migration** — replacing S3/CloudFront/ACM
  entirely. Explicitly **not** happening now: the current AWS setup is
  already free (or near enough not to matter) and covers everything the
  site actually needs. Migrating infrastructure that isn't broken and isn't
  costing anything isn't worth the effort or risk right now — revisit only
  if a real reason shows up (e.g. AWS costs actually start mattering, or a
  concrete feature needs something Cloudflare offers that AWS doesn't).
- **Real photo gallery** — not just "waiting for photos to exist." Priyanka
  already has some customer photos, but two real blockers before any of
  them can go on the site: (1) **no consent was obtained** from those
  customers to post their photos publicly — a real privacy issue, not a
  technicality, and not something to work around; (2) the existing photos
  aren't shot with the lighting/camera quality this line of work actually
  needs — in a beauty/salon context, customers judge visible detail and
  quality closely, so mediocre photos could hurt more than help. Needs
  proper consent process *and* a decent camera/lighting setup, not just
  "some photos," before this is worth building.
- **WhatsApp message spacing/formatting** — largely addressed already (all
  four customer-facing templates share consistent title-line + blank-line
  structure), but revisit if future edits drift again.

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
