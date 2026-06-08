const express = require('express');
const router = express.Router();
const { apiLimiter } = require('../middleware/rateLimit');
const publicRoutes = require('./public');
const adminRoutes = require('./admin');

router.use(apiLimiter);
router.use('/public', publicRoutes);
router.use('/admin', adminRoutes);

module.exports = router;
