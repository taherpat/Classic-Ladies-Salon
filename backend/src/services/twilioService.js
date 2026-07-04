// twilioService.js — WhatsApp messaging via Twilio
//
// All outbound messages go through here.
// Gracefully logs errors without crashing the main operation.
// During sandbox testing: only verified numbers receive messages.

const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_WHATSAPP_FROM, SALON_OWNER_PHONE } = require('../config/env');

// Lazy-initialize Twilio client — only created when first needed
let _client = null;
const getClient = () => {
  if (!_client) {
    if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN) {
      throw new Error('Twilio credentials not configured in .env');
    }
    _client = require('twilio')(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN);
  }
  return _client;
};

// Format phone for Twilio
// Customer phones stored as 10 digits: 9876543210 → whatsapp:+919876543210
// Owner phone stored with country code: 919890957733 → whatsapp:+919890957733
const toWA = (phone) => {
  const clean = phone.toString().replace(/\D/g, '');
  if (clean.startsWith('91') && clean.length === 12) return `whatsapp:+${clean}`;
  return `whatsapp:+91${clean}`;
};

// Safe send — never throws, always logs
const send = async (to, body) => {
  try {
    const msg = await getClient().messages.create({
      from: TWILIO_WHATSAPP_FROM,
      to:   toWA(to),
      body,
    });
    console.log(`📲 WhatsApp sent to ${to} — SID: ${msg.sid}`);
    return msg.sid;
  } catch (err) {
    console.error(`❌ WhatsApp failed to ${to}:`, err.message);
    return null;
  }
};

