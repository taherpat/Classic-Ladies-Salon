// systemController.js — Maintainer (Yoseph) access
// Routes: /api/system/*
// This URL is not linked anywhere in the owner dashboard or public site

const jwt    = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../utils/asyncHandler');
const { resetOwnerPasswordSchema } = require('../schemas/index');
const { logAction } = require('../utils/auditLog');
const { JWT_SECRET, MAINTAINER_USERNAME, MAINTAINER_PASSWORD_HASH } = require('../config/env');

// ── LOGIN ─────────────────────────────────────────────────────
const login = asyncHandler(async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ success: false, error: 'Username and password required.' });
  }

  if (!MAINTAINER_USERNAME || !MAINTAINER_PASSWORD_HASH) {
    return res.status(503).json({ success: false, error: 'System access not configured.' });
  }

  // Generic error — never reveal whether username or password was wrong
  if (username !== MAINTAINER_USERNAME) {
    return res.status(401).json({ success: false, error: 'Invalid credentials.' });
  }

  const match = await bcrypt.compare(password, MAINTAINER_PASSWORD_HASH);
  if (!match) {
    return res.status(401).json({ success: false, error: 'Invalid credentials.' });
  }

  const token = jwt.sign(
    { username, role: 'maintainer' },
    JWT_SECRET,
    { expiresIn: '4h' } // shorter session than owner — 4 hours
  );

  res.cookie('cls_system_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict',
    maxAge: 4 * 60 * 60 * 1000,
  });

  await logAction(username, 'maintainer', 'login', null, null, req.ip);
  res.json({ success: true, message: 'System access granted.' });
});

// ── LOGOUT ────────────────────────────────────────────────────
// NOTE: this route sits before verifyMaintainer (so expired sessions can still
// log out) — req.maintainer is therefore not populated here. Instead, verify
// the cookie ourselves best-effort purely for audit logging: a valid token
// gets its logout recorded; an expired/missing/garbage token just skips the
// log entry. The cookie gets cleared either way — logout never fails.
const logout = asyncHandler(async (req, res) => {
  try {
    const token = req.cookies?.cls_system_token;
    if (token) {
      const decoded = jwt.verify(token, JWT_SECRET);
      if (decoded?.username) {
        await logAction(decoded.username, 'maintainer', 'logout', null, null, req.ip);
      }
    }
  } catch (_) { /* expired/invalid token — nothing to log, still clear below */ }
  res.clearCookie('cls_system_token', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict' });
  res.json({ success: true, message: 'Logged out.' });
});

// ── GET ME ────────────────────────────────────────────────────
const getMe = (req, res) => {
  res.json({ success: true, username: req.maintainer.username, role: req.maintainer.role });
};

// ── OWNER STATUS ──────────────────────────────────────────────
// Check if owner account is locked, last login, failed attempts
const getOwnerStatus = asyncHandler(async (req, res) => {
  const result = await query(
    'SELECT username, failed_attempts, locked_until, last_login, updated_at FROM owner LIMIT 1'
  );
  if (result.rows.length === 0) {
    return res.status(404).json({
      success: false,
      error: 'Owner not found in DB. Run: node scripts/seedOwnerToDb.js',
    });
  }
  const owner = result.rows[0];
  const isLocked = owner.locked_until && new Date(owner.locked_until) > new Date();
  const minsLeft = isLocked
    ? Math.ceil((new Date(owner.locked_until) - new Date()) / 60000)
    : 0;


  const toIST = (date) => date
? new Date(date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hour12: true }) + ' IST'
: null;

 res.json({
   success: true,
   owner: {
     username:        owner.username,
     failed_attempts: owner.failed_attempts,
     is_locked:       isLocked,
     locked_until:    isLocked ? toIST(owner.locked_until) : null,
     minutes_left:    minsLeft,
     last_login:      toIST(owner.last_login),
     last_updated:    toIST(owner.updated_at),
   },
 });
});

// ── RESET OWNER PASSWORD ──────────────────────────────────────
// Maintainer resets Priyanka's password — also unlocks the account
const resetOwnerPasswordHandler = asyncHandler(async (req, res) => {
  const { new_password, confirm_password } = req.validatedBody;

  if (new_password !== confirm_password) {
    return res.status(400).json({ success: false, error: 'Passwords do not match.' });
  }

  const newHash = await bcrypt.hash(new_password, 12);

  const result = await query(
    `UPDATE owner
     SET password_hash = $1, failed_attempts = 0, locked_until = NULL
     RETURNING username`,
    [newHash]
  );

  if (result.rows.length === 0) {
    return res.status(404).json({
      success: false,
      error: 'Owner not found. Run: node scripts/seedOwnerToDb.js',
    });
  }

  await logAction(
    req.maintainer.username, 'maintainer',
    'reset_owner_password',
    result.rows[0].username,
    'Password reset by maintainer. Account unlocked.',
    req.ip
  );

  res.json({
    success: true,
    message: 'Owner password reset successfully. Account is now unlocked.',
  });
});

// ── UNLOCK OWNER ACCOUNT ──────────────────────────────────────
// Use when owner is locked out but doesn't need a full password reset
const unlockOwnerAccount = asyncHandler(async (req, res) => {
  const result = await query(
    `UPDATE owner SET failed_attempts = 0, locked_until = NULL RETURNING username`,
  );
  if (result.rows.length === 0) {
    return res.status(404).json({ success: false, error: 'Owner not found.' });
  }
  await logAction(
    req.maintainer.username, 'maintainer',
    'unlock_owner_account',
    result.rows[0].username,
    'Account unlocked by maintainer',
    req.ip
  );
  res.json({ success: true, message: 'Owner account unlocked.' });
});

// ── AUDIT LOGS ────────────────────────────────────────────────
const getAuditLogs = asyncHandler(async (req, res) => {
  const { actor, action, role, page = 1, limit = 50 } = req.query;
  const offset = (parseInt(page) - 1) * parseInt(limit);
  const conditions = []; const params = []; let p = 1;
  if (actor) { conditions.push(`actor = $${p++}`); params.push(actor); }
  if (action) { conditions.push(`action = $${p++}`); params.push(action); }
  if (role)   { conditions.push(`actor_role = $${p++}`); params.push(role); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const data = await query(
    `SELECT * FROM audit_logs ${where}
     ORDER BY created_at DESC
     LIMIT $${p} OFFSET $${p+1}`,
    [...params, parseInt(limit), offset]
  );
  const count = await query(`SELECT COUNT(*) AS total FROM audit_logs ${where}`, params);

  await logAction(req.maintainer.username, 'maintainer', 'view_audit_logs', null, null, req.ip);

  const toIST = (date) => date
    ? new Date(date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit', hour12: true }) + ' IST'
    : null;

  const formattedLogs = data.rows.map(log => ({
    ...log,
    created_at: toIST(log.created_at),
}));

  res.json({
    success: true,
    logs: formattedLogs,
    pagination: {
      total: parseInt(count.rows[0].total),
      page: parseInt(page),
      limit: parseInt(limit),
      pages: Math.ceil(parseInt(count.rows[0].total) / parseInt(limit)),
    },
  });
});

module.exports = {
  login, logout, getMe,
  getOwnerStatus,
  resetOwnerPassword: [validate(resetOwnerPasswordSchema), resetOwnerPasswordHandler],
  unlockOwnerAccount,
  getAuditLogs,
};
