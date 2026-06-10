// authSystem.js — JWT middleware for maintainer (/api/system/) routes
//
// Uses a different cookie (cls_system_token) and checks role === 'maintainer'
// This is completely separate from the owner auth middleware

const jwt = require('jsonwebtoken');
const { JWT_SECRET } = require('../config/env');

const verifyMaintainer = (req, res, next) => {
  const token = req.cookies?.cls_system_token;

  if (!token) {
    return res.status(401).json({ success: false, error: 'System access required.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    // Must have maintainer role — owner tokens are rejected here
    if (decoded.role !== 'maintainer') {
      return res.status(403).json({ success: false, error: 'Forbidden — maintainer access only.' });
    }

    req.maintainer = decoded;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return res.status(401).json({ success: false, error: 'Session expired. Please log in again.' });
    }
    return res.status(401).json({ success: false, error: 'Invalid session.' });
  }
};

module.exports = { verifyMaintainer };
