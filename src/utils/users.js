const ALLOWED_ROLES = Object.freeze(['customer', 'owner', 'admin']);

const normalizeRole = (role) => (ALLOWED_ROLES.includes(role) ? role : 'customer');

/**
 * Convert a BetterAuth MongoDB user document into a safe API response.
 * BetterAuth stores the id as MongoDB's `_id` ObjectId.
 */
const toPublicUser = (user) => ({
  id: user._id ? user._id.toString() : user.id,
  name: user.name || '',
  email: user.email || '',
  image: user.image ?? null,
  photo: user.image ?? null,
  role: normalizeRole(user.role),
  emailVerified: Boolean(user.emailVerified),
  phone: user.phone ?? null,
  address: user.address ?? null,
  createdAt: user.createdAt ?? null,
  updatedAt: user.updatedAt ?? null,
});

module.exports = { ALLOWED_ROLES, normalizeRole, toPublicUser };
