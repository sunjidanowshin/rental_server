const { RESERVING_BOOKING_STATUSES } = require('./booking');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Bookings that still hold stock while a checkout is in progress or a paid
 * rental is running. Pending bookings are included so two customers cannot
 * check out the same unit at the same time.
 */
const RESERVING_BOOKING_FILTER = Object.freeze({
  bookingStatus: { $in: RESERVING_BOOKING_STATUSES },
});

/**
 * Bookings shown by the public availability endpoint: a booking is considered
 * booked once it is paid or has been confirmed.
 */
const BOOKED_BOOKING_FILTER = Object.freeze({
  $or: [
    { paymentStatus: 'paid' },
    { bookingStatus: { $in: ['confirmed', 'active'] } },
  ],
});

const toTime = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();

  return Number.isFinite(time) ? time : null;
};

/**
 * A same-day rental still occupies one day, so a zero-length interval is
 * extended to a full day. This matches calculateRentalDays().
 */
const toBookingInterval = (startDate, endDate) => {
  const start = toTime(startDate);
  const end = toTime(endDate);

  if (start === null || end === null) {
    return null;
  }

  return {
    start,
    end: Math.max(end, start + MS_PER_DAY),
  };
};

/**
 * Highest number of units already reserved on any day of the requested range.
 * Bookings that only partially overlap the request are clipped before the
 * sweep, so non-overlapping bookings are never added together.
 */
const peakReservedQuantity = (bookings, startDate, endDate) => {
  const requested = toBookingInterval(startDate, endDate);

  if (!requested) {
    return 0;
  }

  const events = [];

  for (const booking of bookings) {
    const interval = toBookingInterval(
      booking.rentalStartDate,
      booking.rentalEndDate
    );

    if (!interval) {
      continue;
    }

    const start = Math.max(interval.start, requested.start);
    const end = Math.min(interval.end, requested.end);

    if (start >= end) {
      continue;
    }

    const quantity = Number(booking.requiredQuantity) || 0;

    if (quantity <= 0) {
      continue;
    }

    events.push({ time: start, delta: quantity });
    events.push({ time: end, delta: -quantity });
  }

  // End events run before start events at the same instant so back-to-back
  // rentals are not treated as overlapping.
  events.sort((left, right) => left.time - right.time || left.delta - right.delta);

  let current = 0;
  let peak = 0;

  for (const event of events) {
    current += event.delta;
    peak = Math.max(peak, current);
  }

  return peak;
};

/**
 * Combine bookings with the same start and end date into one row with the
 * total quantity booked for that range.
 */
const groupBookedRanges = (bookings) => {
  const ranges = new Map();

  for (const booking of bookings) {
    const start = toTime(booking.rentalStartDate);
    const end = toTime(booking.rentalEndDate);

    if (start === null || end === null) {
      continue;
    }

    const key = `${start}|${end}`;
    const quantity = Number(booking.requiredQuantity) || 0;
    const existing = ranges.get(key);

    if (existing) {
      existing.quantity += quantity;
      continue;
    }

    ranges.set(key, {
      rentalStartDate: new Date(start).toISOString(),
      rentalEndDate: new Date(end).toISOString(),
      quantity,
    });
  }

  return [...ranges.values()].sort(
    (left, right) =>
      new Date(left.rentalStartDate) - new Date(right.rentalStartDate)
  );
};

module.exports = {
  BOOKED_BOOKING_FILTER,
  RESERVING_BOOKING_FILTER,
  groupBookedRanges,
  peakReservedQuantity,
};
