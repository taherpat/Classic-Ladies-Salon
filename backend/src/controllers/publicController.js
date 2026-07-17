// publicController.js — Phase 4: real OTP flow + WhatsApp notifications

const jwt    = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { query, withTransaction } = require('../config/db');
const { getAvailableSlots, parseTimeInput, timeToMinutes, validateWithinOperatingHours, BUFFER, MIN_LEAD_MINUTES } = require('../services/slotService');
const { validate } = require('../middleware/validate');
const { asyncHandler } = require('../utils/asyncHandler');
const { createBookingSchema, sendOtpSchema, verifyOtpSchema } = require('../schemas/index');
const { sendOtpMessage, notifyOwnerNewBooking } = require('../services/twilioService');
const { JWT_SECRET } = require('../config/env');

const OTP_EXPIRY_MINUTES = 10;

// ── GET /api/public/services ──────────────────────────────────
const getServices = asyncHandler(async (req, res) => {
  const result = await query(
    `SELECT id, name, category FROM services
     WHERE is_active = true
     ORDER BY category, duration_minutes`
  );
  res.json({ success: true, services: result.rows });
});

// ── GET /api/public/slots ─────────────────────────────────────
// NOT wrapped in asyncHandler — the catch block does real work (maps a
// specific error message to a 404), not just boilerplate forwarding.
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
// Generates a 6-digit OTP, hashes it, stores in DB, sends via WhatsApp
const sendOtpHandler = asyncHandler(async (req, res) => {
  const { phone } = req.validatedBody;

  // Generate 6-digit OTP
  const otp = Math.floor(100000 + Math.random() * 900000).toString();

  // Hash before storing — never store plaintext OTPs
  const otpHash = await bcrypt.hash(otp, 10); // 10 rounds — faster for OTPs

  // Invalidate any previous unused OTPs for this phone
  await query(
    `UPDATE otps SET used = true WHERE phone = $1 AND used = false`,
    [phone]
  );

  // Store new OTP
  await query(
    `INSERT INTO otps (phone, otp_hash, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '${OTP_EXPIRY_MINUTES} minutes')`,
    [phone, otpHash]
  );

  // Send via Twilio WhatsApp
  const sid = await sendOtpMessage(phone, otp);

  if (!sid) {
    return res.status(500).json({
      success: false,
      error: 'Failed to send OTP. Please try again.',
    });
  }

  res.json({
    success: true,
    message: `OTP sent to WhatsApp number ending in ${phone.slice(-4)}`,
    expires_in: OTP_EXPIRY_MINUTES * 60, // seconds
  });
});

// ── POST /api/public/otp/verify ───────────────────────────────
// Verifies OTP, returns a short-lived verified_token JWT
const verifyOtpHandler = asyncHandler(async (req, res) => {
  const { phone, code } = req.validatedBody;

  // Get latest valid OTP for this phone
  const result = await query(
    `SELECT id, otp_hash FROM otps
     WHERE phone = $1 AND used = false AND expires_at > NOW()
     ORDER BY created_at DESC LIMIT 1`,
    [phone]
  );

  if (result.rows.length === 0) {
    return res.status(400).json({
      success: false,
      error: 'OTP expired or not found. Please request a new one.',
    });
  }

  const { id, otp_hash } = result.rows[0];

  // Verify OTP
  const match = await bcrypt.compare(code, otp_hash);
  if (!match) {
    return res.status(400).json({
      success: false,
      error: 'Incorrect OTP. Please try again.',
    });
  }

  // Mark OTP as used
  await query(`UPDATE otps SET used = true WHERE id = $1`, [id]);

  // Issue short-lived verified_token (10 min)
  // This token proves the phone was OTP-verified before booking
  const verified_token = jwt.sign(
    { phone, purpose: 'otp_verified' },
    JWT_SECRET,
    { expiresIn: '10m' }
  );

  res.json({
    success: true,
    verified_token,
    message: 'Phone verified successfully.',
  });
});

