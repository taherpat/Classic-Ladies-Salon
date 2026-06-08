-- ============================================================
-- Classic Ladies Salon — Database Schema
-- Run: npm run db:schema
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Human-readable booking reference sequence: CLS-001, CLS-002 ...
CREATE SEQUENCE IF NOT EXISTS booking_ref_seq START 1;

-- ── SERVICES ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS services (
    id               SERIAL PRIMARY KEY,
    name             VARCHAR(100) NOT NULL,
    duration_minutes INTEGER      NOT NULL CHECK (duration_minutes > 0),
    price_min        INTEGER      NOT NULL CHECK (price_min >= 0),
    price_max        INTEGER      NOT NULL CHECK (price_max >= price_min),
    category         VARCHAR(50)  NOT NULL, -- hair | skin | makeup | nails | waxing | threading
    is_active        BOOLEAN      NOT NULL DEFAULT true,
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── BOOKINGS ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS bookings (
    id                  UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
    booking_ref         VARCHAR(20) UNIQUE NOT NULL,      -- CLS-001 format
    customer_name       VARCHAR(100) NOT NULL,
    customer_phone      VARCHAR(20)  NOT NULL,
    service_id          INTEGER      NOT NULL REFERENCES services(id),
    appointment_date    DATE         NOT NULL,
    start_time          TIME         NOT NULL,
    end_time            TIME         NOT NULL,             -- start + duration + 15 min buffer
    status              VARCHAR(20)  NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending','approved','rejected','cancelled','completed')),
    rejection_reason    TEXT,
    notes               TEXT,
    otp_verified        BOOLEAN      NOT NULL DEFAULT false,
    cancellation_token  UUID         NOT NULL DEFAULT uuid_generate_v4(),
    created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── BLOCKED SLOTS ─────────────────────────────────────────────
-- Owner blocks time ranges for walk-ins, breaks, etc.
CREATE TABLE IF NOT EXISTS blocked_slots (
    id          SERIAL       PRIMARY KEY,
    date        DATE         NOT NULL,
    start_time  TIME         NOT NULL,
    end_time    TIME         NOT NULL,
    reason      VARCHAR(100) NOT NULL DEFAULT 'walk-in',
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    CONSTRAINT no_duplicate_blocks UNIQUE (date, start_time, end_time)
);

-- ── HOLIDAYS ──────────────────────────────────────────────────
-- Full-day closures. Thursday is handled in code, not here.
-- This is for special closures: Diwali, Holi, staff events, etc.
CREATE TABLE IF NOT EXISTS holidays (
    date        DATE         PRIMARY KEY,
    reason      VARCHAR(100) NOT NULL,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── OTP ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS otps (
    id          SERIAL       PRIMARY KEY,
    phone       VARCHAR(20)  NOT NULL,
    otp_hash    VARCHAR(255) NOT NULL,   -- bcrypt hash, never plaintext
    expires_at  TIMESTAMPTZ  NOT NULL,   -- NOW() + 10 minutes
    used        BOOLEAN      NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── INDEXES ───────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_bookings_date         ON bookings(appointment_date);
CREATE INDEX IF NOT EXISTS idx_bookings_status       ON bookings(status);
CREATE INDEX IF NOT EXISTS idx_bookings_ref          ON bookings(booking_ref);
CREATE INDEX IF NOT EXISTS idx_bookings_cancel       ON bookings(cancellation_token);
CREATE INDEX IF NOT EXISTS idx_blocked_slots_date    ON blocked_slots(date);
CREATE INDEX IF NOT EXISTS idx_otps_phone            ON otps(phone);

-- ── AUTO-UPDATE updated_at ────────────────────────────────────
CREATE OR REPLACE FUNCTION fn_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER trg_bookings_updated_at
    BEFORE UPDATE ON bookings
    FOR EACH ROW
    EXECUTE FUNCTION fn_set_updated_at();
