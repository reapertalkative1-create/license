/**
 * src/routes/devices.js
 * GET    /api/devices                   — all devices (admin view)
 * DELETE /api/devices/:id               — remove one device
 */

import { withAuth } from '../middleware/auth.js';
import { ok, notFound } from '../utils/response.js';
import { parsePagination } from '../utils/validation.js';

export const getDevices = withAuth(async (request, env) => {
  const url = new URL(request.url);
  const { limit, offset, page } = parsePagination(url);
  const licenseId = url.searchParams.get('license_id');

  let sql  = `SELECT d.*, l.license_key, l.customer_name, l.email
    FROM devices d
    LEFT JOIN licenses l ON d.license_id = l.id
    WHERE 1=1`;
  const args = [];
  if (licenseId) { sql += ' AND d.license_id = ?'; args.push(parseInt(licenseId, 10)); }
  sql += ' ORDER BY d.last_seen DESC LIMIT ? OFFSET ?';
  args.push(limit, offset);

  let countSql  = 'SELECT COUNT(*) AS total FROM devices WHERE 1=1';
  const countArgs = [];
  if (licenseId) { countSql += ' AND license_id = ?'; countArgs.push(parseInt(licenseId, 10)); }

  const [rows, countRow] = await Promise.all([
    env.DB.prepare(sql).bind(...args).all(),
    env.DB.prepare(countSql).bind(...countArgs).first(),
  ]);

  const total = countRow?.total ?? 0;
  return ok({
    devices: rows.results ?? [],
    total, page, limit,
    pages: Math.ceil(total / limit),
  });
});

export const deleteDevice = withAuth(async (_request, env, _ctx, _admin, deviceId) => {
  const device = await env.DB.prepare(
    'SELECT * FROM devices WHERE id = ?'
  ).bind(parseInt(deviceId, 10)).first();
  if (!device) return notFound('Thiết bị không tồn tại');

  await env.DB.prepare('DELETE FROM devices WHERE id = ?')
    .bind(parseInt(deviceId, 10)).run();
  return ok(null, 'Đã xóa thiết bị');
});
