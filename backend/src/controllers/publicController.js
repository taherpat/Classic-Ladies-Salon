// publicController.js — Phase 2: fully implemented
// OTP endpoints remain stubs (Phase 4 — Twilio)

const { query, withTransaction } = require('../config/db');
const { getAvailableSlots, parseTimeInput, timeToMinutes, BUFFER } = require('../services/slotService');
const { validate } = require('../middleware/validate');
const { createBookingSchema, sendOtpSchema, verifyOtpSchema } = require('../schemas/index');

// ── GET /api/public/services ──────────────────────────────────
// Returns all active services — name and category only
// Duration and pricing are intentionally excluded (internal use only)
const getServices = async (req, res, next) => {
  try {
    const result = await query(
      `SELECT id, name, category
       FROM services
       WHERE is_active = true
       ORDER BY category, duration_minutes`
    );
    res.json({ success: true, services: result.rows });
  } catch (err) { next(err); }
};

// ── GET /api/public/slots?date=YYYY-MM-DD&service_id=N ────────
const getAvailableSlotsHandler = async (req, res, next) => {
  try {
    const { date, service_id } = req.query;

    if (!date || !service_id) {
      return res.status(400).json({ success: false, error: 'date and service_id are required.' });
    }

    const serviceId = parseInt(service_id, 10);
    if (isNaN(serviceId)) {
      return res.status(400).json({ success: false, error: 'service_id must be a number.' });
    }

    const result = await getAvailableSlots(date, serviceId);
    res.json({ success: true, ...result });
  } catch (err) {
    if (err.message === 'Service not found or inactive.') {
      return res.status(404).json({ success: false, error: err.message });
    }
    next(err);
  }
};

// ── POST /api/public/otp/send ─────────────────────────────────
// Phase 4 — Twilio WhatsApp OTP
const sendOtp = async (req, res, next) => {
  try {
    res.json({ success: true, message: 'OTP integration coming in Phase 4 (Twilio).' });
  } catch (err) { next(err); }
};

// ── POST /api/public/otp/verify ───────────────────────────────
// Phase 4 — Twilio WhatsApp OTP
const verifyOtp = async (req, res, next) => {
  try {
    // Phase 4: verify real OTP, return verified_token JWT
    // For now: return a stub token so booking flow works end-to-end
    res.json({ success: true, verified_token: 'phase2-stub-token', message: 'OTP bypass — Phase 4 will enforce this.' });
  } catch (err) { next(err); }
};

