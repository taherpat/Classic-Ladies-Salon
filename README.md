# 🌸 Classic Ladies Salon — Booking System

> Full-stack appointment booking system for **Classic Ladies Salon**, Wanawadi, Pune.
> Customers book online, owner manages from a secure dashboard, both get notified via WhatsApp.

---

## 🗂 Project Structure

```
Classic-Ladies-Salon/
├── frontend/                  # Customer-facing website & booking page
│   ├── index.html             # Main landing page
│   ├── booking.html           # 5-step booking flow
│   └── admin.html             # Owner dashboard (separate, no public link)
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
│   │   │   └── admin.js       # Owner routes (JWT required)
│   │   ├── controllers/
│   │   │   ├── publicController.js
│   │   │   └── adminController.js
│   │   └── app.js             # Express app + middleware
│   ├── database/
│   │   ├── schema.sql         # All table definitions + indexes + trigger
│   │   └── seed.sql           # Services seed data
│   ├── scripts/
│   │   └── hashPassword.js    # Utility: generate bcrypt hash for .env
│   ├── server.js              # Entry point
│   ├── package.json
│   ├── railway.toml           # Railway deployment config
│   └── .env.example           # Environment variable template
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
| WhatsApp    | Twilio WhatsApp API *(Phase 4 — sandbox)* |
| OTP         | WhatsApp OTP via Twilio *(Phase 4 — optional until Business API approval)* |
| Hosting     | Frontend → AWS S3 + CloudFront      |
|             | Backend → Railway                   |

---

## 🗄️ Database Schema

| Table          | Purpose                                      |
|----------------|----------------------------------------------|
| `services`     | Salon services (duration/pricing internal only — never shown to customers) |
| `bookings`     | All customer appointments                    |
| `blocked_slots`| Owner-blocked times (walk-ins, breaks)       |
| `holidays`     | Full-day closures (Thursdays + special days) |
| `otps`         | WhatsApp OTP verification records            |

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
OWNER_USERNAME=classic_owner
OWNER_PASSWORD_HASH=<generated above>
ALLOWED_ORIGINS=http://localhost:3000
```

### 4. Run the database schema
```bash
export DATABASE_URL=$(grep '^DATABASE_URL=' .env | cut -d'=' -f2-)
npm run db:setup
```

### 5. Start the server
```bash
npm run dev
# API running at http://localhost:3001
# Health check: http://localhost:3001/health
```

---

## 🌐 API Endpoints

### Public (no auth)
| Method | Endpoint                          | Description                    |
|--------|-----------------------------------|--------------------------------|
| GET    | `/api/public/services`            | List all active services       |
| GET    | `/api/public/slots?date=&service_id=` | Available time slots       |
| POST   | `/api/public/otp/send`            | Send WhatsApp OTP              |
| POST   | `/api/public/otp/verify`          | Verify OTP                     |
| POST   | `/api/public/bookings`            | Create booking                 |
| GET    | `/api/public/bookings/status/:ref`| Check booking status           |
| POST   | `/api/public/bookings/cancel/:token` | Self-cancellation           |

### System / Maintainer (JWT required — hidden URL)
| Method | Endpoint                              | Description                    |
|--------|---------------------------------------|--------------------------------|
| POST   | `/api/system/auth/login`              | Maintainer login               |
| POST   | `/api/system/auth/logout`             | Maintainer logout              |
| GET    | `/api/system/owner/status`            | Owner account status + lockout |
| POST   | `/api/system/owner/reset-password`    | Reset owner password           |
| POST   | `/api/system/owner/unlock`            | Unlock owner account           |
| GET    | `/api/system/audit-logs`              | View all audit logs            |
| Method | Endpoint                          | Description                    |
|--------|-----------------------------------|--------------------------------|
| POST   | `/api/admin/auth/login`           | Owner login                    |
| POST   | `/api/admin/auth/logout`          | Owner logout                   |
| GET    | `/api/admin/stats`                | Dashboard counts               |
| GET    | `/api/admin/bookings`             | All bookings (filterable)      |
| GET    | `/api/admin/bookings/today`       | Today's schedule               |
| PATCH  | `/api/admin/bookings/:id/approve` | Approve + WhatsApp client      |
| PATCH  | `/api/admin/bookings/:id/reject`  | Reject + WhatsApp client       |
| POST   | `/api/admin/blocked-slots`        | Block a slot (walk-in)         |
| POST   | `/api/admin/holidays`             | Mark a day as closed           |

---

## 📋 Booking Flow

```
Customer visits index.html
         ↓
Clicks "Book Appointment" → booking.html
         ↓
Step 1: Choose Service
Step 2: Pick Date & Time (Thursdays disabled)
Step 3: Enter Name + Phone + Notes
Step 4: WhatsApp OTP Verification
Step 5: Booking Confirmed (CLS-XXX reference)
         ↓
Owner gets WhatsApp notification → Approves/Rejects from dashboard
         ↓
Customer gets WhatsApp confirmation
```

---

## 🏗️ Build Phases

| Phase | Description                                | Status        |
|-------|--------------------------------------------|---------------|
| 1     | Express skeleton, DB schema, JWT auth      | ✅ Complete   |
| 2     | Slot engine, booking logic, admin APIs     | ✅ Complete   |
| 3     | Password change, maintainer account, security hardening | ✅ Complete |
| 4     | Twilio WhatsApp + OTP integration          | ✅ Complete (sandbox — see Known Limitations) |
| 5     | Admin dashboard HTML page                  | ⏳ Pending    |
| 6     | Deploy: S3 + CloudFront + Railway          | ⏳ Pending    |

---

## ⚠️ Known Limitations (Phase 4)

**WhatsApp OTP is currently optional, not enforced.**

Twilio's WhatsApp Sandbox only delivers messages to numbers that have explicitly
joined the sandbox (`join <code>`). Real customers visiting the live site will
never have done this, so WhatsApp OTP cannot reach them yet.

SMS OTP isn't a faster alternative either — sending transactional SMS to Indian
numbers requires TRAI DLT registration, which has its own approval process,
regardless of provider.

**Current behavior (v1 launch):**
- `verified_token` is optional in `POST /api/public/bookings`
- If OTP was completed, `otp_verified = true` and the owner's WhatsApp
  notification shows "✅ Phone verified via OTP"
- If OTP was skipped, `otp_verified = false` and the notification shows
  "⚠️ Not OTP-verified — please call to confirm" — matching the original
  spec where the owner calls the customer to confirm the appointment

**Path to full enforcement (planned for Phase 6 — Deployment):**
1. Apply for Meta WhatsApp Business API approval via Twilio (requires business
   verification documents, ~1–2 weeks)
2. Once approved, switch `TWILIO_WHATSAPP_FROM` from sandbox number to the
   approved business number — no code changes needed
3. Optionally make `verified_token` required again once OTP can reach any number

This is a deliberate scope decision, not an oversight — it unblocks launch
without waiting on Meta's approval timeline.


**Mon – Wed & Fri – Sun:** 11:00 AM – 8:30 PM
**Thursday:** Closed

## 📍 Location
Anusaya Enclave, Shop No. 22, Jagtap Chowk, Wanawadi, Pune – 411 040

---

## 👩 Owner
Built for **Priyanka** — Classic Ladies Salon, Pune.
Developer: **Yoseph** ([@BARBATDOS](https://github.com/BARBATDOS))
