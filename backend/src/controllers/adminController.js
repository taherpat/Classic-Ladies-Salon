// adminController.js — Phase 3
// Key changes from Phase 2:
//   - login: reads from owner DB table, enforces account lockout
//   - logout: logged to audit_logs
//   - changePassword: new endpoint
//   - approve/reject: now logged to audit_logs

const jwt    = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { validate } = require('../middleware/validate');
const { rejectBookingSchema, blockSlotSchema, addHolidaySchema, changePasswordSchema } = require('../schemas/index');
const { parseTimeInput } = require('../services/slotService');
const { logAction } = require('../utils/auditLog');
const { JWT_SECRET, JWT_EXPIRES_IN, OWNER_USERNAME, OWNER_PASSWORD_HASH } = require('../config/env');

const MAX_ATTEMPTS  = 5;
const LOCKOUT_MS    = 15 * 60 * 1000; // 15 minutes

// ── LOGIN ─────────────────────────────────────────────────────
const login = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password required.' });
    }

    // Look up owner in DB
    const ownerResult = await query('SELECT * FROM owner WHERE username = $1', [username]);

    // ── FALLBACK: owner not in DB yet (before seedOwnerToDb.js is run) ──
    if (ownerResult.rows.length === 0) {
      if (username !== OWNER_USERNAME) {
        return res.status(401).json({ success: false, error: 'Invalid credentials.' });
      }
      const match = await bcrypt.compare(password, OWNER_PASSWORD_HASH);
      if (!match) {
        return res.status(401).json({ success: false, error: 'Invalid credentials.' });
      }
      return issueOwnerToken(res, username, 'Login via .env fallback (run seedOwnerToDb.js)');
    }

    const owner = ownerResult.rows[0];

    // ── LOCKOUT CHECK ──────────────────────────────────────────
    if (owner.locked_until && new Date(owner.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(owner.locked_until) - new Date()) / 60000);
      return res.status(423).json({
        success: false,
        error: `Account locked. Try again in ${mins} minute(s).`,
      });
    }

    // ── PASSWORD CHECK ─────────────────────────────────────────
    const match = await bcrypt.compare(password, owner.password_hash);
    if (!match) {
      const attempts = owner.failed_attempts + 1;
      const shouldLock = attempts >= MAX_ATTEMPTS;
      await query(
        `UPDATE owner SET failed_attempts = $1, locked_until = $2 WHERE id = $3`,
        [attempts, shouldLock ? new Date(Date.now() + LOCKOUT_MS) : null, owner.id]
      );
      if (shouldLock) {
        await logAction(username, 'owner', 'account_locked', 'owner_account', '5 failed login attempts', req.ip);
        return res.status(423).json({
          success: false,
          error: 'Too many failed attempts. Account locked for 15 minutes.',
        });
      }
      const remaining = MAX_ATTEMPTS - attempts;
      return res.status(401).json({
        success: false,
        error: `Invalid credentials. ${remaining} attempt(s) remaining before lockout.`,
      });
    }

    // ── SUCCESS ────────────────────────────────────────────────
    await query(
      `UPDATE owner SET failed_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = $1`,
      [owner.id]
    );
    await logAction(username, 'owner', 'login', null, null, req.ip);
    return issueOwnerToken(res, username);

  } catch (err) { next(err); }
};

// Helper: issue JWT cookie and respond
const issueOwnerToken = (res, username, note) => {
  const token = jwt.sign({ username, role: 'owner' }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  res.cookie('cls_admin_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 8 * 60 * 60 * 1000,
  });
  const response = { success: true, message: 'Welcome back, Priyanka!' };
  if (note) response.note = note;
  return res.json(response);
};

// ── LOGOUT ────────────────────────────────────────────────────
const logout = async (req, res) => {
  if (req.owner) await logAction(req.owner.username, 'owner', 'logout', null, null, req.ip);
  res.clearCookie('cls_admin_token', { httpOnly: true, sameSite: 'strict' });
  res.json({ success: true, message: 'Logged out.' });
};

// ── GET ME ────────────────────────────────────────────────────
const getMe = (req, res) => {
  res.json({ success: true, username: req.owner.username, role: req.owner.role });
};

