// system.js — Maintainer routes (/api/system/*)
// This URL is hidden from the owner — not linked anywhere in the UI

const express = require('express');
const router  = express.Router();
const { systemLoginLimiter } = require('../middleware/rateLimit');
const { verifyMaintainer }   = require('../middleware/authSystem');
const systemController       = require('../controllers/systemController');

// Auth — no JWT needed
router.post('/auth/login',  systemLoginLimiter, systemController.login);
router.post('/auth/logout',                     systemController.logout);
router.get('/auth/me',      verifyMaintainer,   systemController.getMe);

// All routes below require maintainer JWT
router.use(verifyMaintainer);

// Owner account management
router.get('/owner/status',          systemController.getOwnerStatus);
router.post('/owner/reset-password', systemController.resetOwnerPassword);
router.post('/owner/unlock',         systemController.unlockOwnerAccount);

// Audit logs
router.get('/audit-logs', systemController.getAuditLogs);

module.exports = router;
