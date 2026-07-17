// slotService.js — Core slot availability engine
//
// Handles all logic for determining which time slots are available:
//   - Thursday closed
//   - Holiday closed
//   - Existing bookings block slots
//   - Owner-blocked slots (walk-ins)
//   - Last valid start time based on service duration

const { query } = require('../config/db');

// ── CONSTANTS ─────────────────────────────────────────────────
const OPEN_MINUTES  = 11 * 60;       // 11:00 AM = 660 min
const CLOSE_MINUTES = 20 * 60 + 30;  // 8:30 PM  = 1230 min
const BUFFER        = 15;            // 15-min gap between bookings
const INTERVAL      = 30;            // 30-min slots

// Minimum lead time between booking and appointment start — gives the owner
// realistic time to notice the WhatsApp alert, call the customer, and confirm
// before the slot arrives (there's no OTP; every booking is confirmed by phone).
const MIN_LEAD_MINUTES = 120;

// ── TIME UTILITIES ────────────────────────────────────────────

// "11:30" or "11:30:00" → 690 (minutes from midnight)
const timeToMinutes = (t) => {
  const parts = t.split(':').map(Number);
  return parts[0] * 60 + parts[1];
};

// 690 → "11:30"
const minutesToTime = (m) => {
  const h = Math.floor(m / 60);
  const min = m % 60;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
};

// "11:00 AM" / "1:30 PM" / "13:30" → "11:00" / "13:30" / "13:30"
const parseTimeInput = (timeStr) => {
  const str = timeStr.trim();
  if (str.includes('AM') || str.includes('PM')) {
    const [time, period] = str.split(' ');
    let [h, m] = time.split(':').map(Number);
    if (period === 'PM' && h !== 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return minutesToTime(h * 60 + m);
  }
  // Already 24-hour — just return HH:MM
  return str.substring(0, 5);
};

const validateWithinOperatingHours = (startTime24, durationMinutes) => {
  const start = timeToMinutes(startTime24);
  const end = start + durationMinutes + BUFFER;
  if (start % INTERVAL !== 0) {
    return { ok: false, reason: 'Appointments must start on a 30-minute mark (e.g. 11:00, 11:30).' };
  }
  if (start < OPEN_MINUTES || end > CLOSE_MINUTES) {
    return { ok: false, reason: 'That time is outside salon operating hours (11:00 AM – 8:30 PM).' };
  }
  return { ok: true };
};

// "11:00" → "11:00 AM" / "13:30" → "1:30 PM"
const formatDisplay = (timeStr) => {
  const [h, m] = timeStr.split(':').map(Number);
  const period = h >= 12 ? 'PM' : 'AM';
  const displayH = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${displayH}:${String(m).padStart(2, '0')} ${period}`;
};

// Is date string (YYYY-MM-DD) a Thursday?
const isThursday = (dateStr) => new Date(dateStr + 'T00:00:00').getDay() === 4;

// Do two time ranges [s1,e1) and [s2,e2) overlap?
const overlaps = (s1, e1, s2, e2) => s1 < e2 && e1 > s2;

// Current date in IST as YYYY-MM-DD — never use UTC for "today" checks,
// since UTC and IST can disagree on what day it is near midnight IST
const getISTDateStr = () =>
  new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata' }).split(',')[0];

// Current time in IST as minutes-since-midnight (e.g. 7:05 PM → 1145)
const getISTMinutesNow = () => {
  const parts = new Date().toLocaleString('en-GB', {
    timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false,
  }).split(':');
  return parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10);
};

// ── MAIN EXPORT ───────────────────────────────────────────────

const getAvailableSlots = async (date, serviceId, options = {}) => {
  const { excludeBookingId = null, skipLeadTime = false } = options;

  // 1. Thursday check
  if (isThursday(date)) {
    return { open: false, reason: 'Salon is closed every Thursday.', slots: [] };
  }

  // 2. Past date check — always compare against IST "today", not server/UTC date
  const todayIST = getISTDateStr();
  if (date < todayIST) {
    return { open: false, reason: 'Cannot book a date in the past.', slots: [] };
  }

  // 3. Holiday check
  const holiday = await query('SELECT reason FROM holidays WHERE date = $1', [date]);
  if (holiday.rows.length > 0) {
    return { open: false, reason: `Salon closed: ${holiday.rows[0].reason}`, slots: [] };
  }

  // 4. Get service
  const svcResult = await query(
    'SELECT id, name, duration_minutes FROM services WHERE id = $1 AND is_active = true',
    [serviceId]
  );
  if (svcResult.rows.length === 0) throw new Error('Service not found or inactive.');
  const svc = svcResult.rows[0];

  // 5. Generate all theoretically possible slots
  // Last valid start = close - duration - buffer
  const lastStart = CLOSE_MINUTES - svc.duration_minutes - BUFFER;
  const allSlots = [];
  for (let t = OPEN_MINUTES; t <= lastStart; t += INTERVAL) {
    allSlots.push(minutesToTime(t));
  }

  // 6. Fetch taken ranges for this date — exclude the booking being rescheduled
  //    itself, otherwise its own current slot would incorrectly show as taken
  const bookings = await query(
    `SELECT start_time::text, end_time::text FROM bookings
     WHERE appointment_date = $1 AND status IN ('pending','approved','completed')
       ${excludeBookingId ? 'AND id != $2' : ''}`,
    excludeBookingId ? [date, excludeBookingId] : [date]
  );
  const blocked = await query(
    `SELECT start_time::text, end_time::text FROM blocked_slots WHERE date = $1`,
    [date]
  );

  const taken = [
    ...bookings.rows.map(r => ({
      s: timeToMinutes(r.start_time.substring(0, 5)),
      e: timeToMinutes(r.end_time.substring(0, 5)),
    })),
    ...blocked.rows.map(r => ({
      s: timeToMinutes(r.start_time.substring(0, 5)),
      e: timeToMinutes(r.end_time.substring(0, 5)),
    })),
  ];

  // 7. Mark each slot available or not — also block past times (and anything
  //    inside the minimum lead-time window) if booking for today
  const isToday = date === todayIST;
  const nowMinutes = isToday ? getISTMinutesNow() : null;

  const slots = allSlots.map(t => {
    const slotStart = timeToMinutes(t);
    const slotEnd   = slotStart + svc.duration_minutes + BUFFER;
    const leadBuffer = skipLeadTime ? 0 : MIN_LEAD_MINUTES;
    const isPast    = isToday && slotStart <= nowMinutes + leadBuffer;
    const available = !isPast && !taken.some(r => overlaps(slotStart, slotEnd, r.s, r.e));
    return { time: t, display: formatDisplay(t), available };
  });

  return {
    open: true,
    service: { id: svc.id, name: svc.name },
    slots,
  };
};

module.exports = {
  getAvailableSlots, parseTimeInput, minutesToTime, timeToMinutes, isThursday,
  validateWithinOperatingHours,
  BUFFER, MIN_LEAD_MINUTES, OPEN_MINUTES, CLOSE_MINUTES, INTERVAL,
};
