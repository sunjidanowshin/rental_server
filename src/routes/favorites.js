const express = require('express');
const { ObjectId } = require('mongodb');

const { connectDB, getDB } = require('../config/db');
const { verifyToken, verifyRenter } = require('../middleware/auth');
const { HttpError } = require('../utils/httpError');
const { toPublicEquipment } = require('../utils/equipment');

const router = express.Router();

const favorites = () => getDB().collection('favorites');
const equipment = () => getDB().collection('equipment');

const parseEquipmentId = (value) => {
  if (typeof value !== 'string' || !ObjectId.isValid(value)) {
    throw new HttpError(400, 'Invalid equipment id');
  }

  return new ObjectId(value);
};

// Ensure one favorite per customer per equipment item.
let indexPromise = null;
const ensureFavoriteIndex = async () => {
  if (!indexPromise) {
    indexPromise = favorites()
      .createIndex({ userId: 1, equipmentId: 1 }, { unique: true })
      .catch((error) => {
        indexPromise = null;
        throw error;
      });
  }

  return indexPromise;
};

// Every favorites route is customer-only and needs the database connection.
router.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

// Add an approved equipment item to the current customer's favorites.
router.post('/', verifyToken, verifyRenter, async (req, res, next) => {
  try {
    const equipmentId = parseEquipmentId(req.body?.equipmentId);
    const item = await equipment().findOne({ _id: equipmentId, status: 'approved' });

    if (!item) {
      throw new HttpError(404, 'Equipment not found');
    }

    await ensureFavoriteIndex();

    const id = equipmentId.toString();
    const existing = await favorites().findOne({ userId: req.user.id, equipmentId: id });

    if (existing) {
      return res.json({
        message: 'Equipment is already in favorites',
        favoritedAt: existing.createdAt,
        equipment: toPublicEquipment(item),
      });
    }

    const now = new Date();

    try {
      await favorites().insertOne({
        userId: req.user.id,
        equipmentId: id,
        createdAt: now,
      });
    } catch (error) {
      // A concurrent request may have inserted the same favorite.
      if (error.code !== 11000) {
        throw error;
      }
    }

    return res.status(201).json({
      message: 'Equipment added to favorites',
      favoritedAt: now,
      equipment: toPublicEquipment(item),
    });
  } catch (error) {
    return next(error);
  }
});

// List the current customer's favorites with current equipment details.
router.get('/', verifyToken, verifyRenter, async (req, res, next) => {
  try {
    const rows = await favorites()
      .find({ userId: req.user.id })
      .sort({ createdAt: -1 })
      .toArray();

    const ids = rows
      .map((row) => row.equipmentId)
      .filter((id) => ObjectId.isValid(id))
      .map((id) => new ObjectId(id));

    if (ids.length === 0) {
      return res.json([]);
    }

    const items = await equipment().find({ _id: { $in: ids } }).toArray();
    const itemsById = new Map(items.map((item) => [item._id.toString(), item]));

    const result = rows
      .filter((row) => itemsById.has(row.equipmentId))
      .map((row) => ({
        ...toPublicEquipment(itemsById.get(row.equipmentId)),
        favoritedAt: row.createdAt,
      }));

    return res.json(result);
  } catch (error) {
    return next(error);
  }
});

// Remove an equipment item from the current customer's favorites.
router.delete('/:equipmentId', verifyToken, verifyRenter, async (req, res, next) => {
  try {
    const equipmentId = parseEquipmentId(req.params.equipmentId);

    const result = await favorites().deleteOne({
      userId: req.user.id,
      equipmentId: equipmentId.toString(),
    });

    if (result.deletedCount === 0) {
      throw new HttpError(404, 'Favorite not found');
    }

    return res.json({ message: 'Equipment removed from favorites' });
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
