// adminController.js — Phase 4
// Key additions: WhatsApp notifications on approve and reject

const jwt    = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query } = require('../config/db');
const { validate } = require('../middleware/validate');
const { rejectBookingSchema, blockSlotSchema, addHolidaySchema, changePasswordSchema, createServiceSchema, updateServiceSchema, cancelBookingSchema, rescheduleBookingSchema } = require('../schemas/index');
const { parseTimeInput, timeToMinutes, isThursday, BUFFER, getAvailableSlots, OPEN_MINUTES, CLOSE_MINUTES, INTERVAL } = require('../services/slotService');
const { logAction } = require('../utils/auditLog');
const { notifyCustomerApproved, notifyCustomerRejected, notifyCustomerCancelled, notifyCustomerRescheduled } = require('../services/twilioService');
const { JWT_SECRET, JWT_EXPIRES_IN, OWNER_USERNAME, OWNER_PASSWORD_HASH } = require('../config/env');

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS   = 15 * 60 * 1000;

// ── LOGIN ─────────────────────────────────────────────────────
const login = async (req, res, next) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password required.' });
    }

    const ownerResult = await query('SELECT * FROM owner WHERE username = $1', [username]);

    if (ownerResult.rows.length === 0) {
      if (username !== OWNER_USERNAME) {
        return res.status(401).json({ success: false, error: 'Invalid credentials.' });
      }
      const match = await bcrypt.compare(password, OWNER_PASSWORD_HASH);
      if (!match) return res.status(401).json({ success: false, error: 'Invalid credentials.' });
      return issueOwnerToken(res, username);
    }

    const owner = ownerResult.rows[0];

    if (owner.locked_until && new Date(owner.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(owner.locked_until) - new Date()) / 60000);
      return res.status(423).json({ success: false, error: `Account locked. Try again in ${mins} minute(s).` });
    }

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
        return res.status(423).json({ success: false, error: 'Too many failed attempts. Account locked for 15 minutes.' });
      }
      return res.status(401).json({ success: false, error: `Invalid credentials. ${MAX_ATTEMPTS - attempts} attempt(s) remaining.` });
    }

    await query(`UPDATE owner SET failed_attempts = 0, locked_until = NULL, last_login = NOW() WHERE id = $1`, [owner.id]);
    await logAction(username, 'owner', 'login', null, null, req.ip);
    return issueOwnerToken(res, username);
  } catch (err) { next(err); }
};

const issueOwnerToken = (res, username) => {
  const token = jwt.sign({ username, role: 'owner' }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  res.cookie('cls_admin_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict',
    maxAge: 8 * 60 * 60 * 1000,
  });
  return res.json({ success: true, message: 'Welcome back, Priyanka!' });
};

const logout = async (req, res) => {
  if (req.owner) await logAction(req.owner.username, 'owner', 'logout', null, null, req.ip);
  res.clearCookie('cls_admin_token', { httpOnly: true, sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict' });
  res.json({ success: true, message: 'Logged out.' });
};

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
      return res.status(404).json({ success: false, error: 'Owner not found. Run: node scripts/seedOwnerToDb.js' });
    }
    const owner = ownerResult.rows[0];
    const match = await bcrypt.compare(current_password, owner.password_hash);
    if (!match) {
      return res.status(401).json({ success: false, error: 'Current password is incorrect.' });
    }
    const newHash = await bcrypt.hash(new_password, 12);
    await query('UPDATE owner SET password_hash = $1 WHERE id = $2', [newHash, owner.id]);
    await logAction(req.owner.username, 'owner', 'change_password', null, null, req.ip);
    res.clearCookie('cls_admin_token', { httpOnly: true, sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'strict' });
    res.json({ success: true, message: 'Password changed successfully. Please log in again.' });
  } catch (err) { next(err); }
};

