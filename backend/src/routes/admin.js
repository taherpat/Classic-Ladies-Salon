const express = require('express');
const router  = express.Router();
const { loginLimiter } = require('../middleware/rateLimit');
const { verifyToken }  = require('../middleware/auth');
const adminController  = require('../controllers/adminController');

// Auth — no JWT needed
router.post('/auth/login',  loginLimiter, adminController.login);
router.post('/auth/logout',              adminController.logout);
router.get('/auth/me',      verifyToken,  adminController.getMe);

// All routes below require valid JWT
router.use(verifyToken);

// Password change (owner must be logged in + know current password)
router.post('/auth/change-password', adminController.changePassword);

// Dashboard
router.get('/stats', adminController.getStats);

// Bookings
router.get('/bookings',                    adminController.getBookings);
router.get('/bookings/today',              adminController.getTodaySchedule);
router.patch('/bookings/:id/approve',      adminController.approveBooking);
router.patch('/bookings/:id/reject',       adminController.rejectBooking);
router.patch('/bookings/:id/complete',     adminController.completeBooking);
router.patch('/bookings/:id/cancel',       adminController.cancelBooking);
router.patch('/bookings/:id/reschedule',   adminController.rescheduleBooking);
router.get('/bookings/:id/reschedule-slots', adminController.getRescheduleSlots);

// Slot blocking
router.get('/blocked-slots',        adminController.getBlockedSlots);
router.post('/blocked-slots',       adminController.blockSlot);
router.delete('/blocked-slots/:id', adminController.unblockSlot);

// Holidays
router.post('/holidays',          adminController.addHoliday);
router.get('/holidays',           adminController.getHolidays);
router.delete('/holidays/:date',  adminController.removeHoliday);

// Services — owner can add/edit/hide services without affecting past bookings
router.get('/services',              adminController.getServicesAdmin);
router.post('/services',             adminController.createService);
router.patch('/services/:id',        adminController.updateService);
router.patch('/services/:id/toggle', adminController.toggleServiceActive);
router.delete('/services/:id',       adminController.deleteService);

module.exports = router;