// ── POST /api/public/bookings ─────────────────────────────────
const createBooking = async (req, res, next) => {
  try {
    const { name, phone, service_id, date, start_time, notes } = req.validatedBody;

    // Parse start_time — accept "11:00 AM" or "11:00" format
    const startTime24 = parseTimeInput(start_time);

    // Get service duration (needed to calculate end_time)
    const svcResult = await query(
      'SELECT id, name, duration_minutes FROM services WHERE id = $1 AND is_active = true',
      [service_id]
    );
    if (svcResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Service not found.' });
    }
    const service = svcResult.rows[0];

    // Calculate end_time = start + duration + buffer
    const startMins = timeToMinutes(startTime24);
    const endMins   = startMins + service.duration_minutes + BUFFER;
    const endTime24 = `${String(Math.floor(endMins / 60)).padStart(2,'0')}:${String(endMins % 60).padStart(2,'0')}`;

    // Re-check availability inside transaction (prevents double-booking race condition)
    // If two customers submit at the same time, the second one will be caught here
    const booking = await withTransaction(async (client) => {

      // Lock check: any booking that overlaps our desired slot?
      const conflict = await client.query(
        `SELECT id FROM bookings
         WHERE appointment_date = $1
           AND status IN ('pending','approved')
           AND start_time < $3::time
           AND end_time   > $2::time`,
        [date, startTime24, endTime24]
      );
      if (conflict.rows.length > 0) {
        throw Object.assign(new Error('This slot was just taken. Please choose another time.'), { status: 409 });
      }

      // Check blocked slots
      const blocked = await client.query(
        `SELECT id FROM blocked_slots
         WHERE date = $1
           AND start_time < $3::time
           AND end_time   > $2::time`,
        [date, startTime24, endTime24]
      );
      if (blocked.rows.length > 0) {
        throw Object.assign(new Error('This slot is not available.'), { status: 409 });
      }

      // Generate booking reference: CLS-001, CLS-002 ...
      const refResult = await client.query(
        `SELECT 'CLS-' || LPAD(nextval('booking_ref_seq')::text, 3, '0') AS ref`
      );
      const bookingRef = refResult.rows[0].ref;

      // Insert booking
      const insertResult = await client.query(
        `INSERT INTO bookings
           (booking_ref, customer_name, customer_phone, service_id,
            appointment_date, start_time, end_time, status, notes, otp_verified)
         VALUES ($1,$2,$3,$4,$5,$6::time,$7::time,'pending',$8,false)
         RETURNING id, booking_ref, status, appointment_date, start_time, end_time`,
        [bookingRef, name.trim(), phone, service_id, date, startTime24, endTime24, notes || '']
      );

      return insertResult.rows[0];
    });

    res.status(201).json({
      success: true,
      booking_ref: booking.booking_ref,
      status: booking.status,
      appointment_date: booking.appointment_date,
      start_time: booking.start_time,
      message: `Booking created! Reference: ${booking.booking_ref}`,
    });

  } catch (err) {
    if (err.status === 409) {
      return res.status(409).json({ success: false, error: err.message });
    }
    next(err);
  }
};

// ── GET /api/public/bookings/status/:ref ─────────────────────
// Customer checks their booking status — minimal info only
const getBookingStatus = async (req, res, next) => {
  try {
    const { ref } = req.params;

    const result = await query(
      `SELECT b.booking_ref, b.status, b.appointment_date,
              b.start_time::text, b.rejection_reason,
              s.name AS service_name
       FROM bookings b
       JOIN services s ON b.service_id = s.id
       WHERE b.booking_ref = $1`,
      [ref.toUpperCase()]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Booking not found.' });
    }

    const b = result.rows[0];
    // Never return customer_name or customer_phone — privacy
    res.json({
      success: true,
      booking: {
        booking_ref:      b.booking_ref,
        status:           b.status,
        service:          b.service_name,
        appointment_date: b.appointment_date,
        start_time:       b.start_time.substring(0, 5),
        rejection_reason: b.status === 'rejected' ? b.rejection_reason : undefined,
      },
    });
  } catch (err) { next(err); }
};

// ── POST /api/public/bookings/cancel/:token ───────────────────
// Customer self-cancels via the UUID token sent in their WhatsApp confirmation
const cancelBooking = async (req, res, next) => {
  try {
    const { token } = req.params;

    const result = await query(
      `SELECT id, booking_ref, status, customer_name FROM bookings
       WHERE cancellation_token = $1`,
      [token]
    );

    if (result.rows.length === 0) {
      // Generic 404 — don't reveal whether the token exists
      return res.status(404).json({ success: false, error: 'Cancellation link is invalid or expired.' });
    }

    const booking = result.rows[0];

    if (!['pending', 'approved'].includes(booking.status)) {
      return res.status(400).json({
        success: false,
        error: `Booking cannot be cancelled — current status is '${booking.status}'.`,
      });
    }

    await query(
      `UPDATE bookings SET status = 'cancelled' WHERE id = $1`,
      [booking.id]
    );

    // Phase 4: notify owner via WhatsApp

    res.json({
      success: true,
      message: `Booking ${booking.booking_ref} has been cancelled.`,
    });
  } catch (err) { next(err); }
};

module.exports = {
  getServices,
  getAvailableSlots: getAvailableSlotsHandler,
  sendOtp,
  verifyOtp,
  createBooking: [validate(createBookingSchema), createBooking],
  getBookingStatus,
  cancelBooking,
};
