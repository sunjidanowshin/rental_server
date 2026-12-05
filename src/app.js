const express = require('express');
const cors = require('cors');

const { connectDB } = require('./config/db');

const app = express();

app.disable('x-powered-by');

const configuredOrigins = (process.env.CLIENT_URL || '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/$/, ''))
  .filter(Boolean);

const allowedOrigins = [...new Set(['http://localhost:3000', ...configuredOrigins])];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
  })
);

app.use(express.json());

app.use('/api', async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

app.get('/', (req, res) => {
  res.send('Server running');
});

app.use((err, req, res, next) => {
  console.error(err);

  const status = err.message.includes('not allowed by CORS') ? 403 : 500;

  res.status(status).json({
    message: status === 403 ? err.message : 'Internal server error',
  });
});

module.exports = app;
