/**
 * src/routes/auth.js
 * POST /api/login · POST /api/logout
 */

import { loginAdmin, makeAuthCookie, makeClearCookie } from '../services/authService.js';
import { checkLoginRateLimit, recordFailedLogin, clearLoginAttempts, getClientIP }
  from '../middleware/rateLimit.js';
import { unauthorized, badRequest } from '../utils/response.js';

export async function handleLogin(request, env) {
  const ip = getClientIP(request);

  // Rate limit check
  const limited = await checkLoginRateLimit(env.DB, ip);
  if (limited) return limited;

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest('Body JSON không hợp lệ');
  }

  const { username, password } = body;
  if (!username || !password) return badRequest('Thiếu username hoặc password');

  const token = await loginAdmin(username, String(password), env);
  if (!token) {
    await recordFailedLogin(env.DB, ip);
    return unauthorized('Sai username hoặc password');
  }

  await clearLoginAttempts(env.DB, ip);

  const expiryHours = 24;
  return ok({ token }, 'Đăng nhập thành công', {
    'Set-Cookie': makeAuthCookie(token, expiryHours * 3600),
  });
}

export async function handleLogout(_request, _env) {
  return ok(null, 'Đã đăng xuất', {
    'Set-Cookie': makeClearCookie(),
  });
}

// ── OK helper with extra headers ─────────────────────────────────────────
function ok(data, message, extraHeaders = {}) {
  return new Response(JSON.stringify({ ok: true, message, data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  });
}
