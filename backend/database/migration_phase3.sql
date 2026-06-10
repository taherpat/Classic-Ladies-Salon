-- ============================================================
-- Classic Ladies Salon — Phase 3 Migration
-- Run: npm run db:migrate-phase3
-- ============================================================

-- ── OWNER TABLE ───────────────────────────────────────────────
-- Moves owner credentials from .env to DB
-- Enables runtime password changes + account lockout tracking
CREATE TABLE IF NOT EXISTS owner (
    id              SERIAL       PRIMARY KEY,
    username        VARCHAR(50)  UNIQUE NOT NULL,
    password_hash   VARCHAR(255) NOT NULL,
    failed_attempts INTEGER      NOT NULL DEFAULT 0,
    locked_until    TIMESTAMPTZ,               -- NULL means not locked
    last_login      TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── AUDIT LOGS ────────────────────────────────────────────────
-- Persistent log of all owner + maintainer actions
-- Every sensitive action is recorded here
CREATE TABLE IF NOT EXISTS audit_logs (
    id          SERIAL       PRIMARY KEY,
    actor       VARCHAR(50)  NOT NULL,         -- username
    actor_role  VARCHAR(20)  NOT NULL CHECK (actor_role IN ('owner','maintainer')),
    action      VARCHAR(100) NOT NULL,         -- e.g. 'login', 'change_password'
    target      VARCHAR(100),                  -- what was affected e.g. 'CLS-001'
    details     TEXT,                          -- extra context
    ip_address  VARCHAR(45),                   -- IPv4 or IPv6
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Indexes for fast audit log queries
CREATE INDEX IF NOT EXISTS idx_audit_actor   ON audit_logs(actor);
CREATE INDEX IF NOT EXISTS idx_audit_action  ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);

-- Auto-update trigger for owner table
CREATE OR REPLACE TRIGGER trg_owner_updated_at
    BEFORE UPDATE ON owner
    FOR EACH ROW
    EXECUTE FUNCTION fn_set_updated_at();
