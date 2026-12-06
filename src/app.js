const express = require('express');
const cors = require('cors');

const { connectDB } = require('./config/db');
const usersRouter = require('./routes/users');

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

app.use('/users', usersRouter);

app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.use((err, req, res, next) => {
  console.error(err);

  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON body' });
  }

  if (err.message?.includes('not allowed by CORS')) {
    return res.status(403).json({ message: err.message });
  }

  return res.status(500).json({ message: 'Internal server error' });
});

module.exports = app;
