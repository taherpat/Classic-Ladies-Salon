const express = require('express');
const router = express.Router();
const { bookingLimiter, otpLimiter } = require('../middleware/rateLimit');
const publicController = require('../controllers/publicController');

// Services
router.get('/services', publicController.getServices);

// Slot availability — ?date=YYYY-MM-DD&service_id=N
router.get('/slots', publicController.getAvailableSlots);

// OTP flow
router.post('/otp/send',   otpLimiter,    publicController.sendOtp);
router.post('/otp/verify',                publicController.verifyOtp);

// Bookings
router.post('/bookings',         bookingLimiter, publicController.createBooking);
router.get('/bookings/status/:ref',             publicController.getBookingStatus);
router.post('/bookings/cancel/:token',          publicController.cancelBooking);

module.exports = router;
