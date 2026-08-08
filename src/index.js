/**
 * src/index.js
 * Cloudflare Worker — main entry point & router
 */

import { handleLogin, handleLogout }                  from './routes/auth.js';
import { getLicenses, createLicense, getLicense,
         updateLicense, deleteLicense, renewLicense,
         toggleDisable, resetDevice }                  from './routes/licenses.js';
import { getDashboard }                                from './routes/dashboard.js';
import { getLogs }                                     from './routes/logs.js';
import { getDevices, deleteDevice }                    from './routes/devices.js';
import { handleVerify, handleActivate }                from './routes/verify.js';
import { verifyAdminToken, extractTokenFromCookie }    from './services/authService.js';
import { ok, unauthorized, notFound, serverError }     from './utils/response.js';

// ── CORS preflight ────────────────────────────────────────────────────────
function corsHeaders(origin = '*') {
  return {
    'Access-Control-Allow-Origin':  origin,
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Max-Age': '86400',
  };
}

// ── Router ────────────────────────────────────────────────────────────────
export default {
  async fetch(request, env, ctx) {
    const url    = new URL(request.url);
    const path   = url.pathname;
    const method = request.method;

    // Preflight
    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders() });
    }

    try {
      // ── API routes ──────────────────────────────────────────────────
      if (path.startsWith('/api/')) {
        const resp = await route(request, env, ctx, path, method);
        // Add CORS headers to every API response
        const clone = new Response(resp.body, resp);
        Object.entries(corsHeaders()).forEach(([k, v]) => clone.headers.set(k, v));
        return clone;
      }

      // ── Static SPA (Workers Assets) ─────────────────────────────────
      if (env.ASSETS) return env.ASSETS.fetch(request);
      return notFound('Not found');

    } catch (err) {
      console.error('Worker error:', err);
      return serverError('Lỗi máy chủ: ' + err.message);
    }
  },
};

// ── Route table ───────────────────────────────────────────────────────────
async function route(request, env, ctx, path, method) {

  // ── Public ─────────────────────────────────────────────────────────────
  if (path === '/api/login'    && method === 'POST') return handleLogin(request, env);
  if (path === '/api/logout'   && method === 'POST') return handleLogout(request, env);
  if (path === '/api/verify'   && method === 'POST') return handleVerify(request, env);
  if (path === '/api/activate' && method === 'POST') return handleActivate(request, env);

  // Current admin info
  if (path === '/api/me' && method === 'GET') {
    const payload = await verifyAdminToken(extractTokenFromCookie(request), env);
    if (!payload) return unauthorized('Chưa đăng nhập');
    return ok({ username: payload.sub, role: payload.role });
  }

  // ── Dashboard ───────────────────────────────────────────────────────────
  if (path === '/api/dashboard' && method === 'GET') return getDashboard(request, env, ctx);

  // ── Logs ────────────────────────────────────────────────────────────────
  if (path === '/api/logs' && method === 'GET') return getLogs(request, env, ctx);

  // ── Devices ─────────────────────────────────────────────────────────────
  if (path === '/api/devices' && method === 'GET') return getDevices(request, env, ctx);

  const devMatch = path.match(/^\/api\/devices\/(\d+)$/);
  if (devMatch && method === 'DELETE') return deleteDevice(request, env, ctx, devMatch[1]);

  // ── Licenses ─────────────────────────────────────────────────────────────
  if (path === '/api/licenses' && method === 'GET')  return getLicenses(request, env, ctx);
  if (path === '/api/licenses' && method === 'POST') return createLicense(request, env, ctx);

  // /api/licenses/:id
  const licMatch = path.match(/^\/api\/licenses\/(\d+)$/);
  if (licMatch) {
    const id = licMatch[1];
    if (method === 'GET')    return getLicense(request, env, ctx, id);
    if (method === 'PUT')    return updateLicense(request, env, ctx, id);
    if (method === 'DELETE') return deleteLicense(request, env, ctx, id);
  }

  // /api/licenses/:id/action
  const licActionMatch = path.match(/^\/api\/licenses\/(\d+)\/(renew|disable|reset-device)$/);
  if (licActionMatch && method === 'POST') {
    const [, id, action] = licActionMatch;
    if (action === 'renew')        return renewLicense(request, env, ctx, id);
    if (action === 'disable')      return toggleDisable(request, env, ctx, id);
    if (action === 'reset-device') return resetDevice(request, env, ctx, id);
  }

  return notFound('API endpoint không tồn tại');
}
