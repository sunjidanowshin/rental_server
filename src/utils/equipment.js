const { HttpError } = require('./httpError');

const EQUIPMENT_CATEGORIES = Object.freeze([
  'Construction Equipment',
  'Photography Equipment',
  'Vehicles & Transportation',
  'Agriculture Equipment',
  'Electronics',
  'Event Equipment',
]);

const RENTAL_TYPES = Object.freeze(['daily', 'weekly', 'monthly']);
const EQUIPMENT_STATUSES = Object.freeze(['pending', 'approved', 'rejected']);
const ADMIN_STATUSES = Object.freeze(['approved', 'rejected']);

const SORT_OPTIONS = Object.freeze({
  recent: { createdAt: -1, _id: -1 },
  newest: { createdAt: -1, _id: -1 },
  price_asc: { rentalPrice: 1, _id: 1 },
  'price-asc': { rentalPrice: 1, _id: 1 },
  price_desc: { rentalPrice: -1, _id: -1 },
  'price-desc': { rentalPrice: -1, _id: -1 },
});

const FIELD_LABELS = Object.freeze({
  name: 'Equipment name',
  description: 'Description',
  category: 'Category',
  location: 'Location',
  rentalPrice: 'Rental price',
  rentalType: 'Rental type',
  availableQuantity: 'Available quantity',
  condition: 'Condition',
  brand: 'Brand',
  model: 'Model',
  image: 'Equipment image',
  terms: 'Rental terms',
});

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const readString = (value, label, { min = 1, max = 255 } = {}) => {
  if (typeof value !== 'string') {
    throw new HttpError(400, `${label} must be a string`);
  }

  const trimmed = value.trim();

  if (trimmed.length < min || trimmed.length > max) {
    throw new HttpError(400, `${label} must be between ${min} and ${max} characters`);
  }

  return trimmed;
};

const readNumber = (value, label, { min = 0, integer = false, exclusiveMin = false } = {}) => {
  const number = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(number)) {
    throw new HttpError(400, `${label} must be a number`);
  }

  if (integer && !Number.isInteger(number)) {
    throw new HttpError(400, `${label} must be a whole number`);
  }

  if (exclusiveMin ? number <= min : number < min) {
    throw new HttpError(
      400,
      `${label} must be ${exclusiveMin ? `greater than ${min}` : `at least ${min}`}`
    );
  }

  return number;
};

const readUrl = (value, label) => {
  const raw = readString(value, label, { max: 1000 });

  let url;

  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, `${label} must be a valid URL`);
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new HttpError(400, `${label} must use http or https`);
  }

  return url.toString();
};

const normalizeCategory = (value) => {
  const normalized = String(value).trim().toLowerCase();
  const category = EQUIPMENT_CATEGORIES.find(
    (candidate) => candidate.toLowerCase() === normalized
  );

  if (!category) {
    throw new HttpError(400, `Category must be one of: ${EQUIPMENT_CATEGORIES.join(', ')}`);
  }

  return category;
};

const normalizeRentalType = (value) => {
  const rentalType = String(value).trim().toLowerCase();

  if (!RENTAL_TYPES.includes(rentalType)) {
    throw new HttpError(400, `Rental type must be one of: ${RENTAL_TYPES.join(', ')}`);
  }

  return rentalType;
};

const normalizeStatus = (value, allowedStatuses = EQUIPMENT_STATUSES) => {
  const status = String(value).trim().toLowerCase();

  if (!allowedStatuses.includes(status)) {
    throw new HttpError(400, `Status must be one of: ${allowedStatuses.join(', ')}`);
  }

  return status;
};

const FIELD_PARSERS = Object.freeze({
  name: (value) => readString(value, FIELD_LABELS.name, { min: 2, max: 120 }),
  description: (value) => readString(value, FIELD_LABELS.description, { min: 10, max: 2000 }),
  category: normalizeCategory,
  location: (value) => readString(value, FIELD_LABELS.location, { min: 2, max: 120 }),
  rentalPrice: (value) =>
    readNumber(value, FIELD_LABELS.rentalPrice, { min: 0, exclusiveMin: true }),
  rentalType: normalizeRentalType,
  availableQuantity: (value) =>
    readNumber(value, FIELD_LABELS.availableQuantity, { min: 0, integer: true }),
  condition: (value) => readString(value, FIELD_LABELS.condition, { max: 50 }),
  brand: (value) => readString(value, FIELD_LABELS.brand, { max: 80 }),
  model: (value) => readString(value, FIELD_LABELS.model, { max: 80 }),
  image: (value) => readUrl(value, FIELD_LABELS.image),
  terms: (value) => readString(value, FIELD_LABELS.terms, { min: 5, max: 2000 }),
});