// ── POST /api/public/bookings ─────────────────────────────────
// NOT wrapped in asyncHandler — the catch block special-cases conflict
// errors (409) with a user-facing message, not just boilerplate forwarding.
const createBookingHandler = async (req, res, next) => {
  try {
    const { name, phone, service_id, date, start_time, notes, verified_token } = req.validatedBody;

    // OTP verification is OPTIONAL (v1 launch decision — see README "Known Limitations")
    // WhatsApp OTP only works for numbers that joined the Twilio sandbox, or after
    // WhatsApp Business API approval (Phase 6). Until then, bookings without OTP
    // are accepted as 'pending' and the owner calls the customer to confirm —
    // exactly as originally specified. otp_verified flag tells the owner which
    // bookings were phone-verified vs need a confirmation call.
    let otpVerified = false;

    if (verified_token) {
      try {
        const decoded = jwt.verify(verified_token, JWT_SECRET);
        if (decoded.purpose !== 'otp_verified') throw new Error('Invalid token purpose');
        if (decoded.phone !== phone) {
          return res.status(401).json({ success: false, error: 'Phone number does not match verified number.' });
        }
        otpVerified = true;
      } catch (err) {
        if (err.name === 'TokenExpiredError') {
          return res.status(401).json({ success: false, error: 'OTP session expired. Please verify your phone again or continue without OTP.' });
        }
        return res.status(401).json({ success: false, error: 'Invalid verification token.' });
      }
    }

    // Parse time
    const startTime24 = parseTimeInput(start_time);

    // Server-side guard: reject past dates/times even if frontend was bypassed
    const todayIST = new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' }).split(',')[0];
    if (date < todayIST) {
      return res.status(400).json({ success: false, error: 'Cannot book a date in the past.' });
    }
    if (date === todayIST) {
      const nowParts = new Date().toLocaleString('en-GB', {
        timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
      }).split(':');
      const nowMinutes = parseInt(nowParts[0], 10) * 60 + parseInt(nowParts[1], 10);
      if (timeToMinutes(startTime24) <= nowMinutes + MIN_LEAD_MINUTES) {
        return res.status(400).json({ success: false, error: 'This slot is too close to the current time. Please book at least 2 hours in advance so Priyanka has time to confirm.' });
      }
    }

    // Get service duration
    const svcResult = await query(
      'SELECT id, name, duration_minutes FROM services WHERE id = $1 AND is_active = true',
      [service_id]
    );
    if (svcResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Service not found.' });
    }
    const service = svcResult.rows[0];

    const hoursCheck = validateWithinOperatingHours(startTime24, service.duration_minutes);
    if (!hoursCheck.ok) {
      return res.status(400).json({ success: false, error: hoursCheck.reason });
    }

    // Calculate end_time
    const startMins = timeToMinutes(startTime24);
    const endMins   = startMins + service.duration_minutes + BUFFER;
    const endTime24 = `${String(Math.floor(endMins / 60)).padStart(2,'0')}:${String(endMins % 60).padStart(2,'0')}`;

    // Create booking inside transaction
    const booking = await withTransaction(async (client) => {
      // Race condition check
      const conflict = await client.query(
        `SELECT id FROM bookings
         WHERE appointment_date = $1
           AND status IN ('pending','approved','completed')
           AND start_time < $3::time
           AND end_time   > $2::time`,
        [date, startTime24, endTime24]
      );
      if (conflict.rows.length > 0) {
        throw Object.assign(new Error('This slot was just taken. Please choose another time.'), { status: 409 });
      }

      const blocked = await client.query(
        `SELECT id FROM blocked_slots
         WHERE date = $1 AND start_time < $3::time AND end_time > $2::time`,
        [date, startTime24, endTime24]
      );
      if (blocked.rows.length > 0) {
        throw Object.assign(new Error('This slot is not available.'), { status: 409 });
      }

      const refResult = await client.query(
        `SELECT 'CLS-' || LPAD(nextval('booking_ref_seq')::text, 3, '0') AS ref`
      );
      const bookingRef = refResult.rows[0].ref;

      const insertResult = await client.query(
        `INSERT INTO bookings
           (booking_ref, customer_name, customer_phone, service_id,
            appointment_date, start_time, end_time, status, notes, otp_verified)
         VALUES ($1,$2,$3,$4,$5,$6::time,$7::time,'pending',$8,$9)
         RETURNING id, booking_ref, status, appointment_date, start_time`,
        [bookingRef, name.trim(), phone, service_id, date, startTime24, endTime24, notes || '', otpVerified]
      );

      return {
        ...insertResult.rows[0],
        customer_name:  name.trim(),
        customer_phone: phone,
        service_name:   service.name,
        otp_verified:   otpVerified,
      };
    });

    // Notify owner via WhatsApp
    await notifyOwnerNewBooking(booking);

    res.status(201).json({
      success: true,
      booking_ref: booking.booking_ref,
      status:      booking.status,
      message:     `Booking created! Reference: ${booking.booking_ref}`,
    });
  } catch (err) {
    if (err.status === 409) {
      return res.status(409).json({ success: false, error: err.message });
    }
    next(err);
  }
};