// ── STATS ─────────────────────────────────────────────────────
const getStats = async (req, res, next) => {
  try {
    const result = await query(`
      SELECT
        COUNT(*)                                                                    AS total,
        COUNT(*) FILTER (WHERE status = 'pending')                                 AS pending,
        COUNT(*) FILTER (WHERE status = 'approved')                                AS approved,
        COUNT(*) FILTER (WHERE status = 'rejected')                                AS rejected,
        COUNT(*) FILTER (WHERE status = 'cancelled')                               AS cancelled,
        COUNT(*) FILTER (WHERE status = 'completed')                               AS completed,
        COUNT(*) FILTER (WHERE appointment_date = (NOW() AT TIME ZONE 'Asia/Kolkata')::date
                           AND status IN ('pending','approved'))                    AS today,
        COUNT(*) FILTER (WHERE appointment_date >= date_trunc('week', NOW())
                           AND status IN ('pending','approved','completed'))        AS this_week
      FROM bookings
    `);
    res.json({ success: true, stats: result.rows[0] });
  } catch (err) { next(err); }
};

// ── BOOKINGS ──────────────────────────────────────────────────
const getBookings = async (req, res, next) => {
  try {
    const { status, date, dateFrom, page = 1, limit = 20 } = req.query;
    const offset = (parseInt(page) - 1) * parseInt(limit);
    const conditions = []; const params = []; let p = 1;
    if (status)   { conditions.push(`b.status = $${p++}`); params.push(status); }
    if (date)     { conditions.push(`b.appointment_date = $${p++}`); params.push(date); }
    if (dateFrom) { conditions.push(`b.appointment_date >= $${p++}`); params.push(dateFrom); }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const data = await query(
      `SELECT b.id, b.booking_ref, b.customer_name, b.customer_phone,
              b.appointment_date, b.start_time::text, b.end_time::text,
              b.status, b.notes, b.rejection_reason, b.created_at, b.updated_at,
              s.name AS service_name, s.category
       FROM bookings b JOIN services s ON b.service_id = s.id
       ${where} ORDER BY
         CASE WHEN b.appointment_date >= CURRENT_DATE THEN b.appointment_date END ASC,
         CASE WHEN b.appointment_date < CURRENT_DATE  THEN b.appointment_date END DESC,
         b.start_time ASC
       LIMIT $${p} OFFSET $${p+1}`,
      [...params, parseInt(limit), offset]
    );
    const count = await query(`SELECT COUNT(*) AS total FROM bookings b ${where}`, params);
    res.json({
      success: true,
      bookings: data.rows,
      pagination: {
        total: parseInt(count.rows[0].total),
        page: parseInt(page), limit: parseInt(limit),
        pages: Math.ceil(parseInt(count.rows[0].total) / parseInt(limit)),
      },
    });
  } catch (err) { next(err); }
};

const getTodaySchedule = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT b.id, b.booking_ref, b.customer_name, b.customer_phone,
              b.appointment_date, b.start_time::text, b.end_time::text, b.status, b.notes,
              b.created_at, b.updated_at,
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

