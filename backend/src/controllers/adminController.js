// adminController.js
// Login + logout + getMe: FULLY implemented (Phase 1)
// Everything else: stubs for Phase 2

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { JWT_SECRET, JWT_EXPIRES_IN, OWNER_USERNAME, OWNER_PASSWORD_HASH } = require('../config/env');

// ── POST /api/admin/auth/login ─────────────────────────────────────────────
const login = async (req, res, next) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password required.' });
    }

    // Same generic error for wrong username OR wrong password
    // Never reveal which one was wrong — that helps attackers enumerate usernames
    if (username !== OWNER_USERNAME) {
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    const match = await bcrypt.compare(password, OWNER_PASSWORD_HASH);
    if (!match) {
      // Phase 3: track failed_attempts, lock after 5
      return res.status(401).json({ success: false, error: 'Invalid credentials.' });
    }

    const token = jwt.sign(
      { username, role: 'owner' },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    // httpOnly = JS cannot read this cookie (XSS proof)
    // sameSite strict = only sent on same-origin requests (CSRF proof)
    res.cookie('cls_admin_token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 8 * 60 * 60 * 1000, // 8 hours
    });

    res.json({ success: true, message: 'Welcome back, Priyanka!' });
  } catch (err) { next(err); }
};

// ── POST /api/admin/auth/logout ────────────────────────────────────────────
const logout = (req, res) => {
  res.clearCookie('cls_admin_token', { httpOnly: true, sameSite: 'strict' });
  res.json({ success: true, message: 'Logged out.' });
};

// ── GET /api/admin/auth/me ─────────────────────────────────────────────────
const getMe = (req, res) => {
  res.json({ success: true, username: req.owner.username, role: req.owner.role });
};

// ── STUBS ──────────────────────────────────────────────────────────────────
const getStats = async (req, res, next) => {
  try {
    // Phase 2: COUNT(*) FILTER (WHERE status = ...) for each status + today + this week
    res.json({ success: true, message: 'Phase 1 stub — getStats' });
  } catch (err) { next(err); }
};

const getBookings = async (req, res, next) => {
  try {
    // Phase 2: paginated list filtered by status/date, JOIN services for name
    res.json({ success: true, message: 'Phase 1 stub — getBookings' });
  } catch (err) { next(err); }
};

const getTodaySchedule = async (req, res, next) => {
  try {
    // Phase 2: bookings for today sorted by start_time, status pending/approved only
    res.json({ success: true, message: 'Phase 1 stub — getTodaySchedule' });
  } catch (err) { next(err); }
};

const approveBooking = async (req, res, next) => {
  try {
    // Phase 2: UPDATE status = 'approved'
    // Phase 4: WhatsApp to customer: "✅ Your appointment CLS-XXX is confirmed!"
    res.json({ success: true, message: 'Phase 1 stub — approveBooking' });
  } catch (err) { next(err); }
};

const rejectBooking = async (req, res, next) => {
  try {
    // Phase 2: UPDATE status = 'rejected', store rejection_reason
    // Phase 4: WhatsApp to customer with reason
    res.json({ success: true, message: 'Phase 1 stub — rejectBooking' });
  } catch (err) { next(err); }
};

const completeBooking = async (req, res, next) => {
  try {
    // Phase 2: UPDATE status = 'completed'
    res.json({ success: true, message: 'Phase 1 stub — completeBooking' });
  } catch (err) { next(err); }
};

const getBlockedSlots = async (req, res, next) => {
  try {
    res.json({ success: true, message: 'Phase 1 stub — getBlockedSlots' });
  } catch (err) { next(err); }
};

const blockSlot = async (req, res, next) => {
  try {
    // Phase 2: INSERT INTO blocked_slots — immediately hides slot from customers
    res.json({ success: true, message: 'Phase 1 stub — blockSlot' });
  } catch (err) { next(err); }
};

const unblockSlot = async (req, res, next) => {
  try {
    res.json({ success: true, message: 'Phase 1 stub — unblockSlot' });
  } catch (err) { next(err); }
};

const addHoliday = async (req, res, next) => {
  try {
    // Phase 2: INSERT INTO holidays — disables full day for bookings
    res.json({ success: true, message: 'Phase 1 stub — addHoliday' });
  } catch (err) { next(err); }
};

const getHolidays = async (req, res, next) => {
  try {
    res.json({ success: true, message: 'Phase 1 stub — getHolidays' });
  } catch (err) { next(err); }
};

const removeHoliday = async (req, res, next) => {
  try {
    res.json({ success: true, message: 'Phase 1 stub — removeHoliday' });
  } catch (err) { next(err); }
};

module.exports = {
  login, logout, getMe,
  getStats, getBookings, getTodaySchedule,
  approveBooking, rejectBooking, completeBooking,
  getBlockedSlots, blockSlot, unblockSlot,
  addHoliday, getHolidays, removeHoliday,
};
