/**
 * src/middleware/auth.js
 * Bảo vệ các route yêu cầu đăng nhập admin
 */

import { verifyAdminToken, extractTokenFromCookie } from '../services/authService.js';
import { unauthorized } from '../utils/response.js';

/**
 * Wrap một handler function với middleware xác thực.
 * Handler nhận thêm tham số (request, env, ctx, adminPayload).
 */
export function withAuth(handler) {
  // ...extraArgs allows passing URL path params from the router
  return async (request, env, ctx, ...extraArgs) => {
    const token   = extractTokenFromCookie(request);
    const payload = await verifyAdminToken(token, env);
    if (!payload) return unauthorized('Vui lòng đăng nhập');
    return handler(request, env, ctx, payload, ...extraArgs);
  };
}
