const PROPERTY_STATUSES = [
  'pending',
  'approved',
  'rejected',
  'sold',
  'rented',
  'expired',
  'inactive',
];
const PROPERTY_TYPES = ['house', 'apartment', 'plot', 'commercial', 'farmhouse'];
const PURPOSES = ['sale', 'rent'];

function badRequest(res, message, status = 400) {
  return res.status(status).json({ success: false, message });
}

function str(value, label, { max = 255, required = false } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') {
    if (required) throw httpError(`${label} is required.`);
    return null;
  }
  const s = String(value).trim();
  if (s.length > max) throw httpError(`${label} must be ${max} characters or fewer.`);
  return s;
}

function num(
  value,
  label,
  { min = -Infinity, max = Infinity, required = false, integer = false } = {}
) {
  if (value === undefined || value === null || value === '') {
    if (required) throw httpError(`${label} is required.`);
    return null;
  }
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
    throw httpError(
      `${label} must be ${integer ? 'a whole ' : 'a '}number between ${min} and ${max}.`
    );
  }
  return n;
}

function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw httpError(`${label} must be one of: ${allowed.join(', ')}.`);
  return value;
}

function email(value, label = 'Email') {
  const s = str(value, label, { max: 150, required: true }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
    throw httpError(`${label} is not a valid email address.`);
  return s;
}

function phone(value, label = 'Phone') {
  const s = str(value, label, { max: 20 });
  if (s && !/^[+\d][\d\s\-()]{6,19}$/.test(s))
    throw httpError(`${label} is not a valid phone number.`);
  return s;
}

function httpError(message, statusCode = 400) {
  const e = new Error(message);
  e.statusCode = statusCode;
  return e;
}

function paging(query, defaultLimit = 20, maxLimit = 100) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}

function like(text) {
  return `%${String(text).replace(/[\\%_]/g, (c) => '\\' + c)}%`;
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

module.exports = {
  PROPERTY_STATUSES,
  PROPERTY_TYPES,
  PURPOSES,
  badRequest,
  str,
  num,
  oneOf,
  email,
  phone,
  httpError,
  paging,
  like,
  slugify,
};
