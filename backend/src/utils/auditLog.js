// auditLog.js — Persistent action logging
// Every sensitive action by owner or maintainer is recorded here
// Never throws — logging failure should never break the main operation

const { query } = require('../config/db');

const logAction = async (actor, actorRole, action, target = null, details = null, ipAddress = null) => {
  try {
    await query(
      `INSERT INTO audit_logs (actor, actor_role, action, target, details, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [actor, actorRole, action, target, details, ipAddress]
    );
  } catch (err) {
    // Never crash the main operation because of a logging failure
    console.error(`[AUDIT LOG ERROR] Failed to log action "${action}" by "${actor}":`, err.message);
  }
};

module.exports = { logAction };
