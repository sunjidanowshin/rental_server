const { ObjectId } = require('mongodb');

const { connectDB, getDB } = require('../config/db');
const { verifyAuthToken } = require('../config/betterAuth');
const { normalizeRole, toPublicUser } = require('../utils/users');

const getBearerToken = (req) => {
  const header = req.headers.authorization;

  if (!header || !header.toLowerCase().startsWith('bearer ')) {
    return null;
  }

  return header.slice(7).trim() || null;
};

/**
 * Verify the BetterAuth JWT from the Authorization header, then load the
 * current user from MongoDB so role changes take effect immediately.
 */
const verifyToken = async (req, res, next) => {
  const token = getBearerToken(req);

  if (!token) {
    return res
      .status(401)
      .json({ message: 'A Bearer token is required in the Authorization header' });
  }

  try {
    await connectDB();
  } catch (error) {
    return next(error);
  }

  try {
    const payload = await verifyAuthToken(token);

    if (typeof payload.sub !== 'string' || !ObjectId.isValid(payload.sub)) {
      return res.status(401).json({ message: 'Invalid or expired token' });
    }

    const user = await getDB()
      .collection('user')
      .findOne({ _id: new ObjectId(payload.sub) });

    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    req.user = toPublicUser(user);
    req.auth = payload;

    return next();
  } catch (error) {
    if (error.code === 'AUTH_CONFIG_MISSING') {
      return next(error);
    }

    console.error('JWT verification failed:', error.message);
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

/**
 * Attach req.user when a token is present, but allow anonymous requests.
 * Used by public detail routes that show extra data to owners/admins.
 */
const verifyTokenOptional = (req, res, next) => {
  if (!req.headers.authorization) {
    return next();
  }

  return verifyToken(req, res, next);
};

const requireRole = (role) => (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required' });
  }

  if (normalizeRole(req.user.role) !== role) {
    return res.status(403).json({ message: `Access denied. ${role} role required.` });
  }

  return next();
};

// "Renter" is the assignment's name for the customer role.
const verifyRenter = requireRole('customer');
const verifyOwner = requireRole('owner');
const verifyAdmin = requireRole('admin');

module.exports = {
  verifyToken,
  verifyTokenOptional,
  verifyRenter,
  verifyOwner,
  verifyAdmin,
  requireRole,
};
