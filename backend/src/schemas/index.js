const { z } = require('zod');

// ── PUBLIC ─────────────────────────────────────────────────────

const createBookingSchema = z.object({
  name:       z.string().min(2, 'Name must be at least 2 characters').max(100).trim(),
  phone:      z.string().regex(/^\d{10}$/, 'Phone must be exactly 10 digits'),
  service_id: z.number({ invalid_type_error: 'service_id must be a number' }).int().positive(),
  date:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD format'),
  start_time: z.string().min(4, 'Invalid time'),
  notes:      z.string().max(500).optional().default(''),
});

const sendOtpSchema = z.object({
  phone: z.string().regex(/^\d{10}$/, 'Phone must be exactly 10 digits'),
});

const verifyOtpSchema = z.object({
  phone: z.string().regex(/^\d{10}$/),
  code:  z.string().length(6, 'OTP must be 6 digits'),
});

// ── ADMIN ──────────────────────────────────────────────────────

const rejectBookingSchema = z.object({
  reason: z.string().max(200).optional().default(''),
});

const blockSlotSchema = z.object({
  date:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  start_time: z.string().min(4),
  end_time:   z.string().min(4),
  reason:     z.string().max(100).optional().default('walk-in'),
});

const addHolidaySchema = z.object({
  date:   z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  reason: z.string().min(1).max(100),
});

module.exports = {
  createBookingSchema,
  sendOtpSchema,
  verifyOtpSchema,
  rejectBookingSchema,
  blockSlotSchema,
  addHolidaySchema,
};
