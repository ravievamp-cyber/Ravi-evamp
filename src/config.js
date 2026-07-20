'use strict';
const path = require('path');

module.exports = {
  PORT: process.env.PORT || 3000,
  JWT_SECRET: process.env.JWT_SECRET || 'evamp-mobilane-dev-secret-change-me',
  DB_PATH: process.env.DB_PATH || path.join(__dirname, '..', 'data', 'lms.db'),
  // Signups only succeed for emails on the allowlist (seeded team + admins).
  // This keeps unauthorised people out, as required.
  TOKEN_TTL: '7d',
};