const parseEquipmentPayload = (body, { partial = false } = {}) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Request body must be a JSON object');
  }

  const payload = {};

  for (const [field, parser] of Object.entries(FIELD_PARSERS)) {
    const provided = Object.prototype.hasOwnProperty.call(body, field);

    if (!provided) {
      if (!partial) {
        throw new HttpError(400, `${FIELD_LABELS[field]} is required`);
      }

      continue;
    }

    payload[field] = parser(body[field]);
  }

  if (partial && Object.keys(payload).length === 0) {
    throw new HttpError(400, 'No valid equipment fields were provided');
  }

  return payload;
};

const readQueryValue = (query, key) => {
  const value = query[key];

  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== 'string') {
    throw new HttpError(400, `${key} must be a single value`);
  }

  return value;
};

const pickQueryValue = (query, ...keys) => {
  for (const key of keys) {
    const value = readQueryValue(query, key);

    if (value !== undefined && value !== '') {
      return value;
    }
  }

  return undefined;
};

const readAvailability = (value) => {
  if (value === 'true' || value === 'available') {
    return true;
  }

  if (value === 'false' || value === 'unavailable') {
    return false;
  }

  throw new HttpError(400, 'available must be true or false');
};

const buildEquipmentQuery = (query) => {
  const filter = { status: 'approved' };

  const search = pickQueryValue(query, 'search', 'q');

  if (search !== undefined) {
    const term = search.trim();

    if (term.length > 100) {
      throw new HttpError(400, 'Search must be 100 characters or fewer');
    }

    if (term) {
      const pattern = escapeRegExp(term);
      filter.$or = [
        { name: { $regex: pattern, $options: 'i' } },
        { location: { $regex: pattern, $options: 'i' } },
        { category: { $regex: pattern, $options: 'i' } },
      ];
    }
  }

  const category = readQueryValue(query, 'category');

  if (category !== undefined && category.trim()) {
    filter.category = normalizeCategory(category);
  }

  const rentalType = readQueryValue(query, 'rentalType');

  if (rentalType !== undefined && rentalType.trim()) {
    filter.rentalType = normalizeRentalType(rentalType);
  }

  const minPriceValue = readQueryValue(query, 'minPrice');
  const maxPriceValue = readQueryValue(query, 'maxPrice');
  const minPrice =
    minPriceValue !== undefined && minPriceValue !== ''
      ? readNumber(minPriceValue, 'Minimum price', { min: 0 })
      : undefined;
  const maxPrice =
    maxPriceValue !== undefined && maxPriceValue !== ''
      ? readNumber(maxPriceValue, 'Maximum price', { min: 0 })
      : undefined;

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new HttpError(400, 'minPrice cannot be greater than maxPrice');
  }

  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.rentalPrice = {};

    if (minPrice !== undefined) {
      filter.rentalPrice.$gte = minPrice;
    }

    if (maxPrice !== undefined) {
      filter.rentalPrice.$lte = maxPrice;
    }
  }

  const availabilityValue = pickQueryValue(query, 'available', 'availability');

  if (availabilityValue !== undefined) {
    filter.availableQuantity = readAvailability(availabilityValue.trim().toLowerCase())
      ? { $gt: 0 }
      : { $lte: 0 };
  }

  const sortValue = readQueryValue(query, 'sort');
  const sortKey = sortValue === undefined || sortValue.trim() === ''
    ? 'recent'
    : sortValue.trim().toLowerCase();
  const sort = SORT_OPTIONS[sortKey];

  if (!sort) {
    throw new HttpError(
      400,
      'Sort must be one of: recent, price_asc, price_desc (aliases: newest, price-asc, price-desc)'
    );
  }

  return { filter, sort };
};

const toPublicEquipment = (item) => ({
  id: item._id ? item._id.toString() : item.id,
  name: item.name,
  description: item.description,
  category: item.category,
  location: item.location,
  rentalPrice: item.rentalPrice,
  rentalType: item.rentalType,
  availableQuantity: item.availableQuantity,
  isAvailable: Number(item.availableQuantity) > 0,
  condition: item.condition,
  brand: item.brand,
  model: item.model,
  image: item.image,
  terms: item.terms,
  status: item.status,
  owner: {
    id: item.ownerId,
    name: item.ownerName,
    email: item.ownerEmail,
  },
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

module.exports = {
  ADMIN_STATUSES,
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_STATUSES,
  RENTAL_TYPES,
  SORT_OPTIONS,
  buildEquipmentQuery,
  normalizeCategory,
  normalizeRentalType,
  normalizeStatus,
  parseEquipmentPayload,
  toPublicEquipment,
};
