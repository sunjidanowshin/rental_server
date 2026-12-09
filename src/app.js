const express = require('express');
const cors = require('cors');

const { connectDB } = require('./config/db');
const analyticsRouter = require('./routes/analytics');
const bookingsRouter = require('./routes/bookings');
const equipmentRouter = require('./routes/equipment');
const favoritesRouter = require('./routes/favorites');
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
app.use('/equipment', equipmentRouter);
app.use('/favorites', favoritesRouter);
app.use('/bookings', bookingsRouter);
app.use('/analytics', analyticsRouter);

app.use((req, res) => {
  res.status(404).json({ message: 'Route not found' });
});

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Invalid JSON body' });
  }

  if (err.message?.includes('not allowed by CORS')) {
    return res.status(403).json({ message: err.message });
  }

  if (err.expose && Number.isInteger(err.statusCode)) {
    return res.status(err.statusCode).json({ message: err.message });
  }

  console.error(err);
  return res.status(500).json({ message: 'Internal server error' });
});

module.exports = app;
