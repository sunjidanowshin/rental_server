const express = require('express');

const { connectDB, getDB } = require('../config/db');
const { verifyToken, verifyAdmin, verifyOwner } = require('../middleware/auth');

const router = express.Router();

const roundMoney = (value) => Math.round((Number(value) || 0) * 100) / 100;

router.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

// Platform-wide metrics for the admin dashboard.
router.get('/admin', verifyToken, verifyAdmin, async (req, res, next) => {
  try {
    const db = getDB();
    const users = db.collection('user');
    const equipment = db.collection('equipment');
    const bookings = db.collection('bookings');
    const payments = db.collection('payments');

    const [
      totalUsers,
      totalEquipment,
      totalBookings,
      pendingApprovals,
      completedRentals,
      revenueRows,
      monthlyBookingStats,
    ] = await Promise.all([
      users.countDocuments({}),
      equipment.countDocuments({}),
      bookings.countDocuments({}),
      equipment.countDocuments({ status: 'pending' }),
      bookings.countDocuments({ bookingStatus: 'completed' }),
      payments
        .aggregate([
          { $match: { status: 'paid' } },
          { $group: { _id: null, total: { $sum: '$amount' } } },
        ])
        .toArray(),
      bookings
        .aggregate([
          {
            $group: {
              _id: {
                $dateToString: { format: '%Y-%m', date: '$createdAt' },
              },
              bookings: { $sum: 1 },
              revenue: {
                $sum: {
                  $cond: [{ $eq: ['$paymentStatus', 'paid'] }, '$totalAmount', 0],
                },
              },
            },
          },
          { $sort: { _id: 1 } },
          { $project: { _id: 0, month: '$_id', bookings: 1, revenue: 1 } },
        ])
        .toArray(),
    ]);

    return res.json({
      totalUsers,
      totalEquipment,
      totalBookings,
      pendingApprovals,
      completedRentals,
      totalRevenue: roundMoney(revenueRows[0]?.total),
      monthlyBookingStats: monthlyBookingStats.map((row) => ({
        month: row.month,
        bookings: row.bookings,
        revenue: roundMoney(row.revenue),
      })),
    });
  } catch (error) {
    return next(error);
  }
});

// Metrics scoped to the current owner's equipment.
router.get('/owner', verifyToken, verifyOwner, async (req, res, next) => {
  try {
    const db = getDB();
    const equipment = db.collection('equipment');
    const bookings = db.collection('bookings');
    const payments = db.collection('payments');

    const [totalListedEquipment, completedRentals, earningsRows, monthlyEarnings] =
      await Promise.all([
        equipment.countDocuments({ ownerId: req.user.id }),
        bookings.countDocuments({
          ownerId: req.user.id,
          bookingStatus: 'completed',
        }),
        payments
          .aggregate([
            { $match: { ownerId: req.user.id, status: 'paid' } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
          ])
          .toArray(),
        payments
          .aggregate([
            { $match: { ownerId: req.user.id, status: 'paid' } },
            {
              $group: {
                _id: {
                  $dateToString: { format: '%Y-%m', date: '$createdAt' },
                },
                earnings: { $sum: '$amount' },
                payments: { $sum: 1 },
              },
            },
            { $sort: { _id: 1 } },
            {
              $project: {
                _id: 0,
                month: '$_id',
                earnings: 1,
                payments: 1,
              },
            },
          ])
          .toArray(),
      ]);

    return res.json({
      totalListedEquipment,
      completedRentals,
      totalEarnings: roundMoney(earningsRows[0]?.total),
      monthlyEarnings: monthlyEarnings.map((row) => ({
        month: row.month,
        earnings: roundMoney(row.earnings),
        payments: row.payments,
      })),
    });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
