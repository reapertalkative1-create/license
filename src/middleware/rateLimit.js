/**
 * src/middleware/rateLimit.js
 * Giới hạn số lần thử đăng nhập theo IP, lưu trong D1
 */

import { tooMany } from '../utils/response.js';

const MAX_ATTEMPTS  = 5;
const WINDOW_MINS   = 15;

/** Kiểm tra & ghi attempt. Trả về Response 429 nếu vượt giới hạn, null nếu OK */
export async function checkLoginRateLimit(db, ip) {
  const windowStart = new Date(Date.now() - WINDOW_MINS * 60_000)
    .toISOString().slice(0, 19).replace('T', ' ');

  // Đếm số lần thử trong window
  const row = await db.prepare(`
    SELECT COUNT(*) AS cnt FROM rate_limits
    WHERE ip = ? AND action = 'login' AND created_at >= ?
  `).bind(ip, windowStart).first();

  if ((row?.cnt ?? 0) >= MAX_ATTEMPTS) {
    return tooMany(`Quá nhiều lần đăng nhập thất bại. Thử lại sau ${WINDOW_MINS} phút.`);
  }
  return null;
}

/** Ghi một attempt thất bại vào DB */
export async function recordFailedLogin(db, ip) {
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  await db.prepare(
    "INSERT INTO rate_limits (ip, action, created_at) VALUES (?, 'login', ?)"
  ).bind(ip, now).run();

  // Dọn record cũ hơn 24h để tránh DB phình to
  const cutoff = new Date(Date.now() - 24 * 60 * 60_000)
    .toISOString().slice(0, 19).replace('T', ' ');
  await db.prepare("DELETE FROM rate_limits WHERE created_at < ?").bind(cutoff).run();
}

/** Xóa attempts sau khi đăng nhập thành công */
export async function clearLoginAttempts(db, ip) {
  await db.prepare(
    "DELETE FROM rate_limits WHERE ip = ? AND action = 'login'"
  ).bind(ip).run();
}

/** Lấy IP từ request (Cloudflare cung cấp qua header) */
export function getClientIP(request) {
  return request.headers.get('CF-Connecting-IP')
      || request.headers.get('X-Forwarded-For')?.split(',')[0].trim()
      || '0.0.0.0';
}
