const express = require('express');
const { ObjectId } = require('mongodb');

const { connectDB, getDB } = require('../config/db');
const {
  verifyToken,
  verifyTokenOptional,
  verifyOwner,
  verifyAdmin,
} = require('../middleware/auth');
const { HttpError } = require('../utils/httpError');
const {
  BOOKED_BOOKING_FILTER,
  groupBookedRanges,
} = require('../utils/availability');
const {
  ADMIN_STATUSES,
  EQUIPMENT_STATUSES,
  buildEquipmentQuery,
  normalizeStatus,
  parseEquipmentPayload,
  toPublicEquipment,
} = require('../utils/equipment');

const router = express.Router();

const equipment = () => getDB().collection('equipment');
const bookings = () => getDB().collection('bookings');

// Public equipment routes need a database connection on Vercel too,
// where the server never calls app.listen().
router.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

const parseEquipmentId = (id) => {
  if (!ObjectId.isValid(id)) {
    throw new HttpError(400, 'Invalid equipment id');
  }

  return new ObjectId(id);
};

const findEquipment = async (id) => {
  const equipmentId = parseEquipmentId(id);
  const item = await equipment().findOne({ _id: equipmentId });

  if (!item) {
    throw new HttpError(404, 'Equipment not found');
  }

  return item;
};

const assertCanManage = (user, item) => {
  if (user.role !== 'admin' && item.ownerId !== user.id) {
    throw new HttpError(403, 'Only the equipment owner or an admin can perform this action');
  }
};

// Public: six most recently approved items for the home page.
router.get('/featured', async (req, res, next) => {
  try {
    const items = await equipment()
      .find({ status: 'approved' })
      .sort({ createdAt: -1, _id: -1 })
      .limit(6)
      .toArray();

    res.json(items.map(toPublicEquipment));
  } catch (error) {
    next(error);
  }
});

// Public: server-side search, filtering, and sorting for approved equipment.
router.get('/', async (req, res, next) => {
  try {
    const { filter, sort } = buildEquipmentQuery(req.query);

    const items = await equipment().find(filter).sort(sort).toArray();

    res.json(items.map(toPublicEquipment));
  } catch (error) {
    next(error);
  }
});

// Owners list all of their own equipment, including pending and rejected items.
router.get('/my', verifyToken, verifyOwner, async (req, res, next) => {
  try {
    const items = await equipment()
      .find({ ownerId: req.user.id })
      .sort({ createdAt: -1, _id: -1 })
      .toArray();

    res.json(items.map(toPublicEquipment));
  } catch (error) {
    next(error);
  }
});

// Admin view of every equipment item, regardless of approval status.
router.get('/all', verifyToken, verifyAdmin, async (req, res, next) => {
  try {
    const filter = {};

    if (typeof req.query.status === 'string' && req.query.status.trim()) {
      const status = req.query.status.trim().toLowerCase();

      if (!EQUIPMENT_STATUSES.includes(status)) {
        throw new HttpError(
          400,
          `Status must be one of: ${EQUIPMENT_STATUSES.join(', ')}`
        );
      }

      filter.status = status;
    }

    const items = await equipment()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .toArray();

    res.json(items.map(toPublicEquipment));
  } catch (error) {
    next(error);
  }
});

// Public: booked date ranges for paid or confirmed bookings.
router.get('/:id/availability', verifyTokenOptional, async (req, res, next) => {
  try {
    const item = await findEquipment(req.params.id);

    if (item.status !== 'approved') {
      const canView = req.user?.role === 'admin' || req.user?.id === item.ownerId;

      if (!canView) {
        throw new HttpError(404, 'Equipment not found');
      }
    }

    const rows = await bookings()
      .find({
        equipmentId: item._id.toString(),
        ...BOOKED_BOOKING_FILTER,
      })
      .project({ rentalStartDate: 1, rentalEndDate: 1, requiredQuantity: 1 })
      .sort({ rentalStartDate: 1 })
      .toArray();

    res.json({
      equipmentId: item._id.toString(),
      totalQuantity: Number(item.availableQuantity) || 0,
      bookedRanges: groupBookedRanges(rows),
    });
  } catch (error) {
    next(error);
  }
});

// Public for approved items; owners and admins can view other statuses too.
router.get('/:id', verifyTokenOptional, async (req, res, next) => {
  try {
    const item = await findEquipment(req.params.id);

    if (item.status !== 'approved') {
      const canView = req.user?.role === 'admin' || req.user?.id === item.ownerId;

      if (!canView) {
        throw new HttpError(404, 'Equipment not found');
      }
    }

    res.json(toPublicEquipment(item));
  } catch (error) {
    next(error);
  }
});

// Owners add equipment; new items always start as pending.
router.post('/', verifyToken, verifyOwner, async (req, res, next) => {
  try {
    const payload = parseEquipmentPayload(req.body);
    const now = new Date();

    const item = {
      ...payload,
      status: 'pending',
      ownerId: req.user.id,
      ownerName: req.user.name,
      ownerEmail: req.user.email,
      createdAt: now,
      updatedAt: now,
    };

    const result = await equipment().insertOne(item);

    res.status(201).json(toPublicEquipment({ ...item, _id: result.insertedId }));
  } catch (error) {
    next(error);
  }
});

// Admin approval workflow.
router.patch('/:id/status', verifyToken, verifyAdmin, async (req, res, next) => {
  try {
    const item = await findEquipment(req.params.id);
    const status = normalizeStatus(req.body?.status, ADMIN_STATUSES);

    await equipment().updateOne(
      { _id: item._id },
      { $set: { status, updatedAt: new Date() } }
    );

    const updated = await equipment().findOne({ _id: item._id });

    res.json(toPublicEquipment(updated));
  } catch (error) {
    next(error);
  }
});

// Item owner or admin can edit details. Status changes use /:id/status.
router.patch('/:id', verifyToken, async (req, res, next) => {
  try {
    const item = await findEquipment(req.params.id);
    assertCanManage(req.user, item);

    const updates = parseEquipmentPayload(req.body, { partial: true });
    updates.updatedAt = new Date();

    await equipment().updateOne({ _id: item._id }, { $set: updates });

    const updated = await equipment().findOne({ _id: item._id });

    res.json(toPublicEquipment(updated));
  } catch (error) {
    next(error);
  }
});

// Item owner or admin can delete.
router.delete('/:id', verifyToken, async (req, res, next) => {
  try {
    const item = await findEquipment(req.params.id);
    assertCanManage(req.user, item);

    await equipment().deleteOne({ _id: item._id });

    res.json({ message: 'Equipment deleted successfully' });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
