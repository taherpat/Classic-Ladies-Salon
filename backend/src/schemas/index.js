const { z } = require('zod');

// ── PUBLIC ─────────────────────────────────────────────────────
const createBookingSchema = z.object({
  name:            z.string().min(2).max(100).trim(),
  phone:           z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
  service_id:      z.number({ invalid_type_error: 'service_id must be a number' }).int().positive(),
  date:            z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  start_time:      z.string().min(4),
  notes:           z.string().max(500).optional().default(''),
  verified_token:  z.string().optional(), // OTP verified token from /otp/verify
});

const sendOtpSchema = z.object({
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
});

const verifyOtpSchema = z.object({
  phone: z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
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

const changePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password:     z.string().min(8),
  confirm_password: z.string().min(1),
});

const resetOwnerPasswordSchema = z.object({
  new_password:     z.string().min(8),
  confirm_password: z.string().min(1),
});

// Phase 5 — Service management
const createServiceSchema = z.object({
  name:             z.string().min(2, 'Name must be at least 2 characters').max(100).trim(),
  category:         z.string().min(1, 'Category required').max(50).trim().toLowerCase(),
  duration_minutes: z.number({ invalid_type_error: 'Duration must be a number' }).int().positive(),
  price_min:        z.number().int().nonnegative().optional().default(0),
  price_max:        z.number().int().nonnegative().optional().default(0),
});

// All fields optional — partial update (owner can edit just one field at a time)
const updateServiceSchema = z.object({
  name:             z.string().min(2).max(100).trim().optional(),
  category:         z.string().min(1).max(50).trim().toLowerCase().optional(),
  duration_minutes: z.number().int().positive().optional(),
  price_min:        z.number().int().nonnegative().optional(),
  price_max:        z.number().int().nonnegative().optional(),
});

// Phase 5 — Owner-initiated cancel/reschedule (customer called in to change plans)
const cancelBookingSchema = z.object({
  reason: z.string().max(200).optional().default(''),
});

const rescheduleBookingSchema = z.object({
  date:       z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  start_time: z.string().min(4),
});

module.exports = {
  createBookingSchema,
  sendOtpSchema,
  verifyOtpSchema,
  rejectBookingSchema,
  blockSlotSchema,
  addHolidaySchema,
  changePasswordSchema,
  resetOwnerPasswordSchema,
  createServiceSchema,
  updateServiceSchema,
  cancelBookingSchema,
  rescheduleBookingSchema,
};