// ── APPROVE — now sends WhatsApp to customer ──────────────────
const approveBooking = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE bookings SET status = 'approved'
       WHERE id = $1 AND status = 'pending'
       RETURNING booking_ref, customer_name, customer_phone,
                 appointment_date, start_time::text`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found or already processed.' });
    }
    const booking = result.rows[0];

    // Get service name for the WhatsApp message
    const svcResult = await query(
      `SELECT s.name AS service_name FROM bookings b
       JOIN services s ON b.service_id = s.id WHERE b.id = $1`, [id]
    );
    const fullBooking = { ...booking, service_name: svcResult.rows[0]?.service_name };

    await logAction(req.owner.username, 'owner', 'approve_booking', booking.booking_ref, null, req.ip);

    // Send WhatsApp confirmation to customer
    await notifyCustomerApproved(fullBooking);

    res.json({ success: true, message: `Booking ${booking.booking_ref} approved. Customer notified on WhatsApp.` });
  } catch (err) { next(err); }
};

// ── REJECT — now sends WhatsApp to customer ───────────────────
const rejectBookingHandler = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.validatedBody;
    const result = await query(
      `UPDATE bookings SET status = 'rejected', rejection_reason = $2
       WHERE id = $1 AND status = 'pending'
       RETURNING booking_ref, customer_name, customer_phone,
                 appointment_date, start_time::text, rejection_reason`,
      [id, reason || '']
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found or already processed.' });
    }
    await logAction(req.owner.username, 'owner', 'reject_booking', result.rows[0].booking_ref, reason, req.ip);

    // Send WhatsApp notification to customer
    await notifyCustomerRejected(result.rows[0]);

    res.json({ success: true, message: `Booking ${result.rows[0].booking_ref} rejected. Customer notified on WhatsApp.` });
  } catch (err) { next(err); }
};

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

// ── OWNER-INITIATED CANCEL ────────────────────────────────────
// For when a customer calls/messages the salon directly to cancel — the
// owner cancels on their behalf from the dashboard. Reuses rejection_reason
// as a generic "why this booking isn't happening" field.
const cancelBookingHandler = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { reason } = req.validatedBody;
    const result = await query(
      `UPDATE bookings SET status = 'cancelled', rejection_reason = $2
       WHERE id = $1 AND status IN ('pending','approved')
       RETURNING booking_ref, customer_name, customer_phone, appointment_date, start_time::text`,
      [id, reason || '']
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found or cannot be cancelled (already rejected/completed/cancelled).' });
    }
    const booking = result.rows[0];
    await logAction(req.owner.username, 'owner', 'cancel_booking', booking.booking_ref, reason || '', req.ip);

    // Best-effort automated attempt — only reaches sandbox-joined numbers right now.
    // The dashboard's "tap to send" WhatsApp button is the dependable path.
    const svc = await query(
      `SELECT s.name AS service_name FROM bookings b JOIN services s ON b.service_id = s.id WHERE b.id = $1`, [id]
    );
    await notifyCustomerCancelled({ ...booking, service_name: svc.rows[0]?.service_name });

    res.json({ success: true, message: `Booking ${booking.booking_ref} cancelled.`, booking });
  } catch (err) { next(err); }
};

// ── OWNER-INITIATED RESCHEDULE ────────────────────────────────
// Customer called to change their time — owner moves the booking directly.
// Re-runs the same safety checks as a fresh booking (Thursday/holiday/past
// time/conflicts/blocked slots) but excludes this booking's own row from
// the conflict check since we're moving it, not creating a new one.
const rescheduleBookingHandler = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { date, start_time } = req.validatedBody;
    const startTime24 = parseTimeInput(start_time);
    const startMinutesCheck = timeToMinutes(startTime24);

    if (startMinutesCheck < OPEN_MINUTES || startMinutesCheck > CLOSE_MINUTES) {
      return res.status(400).json({ success: false, error: 'That time is outside salon operating hours (11:00 AM – 8:30 PM).' });
    }
    if (startMinutesCheck % INTERVAL !== 0) {
      return res.status(400).json({ success: false, error: 'Appointments must start on a 30-minute mark (e.g. 11:00, 11:30).' });
    }

    const existing = await query(
      `SELECT b.id, b.booking_ref, b.customer_name, b.customer_phone, b.status,
              s.duration_minutes, s.name AS service_name
       FROM bookings b JOIN services s ON b.service_id = s.id
       WHERE b.id = $1`,
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found.' });
    }
    const booking = existing.rows[0];
    if (!['pending', 'approved'].includes(booking.status)) {
      return res.status(400).json({ success: false, error: `Cannot reschedule — booking is already '${booking.status}'.` });
    }

    if (isThursday(date)) {
      return res.status(400).json({ success: false, error: 'Salon is closed on Thursdays.' });
    }
    const holiday = await query('SELECT reason FROM holidays WHERE date = $1', [date]);
    if (holiday.rows.length > 0) {
      return res.status(400).json({ success: false, error: `Salon closed: ${holiday.rows[0].reason}` });
    }

    const todayIST = new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' }).split(',')[0];
    if (date < todayIST) {
      return res.status(400).json({ success: false, error: 'Cannot reschedule into the past.' });
    }
    if (date === todayIST) {
      const nowParts = new Date().toLocaleString('en-GB', {
        timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
      }).split(':');
      const nowMinutes = parseInt(nowParts[0], 10) * 60 + parseInt(nowParts[1], 10);
      if (timeToMinutes(startTime24) <= nowMinutes) {
        return res.status(400).json({ success: false, error: 'This time has already passed.' });
      }
    }

    const startMins = timeToMinutes(startTime24);
    const endMins   = startMins + booking.duration_minutes + BUFFER;
    const endTime24 = `${String(Math.floor(endMins / 60)).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;

    // Conflict check — exclude this booking's own row since we're moving it
    const conflict = await query(
      `SELECT id FROM bookings
       WHERE appointment_date = $1 AND status IN ('pending','approved','completed') AND id != $4
         AND start_time < $3::time AND end_time > $2::time`,
      [date, startTime24, endTime24, id]
    );
    if (conflict.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'That new time conflicts with another booking.' });
    }
    const blocked = await query(
      `SELECT id FROM blocked_slots WHERE date = $1 AND start_time < $3::time AND end_time > $2::time`,
      [date, startTime24, endTime24]
    );
    if (blocked.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'That new time is blocked.' });
    }

    const updated = await query(
      `UPDATE bookings SET appointment_date = $1, start_time = $2::time, end_time = $3::time
       WHERE id = $4
       RETURNING booking_ref, customer_name, customer_phone, appointment_date, start_time::text`,
      [date, startTime24, endTime24, id]
    );

    await logAction(req.owner.username, 'owner', 'reschedule_booking', updated.rows[0].booking_ref,
      `Moved to ${date} ${startTime24}`, req.ip);

    const fullBooking = { ...updated.rows[0], service_name: booking.service_name };
    await notifyCustomerRescheduled(fullBooking); // best-effort, see cancel handler note above

    res.json({ success: true, message: `Booking ${updated.rows[0].booking_ref} rescheduled.`, booking: fullBooking });
  } catch (err) { next(err); }
};

