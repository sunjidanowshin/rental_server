const { ObjectId } = require('mongodb');

const { getDB } = require('../config/db');
const { HttpError } = require('../utils/httpError');
const {
  RESERVING_BOOKING_STATUSES,
  calculateRentalDays,
  calculateTotal,
  parseBookingPayload,
} = require('../utils/booking');

/**
 * Validate a booking request, check availability, calculate the total, and
 * insert the pending booking. Used by both the direct booking route and the
 * Stripe checkout route so both apply identical rules.
 */
const createBooking = async (body, customer) => {
  const payload = parseBookingPayload(body);

  if (!ObjectId.isValid(payload.equipmentId)) {
    throw new HttpError(400, 'Invalid equipment id');
  }

  const db = getDB();
  const equipment = db.collection('equipment');
  const item = await equipment.findOne({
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
  const reserved = await db
    .collection('bookings')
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
    customerId: customer.id,
    customerName: customer.name,
    customerEmail: customer.email,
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

  const result = await db.collection('bookings').insertOne(booking);

  return { ...booking, _id: result.insertedId };
};

module.exports = { createBooking };