// ── CHANGE PASSWORD ───────────────────────────────────────────
const changePasswordHandler = async (req, res, next) => {
  try {
    const { current_password, new_password, confirm_password } = req.validatedBody;

    if (new_password !== confirm_password) {
      return res.status(400).json({ success: false, error: 'New passwords do not match.' });
    }

    const ownerResult = await query('SELECT * FROM owner WHERE username = $1', [req.owner.username]);
    if (ownerResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Owner not found in DB. Please run: node scripts/seedOwnerToDb.js',
      });
    }

    const owner = ownerResult.rows[0];
    const match = await bcrypt.compare(current_password, owner.password_hash);
    if (!match) {
      return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
    }

    const newHash = await bcrypt.hash(new_password, 12);
    await query('UPDATE owner SET password_hash = $1 WHERE id = $2', [newHash, owner.id]);
    await logAction(req.owner.username, 'owner', 'change_password', null, null, req.ip);

    // Force re-login after password change
    res.clearCookie('cls_admin_token', { httpOnly: true, sameSite: 'strict' });
    res.json({ success: true, message: 'Password changed successfully. Please log in again.' });
  } catch (err) { next(err); }
};

// ── STATS ─────────────────────────────────────────────────────
const getStats = async (req, res, next) => {
  try {
    const result = await query(`
      SELECT
        COUNT(*)                                                                         AS total,
        COUNT(*) FILTER (WHERE status = 'pending')                                       AS pending,
        COUNT(*) FILTER (WHERE status = 'approved')                                      AS approved,
        COUNT(*) FILTER (WHERE status = 'rejected')                                      AS rejected,
        COUNT(*) FILTER (WHERE status = 'cancelled')                                     AS cancelled,
        COUNT(*) FILTER (WHERE status = 'completed')                                     AS completed,
        COUNT(*) FILTER (WHERE appointment_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
                           AND status IN ('pending','approved'))                          AS today,
        COUNT(*) FILTER (WHERE appointment_date >= date_trunc('week', NOW())
                           AND status IN ('pending','approved','completed'))              AS this_week
      FROM bookings
    `);
    res.json({ success: true, stats: result.rows[0] });
  } catch (err) { next(err); }
};

// ── BOOKINGS ──────────────────────────────────────────────────
const getBookings = async (req, res, next) => {
  try {
    const { status, date, page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = []; const params = []; let p = 1;
    if (status) { conditions.push(`b.status = $${p++}`); params.push(status); }
    if (date)   { conditions.push(`b.appointment_date = $${p++}`); params.push(date); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const data = await query(
      `SELECT b.id, b.booking_ref, b.customer_name, b.customer_phone,
              b.appointment_date, b.start_time::text, b.end_time::text,
              b.status, b.notes, b.rejection_reason, b.created_at,
              s.name AS service_name, s.category
       FROM bookings b JOIN services s ON b.service_id = s.id
       ${where}
       ORDER BY b.appointment_date DESC, b.start_time ASC
       LIMIT $${p} OFFSET $${p+1}`,
      [...params, parseInt(limit), offset]
    );
    const count = await query(`SELECT COUNT(*) AS total FROM bookings b ${where}`, params);
    res.json({
      success: true,
      bookings: data.rows,
      pagination: {
        total: parseInt(count.rows[0].total),
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(parseInt(count.rows[0].total) / parseInt(limit)),
      },
    });
  } catch (err) { next(err); }
};

// ── TODAY'S SCHEDULE ──────────────────────────────────────────
const getTodaySchedule = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT b.id, b.booking_ref, b.customer_name, b.customer_phone,
              b.start_time::text, b.end_time::text, b.status, b.notes,
              s.name AS service_name
       FROM bookings b JOIN services s ON b.service_id = s.id
       WHERE b.appointment_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
         AND b.status IN ('pending','approved')
       ORDER BY b.start_time ASC`
    );
    res.json({
      success: true,
      date: new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' }).split(',')[0],
      schedule: result.rows,
    });
  } catch (err) { next(err); }
};

// ── APPROVE ───────────────────────────────────────────────────
const approveBooking = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE bookings SET status = 'approved'
       WHERE id = $1 AND status = 'pending'
       RETURNING booking_ref, customer_name, customer_phone`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found or already processed.' });
    }
    await logAction(req.owner.username, 'owner', 'approve_booking', result.rows[0].booking_ref, null, req.ip);
    // Phase 4: WhatsApp to customer
    res.json({ success: true, message: `Booking ${result.rows[0].booking_ref} approved.`, booking: result.rows[0] });
  } catch (err) { next(err); }
};