// Returns real, valid slots for rescheduling a specific booking — reuses the
// same availability engine as customer booking (operating hours, 30-min grid,
// conflicts, Thursday/holiday closures), excludes the booking's own current
// slot from conflict checks, and skips the 2-hour minimum lead time since the
// owner is doing this deliberately, usually already on the phone with the customer.
const getRescheduleSlotsHandler = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { date } = req.query;
    if (!date) {
      return res.status(400).json({ success: false, error: 'date query parameter is required.' });
    }
    const existing = await query('SELECT service_id, status FROM bookings WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found.' });
    }
    if (!['pending', 'approved'].includes(existing.rows[0].status)) {
      return res.status(400).json({ success: false, error: `Cannot reschedule — booking is already '${existing.rows[0].status}'.` });
    }
    const result = await getAvailableSlots(date, existing.rows[0].service_id, {
      excludeBookingId: id,
      skipLeadTime: true,
    });
    res.json({ success: true, ...result });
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
       ON CONFLICT ON CONSTRAINT no_duplicate_blocks DO NOTHING RETURNING id`,
      [date, start, end, reason || 'walk-in']
    );
    if (result.rows.length === 0) {
      return res.status(409).json({ success: false, error: 'Slot already blocked.' });
    }
    await logAction(req.owner.username, 'owner', 'block_slot', `${date} ${start}-${end}`, reason, req.ip);
    res.status(201).json({ success: true, id: result.rows[0].id, message: 'Slot blocked.' });
  } catch (err) { next(err); }
};

const unblockSlot = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query('DELETE FROM blocked_slots WHERE id = $1 RETURNING id, date', [id]);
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

// ── SERVICES ──────────────────────────────────────────────────
// Admin sees ALL services (including inactive) so she can re-enable them.
// Public /api/public/services only ever shows is_active = true.
const getServicesAdmin = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, name, category, duration_minutes, price_min, price_max, is_active, created_at
       FROM services ORDER BY category, duration_minutes`
    );
    res.json({ success: true, services: result.rows });
  } catch (err) { next(err); }
};

const createServiceHandler = async (req, res, next) => {
  try {
    const { name, category, duration_minutes, price_min, price_max } = req.validatedBody;
    const result = await query(
      `INSERT INTO services (name, category, duration_minutes, price_min, price_max, is_active)
       VALUES ($1, $2, $3, $4, $5, true)
       RETURNING id, name, category, duration_minutes, price_min, price_max, is_active`,
      [name, category, duration_minutes, price_min || 0, price_max || 0]
    );
    await logAction(req.owner.username, 'owner', 'create_service', name, category, req.ip);
    res.status(201).json({ success: true, service: result.rows[0], message: `"${name}" added.` });
  } catch (err) { next(err); }
};

