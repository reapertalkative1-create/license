/**
 * src/services/authService.js
 * Xác thực admin: JWT + PBKDF2 password
 */

import { signJWT, verifyJWT, hashPassword, verifyPassword } from '../utils/crypto.js';

/** Đăng nhập: kiểm tra username + password, trả về JWT nếu hợp lệ */
export async function loginAdmin(username, password, env) {
  const adminUser = env.ADMIN_USER || 'admin';
  if (username !== adminUser) return null;

  const stored = env.ADMIN_PASSWORD_HASH;
  if (!stored) {
    console.error('ADMIN_PASSWORD_HASH secret chưa được set');
    return null;
  }

  const ok = await verifyPassword(password, stored);

  console.log("Username:", username);
  console.log("Hash exists:", !!stored);
  console.log("Hash length:", stored?.length);
  console.log("Hash format:", stored?.startsWith("pbkdf2:sha256:100000:"));
  console.log("Verify result:", ok);

  if (!ok) return null;

  const expiryHours = parseInt(
    (await env.DB.prepare("SELECT value FROM settings WHERE key='jwt_expiry_hours'").first())?.value || '24',
    10
  );
  const token = await signJWT({ sub: username, role: 'admin' }, env.JWT_SECRET, expiryHours);
  return token;
}

/** Xác minh JWT từ cookie, trả về payload hoặc null */
export async function verifyAdminToken(token, env) {
  if (!token || !env.JWT_SECRET) return null;
  const payload = await verifyJWT(token, env.JWT_SECRET);
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

/** Lấy JWT từ cookie header */
export function extractTokenFromCookie(request) {
  const cookie = request.headers.get('Cookie') || '';
  const match  = cookie.match(/(?:^|;\s*)auth_token=([^;]+)/);
  return match ? match[1] : null;
}

/** Tạo Set-Cookie header (HttpOnly, Secure, SameSite=Strict) */
export function makeAuthCookie(token, maxAgeSec = 86400) {
  return `auth_token=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}`;
}

/** Xóa cookie (logout) */
export function makeClearCookie() {
  return 'auth_token=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';
}
