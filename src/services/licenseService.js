/**
 * src/services/licenseService.js
 * Sinh license key ngẫu nhiên và kiểm tra trạng thái
 */

/** Sinh key ngẫu nhiên dạng XXXX-XXXX-XXXX-XXXX-XXXX */
export function generateLicenseKey() {
  const chars   = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // bỏ I,O,0,1 dễ nhầm
  const segment = () => Array.from({ length: 5 },
    () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return [segment(), segment(), segment(), segment()].join('-');
}

/** Kiểm tra license có còn hiệu lực không */
export function isLicenseActive(license) {
  if (!license)               return false;
  if (license.status === 'disabled') return false;
  if (!license.expires_at)    return true;  // lifetime
  return license.expires_at >= new Date().toISOString().slice(0, 10);
}

/** Trả về trạng thái hiển thị */
export function getLicenseDisplayStatus(license) {
  if (license.status === 'disabled') return 'disabled';
  if (!license.expires_at)    return 'active';
  const today = new Date().toISOString().slice(0, 10);
  if (license.expires_at < today) return 'expired';
  return 'active';
}

/** Số ngày còn lại (null = lifetime, negative = đã hết) */
export function daysRemaining(expiresAt) {
  if (!expiresAt) return null;
  const diff = new Date(expiresAt) - new Date();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

/** Thêm N ngày vào expires_at (hoặc hôm nay nếu đã hết hạn) */
export function extendExpiry(currentExpiry, days) {
  if (!currentExpiry) return null; // lifetime stays lifetime
  const base  = new Date(currentExpiry);
  const today = new Date();
  const from  = base > today ? base : today;
  from.setDate(from.getDate() + days);
  return from.toISOString().slice(0, 10);
}

/** Tạo expires_at từ plan */
export function expiresAtFromPlan(plan) {
  const planDays = { trial: 7, '30days': 30, '90days': 90, '180days': 180, '365days': 365 };
  const days     = planDays[plan];
  if (!days) return null; // lifetime
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