// ── REJECT ────────────────────────────────────────────────────
const rejectBookingHandler = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.validatedBody;
    const result = await query(
      `UPDATE bookings SET status = 'rejected', rejection_reason = $2
       WHERE id = $1 AND status = 'pending'
       RETURNING booking_ref, customer_name, customer_phone`,
      [id, reason || '']
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found or already processed.' });
    }
    await logAction(req.owner.username, 'owner', 'reject_booking', result.rows[0].booking_ref, reason || '', req.ip);
    // Phase 4: WhatsApp to customer
    res.json({ success: true, message: `Booking ${result.rows[0].booking_ref} rejected.`, booking: result.rows[0] });
  } catch (err) { next(err); }
};

// ── COMPLETE ──────────────────────────────────────────────────
const completeBooking = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE bookings SET status = 'completed' WHERE id = $1 AND status = 'approved' RETURNING booking_ref`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found or not approved.' });
    }
    await logAction(req.owner.username, 'owner', 'complete_booking', result.rows[0].booking_ref, null, req.ip);
    res.json({ success: true, message: `Booking ${result.rows[0].booking_ref} completed.` });
  } catch (err) { next(err); }
};

// ── BLOCKED SLOTS ─────────────────────────────────────────────
const getBlockedSlots = async (req, res, next) => {
  try {
    const { date } = req.query;
    const result = date
      ? await query('SELECT * FROM blocked_slots WHERE date = $1 ORDER BY start_time', [date])
      : await query('SELECT * FROM blocked_slots WHERE date >= CURRENT_DATE ORDER BY date, start_time');
    res.json({ success: true, blocked_slots: result.rows });
  } catch (err) { next(err); }
};

const blockSlotHandler = async (req, res, next) => {
  try {
    const { date, start_time, end_time, reason } = req.validatedBody;
    const start = parseTimeInput(start_time);
    const end   = parseTimeInput(end_time);
    const result = await query(
      `INSERT INTO blocked_slots (date, start_time, end_time, reason)
       VALUES ($1, $2::time, $3::time, $4)
       ON CONFLICT ON CONSTRAINT no_duplicate_blocks DO NOTHING
       RETURNING id`,
      [date, start, end, reason || 'walk-in']
    );
    if (result.rows.length === 0) {
      return res.status(409).json({ success: false, error: 'This slot range is already blocked.' });
    }
    await logAction(req.owner.username, 'owner', 'block_slot', `${date} ${start}-${end}`, reason, req.ip);
    res.status(201).json({ success: true, id: result.rows[0].id, message: 'Slot blocked.' });
  } catch (err) { next(err); }
};

const unblockSlot = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query('DELETE FROM blocked_slots WHERE id = $1 RETURNING id, date, start_time', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Blocked slot not found.' });
    }
    await logAction(req.owner.username, 'owner', 'unblock_slot', `${result.rows[0].date}`, null, req.ip);
    res.json({ success: true, message: 'Slot unblocked.' });
  } catch (err) { next(err); }
};

// ── HOLIDAYS ──────────────────────────────────────────────────
const addHolidayHandler = async (req, res, next) => {
  try {
    const { date, reason } = req.validatedBody;
    await query(
      `INSERT INTO holidays (date, reason) VALUES ($1, $2)
       ON CONFLICT (date) DO UPDATE SET reason = EXCLUDED.reason`,
      [date, reason]
    );
    await logAction(req.owner.username, 'owner', 'add_holiday', date, reason, req.ip);
    res.status(201).json({ success: true, message: `${date} marked as closed: ${reason}` });
  } catch (err) { next(err); }
};

const getHolidays = async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM holidays WHERE date >= CURRENT_DATE ORDER BY date');
    res.json({ success: true, holidays: result.rows });
  } catch (err) { next(err); }
};

const removeHoliday = async (req, res, next) => {
  try {
    const { date } = req.params;
    const result = await query('DELETE FROM holidays WHERE date = $1 RETURNING date', [date]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Holiday not found.' });
    }
    await logAction(req.owner.username, 'owner', 'remove_holiday', date, null, req.ip);
    res.json({ success: true, message: `${date} reopened.` });
  } catch (err) { next(err); }
};

module.exports = {
  login, logout, getMe,
  changePassword: [validate(changePasswordSchema), changePasswordHandler],
  getStats, getBookings, getTodaySchedule,
  approveBooking,
  rejectBooking: [validate(rejectBookingSchema), rejectBookingHandler],
  completeBooking,
  getBlockedSlots,
  blockSlot: [validate(blockSlotSchema), blockSlotHandler],
  unblockSlot,
  addHoliday: [validate(addHolidaySchema), addHolidayHandler],
  getHolidays,
  removeHoliday,
};
