const express = require('express');
const router  = express.Router();
const { apiLimiter }  = require('../middleware/rateLimit');
const publicRoutes    = require('./public');
const adminRoutes     = require('./admin');
const systemRoutes    = require('./system');

router.use(apiLimiter);

// Customer routes
router.use('/public', publicRoutes);

// Owner dashboard routes
router.use('/admin', adminRoutes);

// Maintainer system routes — hidden URL
router.use('/system', systemRoutes);

module.exports = router;
