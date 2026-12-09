const express = require('express');
const { ObjectId } = require('mongodb');

const { getDB } = require('../config/db');
const { verifyToken, verifyAdmin } = require('../middleware/auth');
const { HttpError } = require('../utils/httpError');
const { ALLOWED_ROLES, toPublicUser } = require('../utils/users');

const router = express.Router();

const readOptionalString = (value, label, { min = 0, max = 255 } = {}) => {
  if (typeof value !== 'string') {
    throw new HttpError(400, `${label} must be a string`);
  }

  const trimmed = value.trim();

  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max} characters`);
  }

  return trimmed;
};

const readPhoto = (value) => {
  if (value === null) {
    return null;
  }

  const raw = readOptionalString(value, 'Photo', { max: 1000 });

  if (!raw) {
    return null;
  }

  let url;

  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, 'Photo must be a valid URL');
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new HttpError(400, 'Photo must use http or https');
  }

  return url.toString();
};

router.get('/me', verifyToken, (req, res) => {
  res.json(req.user);
});

router.patch('/me', verifyToken, async (req, res, next) => {
  try {
    const body = req.body;

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return res.status(400).json({ message: 'Request body must be a JSON object' });
    }

    const updates = {};

    if (body.name !== undefined) {
      updates.name = readOptionalString(body.name, 'Name', { min: 2, max: 100 });
    }

    const photoValue =
      body.photo !== undefined ? body.photo : body.image;

    if (photoValue !== undefined) {
      updates.image = readPhoto(photoValue);
    }

    if (body.phone !== undefined) {
      updates.phone = readOptionalString(body.phone, 'Phone', { max: 30 });
    }

    if (body.address !== undefined) {
      updates.address = readOptionalString(body.address, 'Address', { max: 500 });
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: 'Provide at least one of: name, photo, phone, address',
      });
    }

    const userId = new ObjectId(req.user.id);
    const users = getDB().collection('user');

    updates.updatedAt = new Date();

    const result = await users.updateOne({ _id: userId }, { $set: updates });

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