const updateServiceHandler = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, category, duration_minutes, price_min, price_max } = req.validatedBody;

    // Only update fields that were actually provided — partial update
    const fields = []; const params = []; let p = 1;
    if (name !== undefined)             { fields.push(`name = $${p++}`); params.push(name); }
    if (category !== undefined)         { fields.push(`category = $${p++}`); params.push(category); }
    if (duration_minutes !== undefined) { fields.push(`duration_minutes = $${p++}`); params.push(duration_minutes); }
    if (price_min !== undefined)        { fields.push(`price_min = $${p++}`); params.push(price_min); }
    if (price_max !== undefined)        { fields.push(`price_max = $${p++}`); params.push(price_max); }

    if (fields.length === 0) {
      return res.status(400).json({ success: false, error: 'No fields to update.' });
    }

    const result = await query(
      `UPDATE services SET ${fields.join(', ')} WHERE id = $${p}
       RETURNING id, name, category, duration_minutes, price_min, price_max, is_active`,
      [...params, id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Service not found.' });
    }

    await logAction(req.owner.username, 'owner', 'update_service', result.rows[0].name, null, req.ip);
    res.json({ success: true, service: result.rows[0], message: 'Service updated.' });
  } catch (err) { next(err); }
};

// Toggles is_active — this is how the owner "removes" a service without
// breaking past bookings that reference it via foreign key
const toggleServiceActive = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await query(
      `UPDATE services SET is_active = NOT is_active WHERE id = $1
       RETURNING id, name, is_active`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Service not found.' });
    }
    const svc = result.rows[0];
    await logAction(
      req.owner.username, 'owner',
      svc.is_active ? 'enable_service' : 'disable_service',
      svc.name, null, req.ip
    );
    res.json({
      success: true,
      service: svc,
      message: `"${svc.name}" is now ${svc.is_active ? 'visible' : 'hidden'} to customers.`,
    });
  } catch (err) { next(err); }
};

// Permanently removes a service — only allowed if it has NEVER been booked.
// Services with booking history must be hidden instead (toggleServiceActive),
// since hard-deleting them would orphan/break those past booking records
// (bookings.service_id has no ON DELETE CASCADE, by design — history matters).
const deleteServiceHandler = async (req, res, next) => {
  try {
    const { id } = req.params;

    const svcResult = await query('SELECT name FROM services WHERE id = $1', [id]);
    if (svcResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Service not found.' });
    }
    const name = svcResult.rows[0].name;

    const bookingCount = await query(
      'SELECT COUNT(*) AS total FROM bookings WHERE service_id = $1', [id]
    );
    const total = parseInt(bookingCount.rows[0].total, 10);

    if (total > 0) {
      return res.status(409).json({
        success: false,
        error: `Cannot delete "${name}" — it has ${total} booking${total === 1 ? '' : 's'} in history. Hide it instead to keep those records intact.`,
      });
    }

    await query('DELETE FROM services WHERE id = $1', [id]);
    await logAction(req.owner.username, 'owner', 'delete_service', name, null, req.ip);
    res.json({ success: true, message: `"${name}" deleted permanently.` });
  } catch (err) { next(err); }
};

module.exports = {
  login, logout, getMe,
  changePassword: [validate(changePasswordSchema), changePasswordHandler],
  getStats, getBookings, getTodaySchedule,
  approveBooking,
  rejectBooking: [validate(rejectBookingSchema), rejectBookingHandler],
  completeBooking,
  cancelBooking: [validate(cancelBookingSchema), cancelBookingHandler],
  rescheduleBooking: [validate(rescheduleBookingSchema), rescheduleBookingHandler],
  getRescheduleSlots: getRescheduleSlotsHandler,
  getBlockedSlots,
  blockSlot: [validate(blockSlotSchema), blockSlotHandler],
  unblockSlot,
  addHoliday: [validate(addHolidaySchema), addHolidayHandler],
  getHolidays,
  removeHoliday,
  getServicesAdmin,
  createService: [validate(createServiceSchema), createServiceHandler],
  updateService: [validate(updateServiceSchema), updateServiceHandler],
  toggleServiceActive,
  deleteService: deleteServiceHandler,
};

