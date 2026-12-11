const express = require('express');
const { ObjectId } = require('mongodb');

const { connectDB, getDB } = require('../config/db');
const { getStripe, getStripeCurrency } = require('../config/stripe');
const { verifyToken, verifyRenter, verifyOwner, verifyAdmin } = require('../middleware/auth');
const { createBooking } = require('../services/bookings');
const { HttpError } = require('../utils/httpError');
const { toPublicBooking } = require('../utils/booking');

const router = express.Router();

const bookings = () => getDB().collection('bookings');
const payments = () => getDB().collection('payments');

const getClientUrl = () => {
  const configured = (process.env.CLIENT_URL || '')
    .split(',')[0]
    .trim()
    .replace(/\/+$/, '');

  return configured || 'http://localhost:3000';
};

let paymentIndexPromise = null;
const ensurePaymentIndex = async () => {
  if (!paymentIndexPromise) {
    paymentIndexPromise = payments()
      .createIndex({ stripeSessionId: 1 }, { unique: true })
      .catch((error) => {
        paymentIndexPromise = null;
        throw error;
      });
  }

  return paymentIndexPromise;
};

const getPaymentIntentId = (session) => {
  if (typeof session.payment_intent === 'string') {
    return session.payment_intent;
  }

  return session.payment_intent?.id || null;
};

// Every booking route is protected and needs the database connection.
router.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

// Create a booking for the current customer. Payment is collected later.
router.post('/', verifyToken, verifyRenter, async (req, res, next) => {
  try {
    const booking = await createBooking(req.body, req.user);

    return res.status(201).json(toPublicBooking(booking));
  } catch (error) {
    return next(error);
  }
});

// Create a pending booking and a Stripe Checkout session for it.
router.post('/checkout', verifyToken, verifyRenter, async (req, res, next) => {
  try {
    const stripe = getStripe();
    const currency = getStripeCurrency();
    const booking = await createBooking(req.body, req.user);
    const clientUrl = getClientUrl();
    const rentalStart = booking.rentalStartDate.toISOString().slice(0, 10);
    const rentalEnd = booking.rentalEndDate.toISOString().slice(0, 10);

    let session;

    try {
      session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer_email: booking.customerEmail,
        client_reference_id: booking._id.toString(),
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency,
              unit_amount: Math.round(booking.totalAmount * 100),
              product_data: {
                name: booking.equipmentName,
                description: `${rentalStart} to ${rentalEnd} · ${booking.rentalDays} day(s) · Qty ${booking.requiredQuantity}`,
              },
            },
          },
        ],
        metadata: {
          bookingId: booking._id.toString(),
          equipmentId: booking.equipmentId,
          customerId: booking.customerId,
        },
        success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${clientUrl}/payment/cancel?booking_id=${booking._id.toString()}`,
      });
    } catch (error) {
      // Do not keep an unpaid booking holding inventory if Stripe fails.
      await bookings().deleteOne({ _id: booking._id });
      throw new HttpError(
        Number.isInteger(error?.statusCode) ? error.statusCode : 502,
        error?.message || 'Stripe could not create the checkout session'
      );
    }

    await bookings().updateOne(
      { _id: booking._id },
      { $set: { stripeSessionId: session.id, updatedAt: new Date() } }
    );

    return res.status(201).json({
      message: 'Checkout session created',
      booking: toPublicBooking({ ...booking, stripeSessionId: session.id }),
      sessionId: session.id,
      url: session.url,
      checkoutUrl: session.url,
    });
  } catch (error) {
    return next(error);
  }
});

// Confirm a completed Stripe Checkout session from the success page.
router.get('/confirm', verifyToken, verifyRenter, async (req, res, next) => {
  try {
    const sessionId =
      typeof req.query.session_id === 'string' ? req.query.session_id.trim() : '';

    if (!sessionId) {
      throw new HttpError(400, 'session_id is required');
    }

    const stripe = getStripe();
    let session;

    try {
      session = await stripe.checkout.sessions.retrieve(sessionId);
    } catch (error) {
      throw new HttpError(400, 'Unable to verify the Stripe checkout session');
    }

    if (session.payment_status !== 'paid') {
      throw new HttpError(400, 'Payment has not been completed');
    }

    const bookingId = session.metadata?.bookingId || session.client_reference_id;

    if (!bookingId || !ObjectId.isValid(bookingId)) {
      throw new HttpError(400, 'Stripe session is missing a valid booking id');
    }

    const booking = await bookings().findOne({ _id: new ObjectId(bookingId) });

    if (!booking) {
      throw new HttpError(404, 'Booking not found');
    }

    if (booking.customerId !== req.user.id) {
      throw new HttpError(403, 'You cannot confirm this booking');
    }

    const now = new Date();
    const amount =
      typeof session.amount_total === 'number'
        ? session.amount_total / 100
        : booking.totalAmount;
    const currency = session.currency || getStripeCurrency();
    const paymentIntentId = getPaymentIntentId(session);

    await bookings().updateOne(
      { _id: booking._id },
      {
        $set: {
          paymentStatus: 'paid',
          bookingStatus: 'confirmed',
          stripeSessionId: session.id,
          stripePaymentIntentId: paymentIntentId,
          paidAt: now,
          updatedAt: now,
        },
      }
    );

    await ensurePaymentIndex();
    await payments().updateOne(
      { stripeSessionId: session.id },
      {
        $setOnInsert: {
          bookingId: booking._id.toString(),
          customerId: booking.customerId,
          customerName: booking.customerName,
          customerEmail: booking.customerEmail,
          ownerId: booking.ownerId,
          equipmentId: booking.equipmentId,
          equipmentName: booking.equipmentName,
          amount,
          currency,
          provider: 'stripe',
          status: 'paid',
          stripeSessionId: session.id,
          stripePaymentIntentId: paymentIntentId,
          createdAt: now,
        },
        $set: { updatedAt: now },
      },
      { upsert: true }
    );

    const updated = await bookings().findOne({ _id: booking._id });

    return res.json(toPublicBooking(updated));
  } catch (error) {
    return next(error);
  }
});

// Current customer's bookings.
router.get('/my', verifyToken, verifyRenter, async (req, res, next) => {
  try {
    const rows = await bookings()
      .find({ customerId: req.user.id })
      .sort({ createdAt: -1 })
      .toArray();

    return res.json(rows.map(toPublicBooking));
  } catch (error) {
    return next(error);
  }
});

// Bookings for equipment owned by the current owner.
router.get('/owner', verifyToken, verifyOwner, async (req, res, next) => {
  try {
    const rows = await bookings()
      .find({ ownerId: req.user.id })
      .sort({ createdAt: -1 })
      .toArray();

    return res.json(rows.map(toPublicBooking));
  } catch (error) {
    return next(error);
  }
});

// Admin view of every booking.
router.get('/', verifyToken, verifyAdmin, async (req, res, next) => {
  try {
    const rows = await bookings().find({}).sort({ createdAt: -1 }).toArray();

    return res.json(rows.map(toPublicBooking));
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
