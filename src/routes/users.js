const express = require('express');
const { ObjectId } = require('mongodb');

const { getDB } = require('../config/db');
const { verifyToken, verifyAdmin } = require('../middleware/auth');
const { ALLOWED_ROLES, toPublicUser } = require('../utils/users');

const router = express.Router();

router.get('/me', verifyToken, (req, res) => {
  res.json(req.user);
});

router.get('/', verifyToken, verifyAdmin, async (req, res, next) => {
  try {
    const users = await getDB()
      .collection('user')
      .find({})
      .sort({ createdAt: -1 })
      .toArray();

    res.json(users.map(toPublicUser));
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/role', verifyToken, verifyAdmin, async (req, res, next) => {
  try {
    const role =
      typeof req.body?.role === 'string' ? req.body.role.trim().toLowerCase() : '';

    if (!ALLOWED_ROLES.includes(role)) {
      return res
        .status(400)
        .json({ message: `Role must be one of: ${ALLOWED_ROLES.join(', ')}` });
    }

    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ message: 'Invalid user id' });
    }

    if (req.params.id === req.user.id && role !== 'admin') {
      return res
        .status(400)
        .json({ message: 'You cannot remove your own admin role' });
    }

    const userId = new ObjectId(req.params.id);
    const users = getDB().collection('user');

    const result = await users.updateOne(
      { _id: userId },
      { $set: { role, updatedAt: new Date() } }
    );

    if (result.matchedCount === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    const updatedUser = await users.findOne({ _id: userId });

    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found' });
    }

    return res.json(toPublicUser(updatedUser));
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
