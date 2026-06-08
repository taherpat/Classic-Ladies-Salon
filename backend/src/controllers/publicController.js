// publicController.js — Phase 1 stubs
// Phase 2 implements: getServices, getAvailableSlots, createBooking, getBookingStatus, cancelBooking
// Phase 4 implements: sendOtp, verifyOtp

const { query } = require('../config/db');

const getServices = async (req, res, next) => {
  try {
    // Phase 2: SELECT id, name, duration_minutes, price_min, price_max, category
    //          FROM services WHERE is_active = true ORDER BY duration_minutes
    res.json({ success: true, message: 'Phase 1 stub — getServices' });
  } catch (err) { next(err); }
};

const getAvailableSlots = async (req, res, next) => {
  try {
    // Phase 2:
    // 1. Check holidays table — return [] if date is closed
    // 2. Check if date is Thursday — return [] (salon closed)
    // 3. Get service duration from DB
    // 4. Generate slots: 11:00 to 20:00 in 30-min steps
    //    Last valid start = 20:30 - duration_minutes - 15 (buffer)
    // 5. Query bookings for that date (status pending/approved) to find taken slots
    // 6. Query blocked_slots for that date
    // 7. Return [{ time: "11:00 AM", available: true }, ...]
    res.json({ success: true, message: 'Phase 1 stub — getAvailableSlots' });
  } catch (err) { next(err); }
};

const sendOtp = async (req, res, next) => {
  try {
    // Phase 4 (Twilio):
    // 1. Validate Indian phone number
    // 2. Generate 6-digit OTP
    // 3. Hash with bcrypt, store in otps table (expires 10 min)
    // 4. Send via Twilio WhatsApp API to whatsapp:+91<phone>
    //    Message: "Your Classic Ladies Salon OTP is: XXXXXX. Valid for 10 minutes."
    res.json({ success: true, message: 'Phase 1 stub — sendOtp' });
  } catch (err) { next(err); }
};

const verifyOtp = async (req, res, next) => {
  try {
    // Phase 4:
    // 1. Fetch latest unused, unexpired OTP for phone
    // 2. bcrypt.compare(submitted_code, stored_hash)
    // 3. Mark as used
    // 4. Return short-lived verified_token JWT (5 min, contains phone)
    res.json({ success: true, message: 'Phase 1 stub — verifyOtp' });
  } catch (err) { next(err); }
};

const createBooking = async (req, res, next) => {
  try {
    // Phase 2 + 4 (inside withTransaction):
    // 1. Verify verified_token JWT, confirm phone matches
    // 2. Re-check slot availability (race condition protection)
    // 3. Get service from DB
    // 4. Calculate end_time = start_time + duration + 15 min buffer
    // 5. Generate booking_ref: 'CLS-' + LPAD(nextval('booking_ref_seq'), 3, '0')
    // 6. INSERT into bookings
    // 7. [Phase 4] WhatsApp to owner: "New booking CLS-XXX — <details>"
    // 8. Return { success: true, booking_ref: 'CLS-001', status: 'pending' }
    res.json({ success: true, message: 'Phase 1 stub — createBooking' });
  } catch (err) { next(err); }
};

const getBookingStatus = async (req, res, next) => {
  try {
    // Phase 2: SELECT booking_ref, status, appointment_date, start_time, service name
    //          WHERE booking_ref = $1
    //          Never return customer_name or phone — privacy
    res.json({ success: true, message: 'Phase 1 stub — getBookingStatus' });
  } catch (err) { next(err); }
};

const cancelBooking = async (req, res, next) => {
  try {
    // Phase 2:
    // 1. Find booking by cancellation_token (UUID — unguessable)
    // 2. Only allow if status is pending or approved
    // 3. UPDATE status = 'cancelled'
    // 4. [Phase 4] WhatsApp owner: "CLS-XXX has been cancelled by the customer"
    res.json({ success: true, message: 'Phase 1 stub — cancelBooking' });
  } catch (err) { next(err); }
};

module.exports = {
  getServices, getAvailableSlots,
  sendOtp, verifyOtp,
  createBooking, getBookingStatus, cancelBooking,
};