// Format date for messages: "2026-06-10" → "10 Jun 2026"
const fmtDate = (dateStr) => {
  // PostgreSQL returns dates as Date objects or YYYY-MM-DD strings
  // Extract the date part directly without timezone conversion
  let datePart;
  if (dateStr instanceof Date) {
    // Get YYYY-MM-DD directly from the object's UTC values to avoid timezone shift
    const y = dateStr.getUTCFullYear();
    const m = String(dateStr.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dateStr.getUTCDate()).padStart(2, '0');
    datePart = `${y}-${m}-${d}`;
  } else {
    datePart = String(dateStr).split('T')[0];
  }
  const d = new Date(datePart + 'T00:00:00+05:30');
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

// Format time: "11:00:00" or "11:00" → "11:00 AM"
const fmtTime = (timeStr) => {
  const t = timeStr.substring(0, 5);
  const [h, m] = t.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const displayH = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${displayH}:${String(m).padStart(2, '0')} ${period}`;
};

// ── MESSAGE TEMPLATES ─────────────────────────────────────────

// 1. OTP to customer
const sendOtpMessage = async (phone, otp) => {
  const body =
    `🌸 *Classic Ladies Salon*\n\n` +
    `Your verification code is: *${otp}*\n\n` +
    `Valid for 10 minutes. Do not share this code with anyone.`;
  return send(phone, body);
};

// 2. New booking alert to owner
const notifyOwnerNewBooking = async (booking) => {
  if (!SALON_OWNER_PHONE) return null;
  const verifyLine = booking.otp_verified
    ? `✅ *Phone verified via OTP*\n`
    : `⚠️ *Not OTP-verified — please call to confirm*\n`;
  const body =
    `📋 *New Booking — ${booking.booking_ref}*\n\n` +
    `👤 *Name:* ${booking.customer_name}\n` +
    `📞 *Phone:* +91 ${booking.customer_phone}\n` +
    `💅 *Service:* ${booking.service_name}\n` +
    `📅 *Date:* ${fmtDate(booking.appointment_date)}\n` +
    `🕐 *Time:* ${fmtTime(booking.start_time)}\n` +
    (booking.notes ? `📝 *Notes:* ${booking.notes}\n` : '') +
    verifyLine +
    `\nOpen the dashboard to approve or reject.`;
  return send(SALON_OWNER_PHONE, body);
};

// 3. Booking confirmed to customer
const notifyCustomerApproved = async (booking) => {
  const body =
    `✅ *Booking Confirmed!*\n\n` +
    `Hi ${booking.customer_name}! Your appointment at Classic Ladies Salon has been confirmed.\n\n` +
    `💅 *Service:* ${booking.service_name}\n` +
    `📅 *Date:* ${fmtDate(booking.appointment_date)}\n` +
    `🕐 *Time:* ${fmtTime(booking.start_time)}\n` +
    `🔖 *Ref:* ${booking.booking_ref}\n\n` +
    `📍 Anusaya Enclave, Shop No. 22, Jagtap Chowk, Wanawadi, Pune\n` +
    `🗺️ https://maps.app.goo.gl/ta6CFBktAC5Kzzm69\n\n` +
    `See you soon! 🌸`;
  return send(booking.customer_phone, body);
};

// 4. Booking rejected to customer
const notifyCustomerRejected = async (booking) => {
  const body =
    `ℹ️ *Booking Update — ${booking.booking_ref}*\n\n` +
    `Hi ${booking.customer_name}! Unfortunately we couldn't confirm your appointment.\n\n` +
    (booking.rejection_reason ? `*Reason:* ${booking.rejection_reason}\n\n` : '') +
    `Please call us to reschedule:\n📞 +91 98235 96712\n\n` +
    `We apologise for the inconvenience. 🙏`;
  return send(booking.customer_phone, body);
};

// 5. Customer cancelled — notify owner
const notifyOwnerCancellation = async (booking) => {
  if (!SALON_OWNER_PHONE) return null;
  const body =
    `❌ *Booking Cancelled*\n\n` +
    `${booking.booking_ref} — ${booking.customer_name} has cancelled their appointment.\n\n` +
    `💅 *Service:* ${booking.service_name}\n` +
    `📅 *Date:* ${fmtDate(booking.appointment_date)}\n` +
    `🕐 *Time:* ${fmtTime(booking.start_time)}\n\n` +
    `The slot is now available.`;
  return send(SALON_OWNER_PHONE, body);
};

// 5b. Owner cancelled on the customer's behalf (e.g. customer called in to cancel)
const notifyCustomerCancelled = async (booking) => {
  const body =
    `❌ *Booking Cancelled — ${booking.booking_ref}*\n\n` +
    `Hi ${booking.customer_name}, your appointment has been cancelled as requested.\n\n` +
    `💅 *Service:* ${booking.service_name}\n` +
    `📅 *Date:* ${fmtDate(booking.appointment_date)}\n` +
    `🕐 *Time:* ${fmtTime(booking.start_time)}\n\n` +
    `Call us anytime to book again: 📞 +91 98235 96712`;
  return send(booking.customer_phone, body);
};

// 5c. Owner rescheduled a booking (e.g. customer called in to change the time)
const notifyCustomerRescheduled = async (booking) => {
  const body =
    `🔄 *Booking Rescheduled — ${booking.booking_ref}*\n\n` +
    `Hi ${booking.customer_name}! Your appointment has been moved to:\n\n` +
    `💅 *Service:* ${booking.service_name}\n` +
    `📅 *New Date:* ${fmtDate(booking.appointment_date)}\n` +
    `🕐 *New Time:* ${fmtTime(booking.start_time)}\n\n` +
    `See you then! 🌸`;
  return send(booking.customer_phone, body);
};

// 6. 24-hour reminder to customer
const sendAppointmentReminder = async (booking) => {
  const body =
    `⏰ *Appointment Reminder*\n\n` +
    `Hi ${booking.customer_name}! This is a reminder for your appointment tomorrow.\n\n` +
    `💅 *Service:* ${booking.service_name}\n` +
    `📅 *Date:* ${fmtDate(booking.appointment_date)}\n` +
    `🕐 *Time:* ${fmtTime(booking.start_time)}\n` +
    `📍 Classic Ladies Salon, Wanawadi, Pune\n\n` +
    `See you tomorrow! 🌸\n` +
    `To cancel, please call: 📞 +91 98235 96712`;
  return send(booking.customer_phone, body);
};

module.exports = {
  sendOtpMessage,
  notifyOwnerNewBooking,
  notifyCustomerApproved,
  notifyCustomerRejected,
  notifyOwnerCancellation,
  notifyCustomerCancelled,
  notifyCustomerRescheduled,
  sendAppointmentReminder,
};
