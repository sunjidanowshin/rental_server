const { HttpError } = require('./httpError');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const RESERVING_BOOKING_STATUSES = Object.freeze(['pending', 'confirmed', 'active']);

const readString = (value, label, { min = 1, max = 255, optional = false } = {}) => {
  if (value === undefined || value === null) {
    if (optional) {
      return '';
    }

    throw new HttpError(400, `${label} is required`);
  }

  if (typeof value !== 'string') {
    throw new HttpError(400, `${label} must be a string`);
  }

  const trimmed = value.trim();

  if (optional && trimmed === '') {
    return '';
  }

  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max} characters`);
  }

  return trimmed;
};

const readPositiveInteger = (value, label) => {
  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isInteger(number) || number < 1) {
    throw new HttpError(400, `${label} must be a whole number greater than 0`);
  }

  return number;
};

const readDate = (value, label) => {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new HttpError(400, `${label} must be a valid date`);
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, `${label} must be a valid date`);
  }

  return date;
};

const parseBookingPayload = (body) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }

  const rentalStartDate = readDate(body.rentalStartDate, 'Rental start date');
  const rentalEndDate = readDate(body.rentalEndDate, 'Rental end date');

  if (rentalEndDate < rentalStartDate) {
    throw new HttpError(400, 'Rental end date must be on or after the start date');
  }

  return {
    equipmentId: readString(body.equipmentId, 'Equipment id', { max: 100 }),
    rentalStartDate,
    rentalEndDate,
    requiredQuantity: readPositiveInteger(body.requiredQuantity, 'Required quantity'),
    contactNumber: readString(body.contactNumber, 'Contact number', { min: 5, max: 30 }),
    deliveryAddress: readString(body.deliveryAddress, 'Delivery address', { min: 5, max: 500 }),
    additionalNotes: readString(body.additionalNotes, 'Additional notes', {
      max: 1000,
      optional: true,
    }),
  };
};

/**
 * Rent is charged per started day, week, or month, depending on the listing.
 * A same-day booking still counts as one day.
 */
const calculateRentalDays = (rentalStartDate, rentalEndDate) =>
  Math.max(1, Math.ceil((rentalEndDate.getTime() - rentalStartDate.getTime()) / MS_PER_DAY));

const calculateRentalUnits = (rentalDays, rentalType) => {
  if (rentalType === 'daily') {
    return rentalDays;
  }

  if (rentalType === 'weekly') {
    return Math.ceil(rentalDays / 7);
  }

  if (rentalType === 'monthly') {
    return Math.ceil(rentalDays / 30);
  }

  throw new HttpError(400, `Unsupported rental type: ${rentalType}`);
};

const calculateTotal = (rentalPrice, rentalType, rentalDays, requiredQuantity) => {
  const units = calculateRentalUnits(rentalDays, rentalType);
  const total = Number(rentalPrice) * units * requiredQuantity;

  return Math.round(total * 100) / 100;
};

const toPublicBooking = (booking) => ({
  id: booking._id ? booking._id.toString() : booking.id,
  customerId: booking.customerId,
  customerName: booking.customerName,
  customerEmail: booking.customerEmail,
  ownerId: booking.ownerId,
  ownerName: booking.ownerName,
  ownerEmail: booking.ownerEmail,
  equipmentId: booking.equipmentId,
  equipmentName: booking.equipmentName,
  equipmentImage: booking.equipmentImage,
  equipmentCategory: booking.equipmentCategory,
  rentalPrice: booking.rentalPrice,
  rentalType: booking.rentalType,
  rentalStartDate: booking.rentalStartDate,
  rentalEndDate: booking.rentalEndDate,
  rentalDays: booking.rentalDays,
  requiredQuantity: booking.requiredQuantity,
  contactNumber: booking.contactNumber,
  deliveryAddress: booking.deliveryAddress,
  additionalNotes: booking.additionalNotes,
  totalAmount: booking.totalAmount,
  paymentStatus: booking.paymentStatus,
  bookingStatus: booking.bookingStatus,
  createdAt: booking.createdAt,
  updatedAt: booking.updatedAt,
});

module.exports = {
  RESERVING_BOOKING_STATUSES,
  calculateRentalDays,
  calculateRentalUnits,
  calculateTotal,
  parseBookingPayload,
  toPublicBooking,
};