// ── GET /api/public/bookings/status/:ref?phone=XXXXXXXXXX ────
// Requires the phone number used at booking time, not just the reference —
// refs are sequential (CLS-001, CLS-002...) so ref-alone lookup would let
// anyone enumerate other customers' service/date/time by incrementing it.
const getBookingStatus = asyncHandler(async (req, res) => {
  const { ref } = req.params;
  const { phone } = req.query;
  if (!phone || !/^\d{10}$/.test(phone)) {
    return res.status(400).json({ success: false, error: 'Please provide the 10-digit phone number used for this booking.' });
  }
  const result = await query(
    `SELECT b.booking_ref, b.status, b.appointment_date,
            b.start_time::text, b.rejection_reason,
            s.name AS service_name
     FROM bookings b JOIN services s ON b.service_id = s.id
     WHERE b.booking_ref = $1 AND b.customer_phone = $2`,
    [ref.toUpperCase(), phone]
  );
  if (result.rows.length === 0) {
    // Same generic message whether the ref doesn't exist or the phone doesn't
    // match — never hint at which, to avoid leaking which refs are real
    return res.status(404).json({ success: false, error: 'No booking found with that reference and phone number.' });
  }
  const b = result.rows[0];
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
});

// ── POST /api/public/bookings/cancel/:token ───────────────────
const cancelBooking = asyncHandler(async (req, res) => {
  const { token } = req.params;
  const result = await query(
    `SELECT b.id, b.booking_ref, b.status, b.customer_name, b.customer_phone,
            b.appointment_date, b.start_time::text, s.name AS service_name
     FROM bookings b JOIN services s ON b.service_id = s.id
     WHERE b.cancellation_token = $1`,
    [token]
  );
  if (result.rows.length === 0) {
    return res.status(404).json({ success: false, error: 'Cancellation link is invalid.' });
  }
  const booking = result.rows[0];
  if (!['pending','approved'].includes(booking.status)) {
    return res.status(400).json({
      success: false,
      error: `Booking cannot be cancelled — current status is '${booking.status}'.`,
    });
  }
  await query(`UPDATE bookings SET status = 'cancelled' WHERE id = $1`, [booking.id]);

  // Notify owner
  const { notifyOwnerCancellation } = require('../services/twilioService');
  await notifyOwnerCancellation(booking);

  res.json({ success: true, message: `Booking ${booking.booking_ref} cancelled.` });
});

module.exports = {
  getServices,
  getAvailableSlots: getAvailableSlotsHandler,
  sendOtp:    [validate(sendOtpSchema),   sendOtpHandler],
  verifyOtp:  [validate(verifyOtpSchema), verifyOtpHandler],
  createBooking: [validate(createBookingSchema), createBookingHandler],
  getBookingStatus,
  cancelBooking,
};
