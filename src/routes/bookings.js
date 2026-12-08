const express = require('express');
const { ObjectId } = require('mongodb');

const { connectDB, getDB } = require('../config/db');
const { verifyToken, verifyRenter, verifyOwner, verifyAdmin } = require('../middleware/auth');
const { HttpError } = require('../utils/httpError');
const {
  RESERVING_BOOKING_STATUSES,
  calculateRentalDays,
  calculateTotal,
  parseBookingPayload,
  toPublicBooking,
} = require('../utils/booking');

const router = express.Router();

const bookings = () => getDB().collection('bookings');
const equipment = () => getDB().collection('equipment');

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
    const payload = parseBookingPayload(req.body);

    if (!ObjectId.isValid(payload.equipmentId)) {
      throw new HttpError(400, 'Invalid equipment id');
    }

    const item = await equipment().findOne({
      _id: new ObjectId(payload.equipmentId),
      status: 'approved',
    });

    if (!item) {
      throw new HttpError(404, 'Equipment not found');
    }

    const availableQuantity = Number(item.availableQuantity) || 0;

    if (payload.requiredQuantity > availableQuantity) {
      throw new HttpError(
        400,
        `Only ${availableQuantity} item(s) of this equipment are available`
      );
    }

    // Do not double-book the same equipment for overlapping dates.
    const reserved = await bookings()
      .aggregate([
        {
          $match: {
            equipmentId: payload.equipmentId,
            bookingStatus: { $in: RESERVING_BOOKING_STATUSES },
            rentalStartDate: { $lt: payload.rentalEndDate },
            rentalEndDate: { $gt: payload.rentalStartDate },
          },
        },
        { $group: { _id: null, total: { $sum: '$requiredQuantity' } } },
      ])
      .toArray();

    const reservedQuantity = reserved[0]?.total || 0;

    if (reservedQuantity + payload.requiredQuantity > availableQuantity) {
      throw new HttpError(400, 'Equipment is not available for the selected dates');
    }

    const rentalDays = calculateRentalDays(payload.rentalStartDate, payload.rentalEndDate);
    const totalAmount = calculateTotal(
      item.rentalPrice,
      item.rentalType,
      rentalDays,
      payload.requiredQuantity
    );

    const now = new Date();
    const booking = {
      customerId: req.user.id,
      customerName: req.user.name,
      customerEmail: req.user.email,
      ownerId: item.ownerId,
      ownerName: item.ownerName,
      ownerEmail: item.ownerEmail,
      equipmentId: item._id.toString(),
      equipmentName: item.name,
      equipmentImage: item.image,
      equipmentCategory: item.category,
      rentalPrice: item.rentalPrice,
      rentalType: item.rentalType,
      rentalStartDate: payload.rentalStartDate,
      rentalEndDate: payload.rentalEndDate,
      rentalDays,
      requiredQuantity: payload.requiredQuantity,
      contactNumber: payload.contactNumber,
      deliveryAddress: payload.deliveryAddress,
      additionalNotes: payload.additionalNotes,
      totalAmount,
      paymentStatus: 'pending',
      bookingStatus: 'pending',
      createdAt: now,
      updatedAt: now,
    };

    const result = await bookings().insertOne(booking);

    return res.status(201).json(
      toPublicBooking({ ...booking, _id: result.insertedId })
    );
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
