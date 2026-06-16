const rateLimit = require('express-rate-limit');

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 100,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, error: 'Too many requests. Please wait a few minutes.' },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, max: 5,
  standardHeaders: true, legacyHeaders: false,
  skipSuccessfulRequests: true, // only WRONG passwords count — correct logins never trigger this
  message: { success: false, error: 'Too many login attempts. Please wait 15 minutes.' },
});

const bookingLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, max: 10,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, error: 'Too many booking attempts. Please try again later.' },
});

const otpLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, max: 3,
  standardHeaders: true, legacyHeaders: false,
  message: { success: false, error: 'Too many OTP requests. Please wait 30 minutes.' },
});

// Stricter than owner login — 3 attempts per 30 minutes
// Maintainer URL is hidden but we still rate-limit aggressively
const systemLoginLimiter = rateLimit({
  windowMs: 30 * 60 * 1000, max: 3,
  standardHeaders: true, legacyHeaders: false,
  skipSuccessfulRequests: true, // only WRONG passwords count — correct logins never trigger this
  message: { success: false, error: 'Too many system login attempts. Please wait 30 minutes.' },
});

module.exports = { apiLimiter, loginLimiter, bookingLimiter, otpLimiter, systemLoginLimiter };
