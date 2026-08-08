/**
 * src/utils/validation.js
 * Validation helpers
 */

/** Validate email format */
export function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '');
}

/** Chỉ giữ alphanum + khoảng trắng + dấu gạch ngang — max length */
export function sanitizeText(str, maxLen = 200) {
  return String(str || '').trim().slice(0, maxLen);
}

/** Validate plan value */
const VALID_PLANS = ['trial', '30days', '90days', '180days', '365days', 'lifetime'];
export function isValidPlan(plan) {
  return VALID_PLANS.includes(plan);
}

export { VALID_PLANS };

/** Validate status value */
const VALID_STATUSES = ['active', 'disabled', 'expired'];
export function isValidStatus(status) {
  return VALID_STATUSES.includes(status);
}

/** Validate device_limit */
export function isValidDeviceLimit(n) {
  const v = parseInt(n, 10);
  return Number.isInteger(v) && v >= 1 && v <= 100;
}

/** Validate date string YYYY-MM-DD */
export function isValidDate(str) {
  if (!str) return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(str) && !isNaN(Date.parse(str));
}

/** Parse pagination params */
export function parsePagination(url) {
  const page  = Math.max(1, parseInt(url.searchParams.get('page')  || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '20', 10)));
  return { page, limit, offset: (page - 1) * limit };
}

/** Parse sort params */
const ALLOWED_SORT_COLS = ['id', 'license_key', 'customer_name', 'email', 'plan',
  'status', 'created_at', 'expires_at', 'device_limit'];
export function parseSort(url) {
  const sort  = url.searchParams.get('sort') || 'created_at';
  const order = url.searchParams.get('order')?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  const col   = ALLOWED_SORT_COLS.includes(sort) ? sort : 'created_at';
  return { col, order };
}

/** Số ngày cho từng plan */
export function planToDays(plan) {
  const map = { trial: 7, '30days': 30, '90days': 90, '180days': 180, '365days': 365 };
  return map[plan] ?? null; // null = lifetime
}

/** Tính expires_at từ plan */
export function calcExpiresAt(plan, fromDate = null) {
  const days = planToDays(plan);
  if (days === null) return null; // lifetime
  const base = fromDate ? new Date(fromDate) : new Date();
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}
