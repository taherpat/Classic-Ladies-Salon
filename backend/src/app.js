const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const routes = require('./routes/index');
const { ALLOWED_ORIGINS } = require('./config/env');

const app = express();

app.use(helmet());

app.use(cors({
  origin: ALLOWED_ORIGINS.split(',').map((o) => o.trim()),
  credentials: true,
}));

app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Health check — Railway uses this to confirm app is running
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'classic-ladies-salon-api',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api', routes);

// 404
app.use((req, res) => {
  res.status(404).json({ success: false, error: `Route ${req.method} ${req.path} not found` });
});

// Global error handler
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  console.error(`[ERROR] ${err.message}`);
  res.status(err.status || 500).json({
    success: false,
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message,
  });
});

module.exports = app;
