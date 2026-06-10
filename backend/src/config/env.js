// env.js — validates required environment variables at startup

const required = ['DATABASE_URL', 'JWT_SECRET', 'OWNER_USERNAME', 'OWNER_PASSWORD_HASH'];

const missing = required.filter((key) => !process.env[key]);
if (missing.length > 0) {
  throw new Error(
    `\n❌ Missing required environment variables:\n   ${missing.join('\n   ')}\n\nCheck your .env file.\n`
  );
}

module.exports = {
  PORT:                   parseInt(process.env.PORT, 10) || 3001,
  NODE_ENV:               process.env.NODE_ENV || 'development',
  DATABASE_URL:           process.env.DATABASE_URL,
  JWT_SECRET:             process.env.JWT_SECRET,
  JWT_EXPIRES_IN:         process.env.JWT_EXPIRES_IN || '8h',
  OWNER_USERNAME:         process.env.OWNER_USERNAME,
  OWNER_PASSWORD_HASH:    process.env.OWNER_PASSWORD_HASH,
  ALLOWED_ORIGINS:        process.env.ALLOWED_ORIGINS || 'http://localhost:3000',

  // Maintainer (Yoseph) — optional, system access disabled if not set
  MAINTAINER_USERNAME:      process.env.MAINTAINER_USERNAME      || null,
  MAINTAINER_PASSWORD_HASH: process.env.MAINTAINER_PASSWORD_HASH || null,

  // Twilio — Phase 4
  TWILIO_ACCOUNT_SID:   process.env.TWILIO_ACCOUNT_SID   || null,
  TWILIO_AUTH_TOKEN:    process.env.TWILIO_AUTH_TOKEN     || null,
  TWILIO_WHATSAPP_FROM: process.env.TWILIO_WHATSAPP_FROM  || null,
  SALON_OWNER_PHONE:    process.env.SALON_OWNER_PHONE     || null,
};
