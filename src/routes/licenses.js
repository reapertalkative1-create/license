/**
 * src/routes/licenses.js
 * GET    /api/licenses
 * POST   /api/licenses
 * GET    /api/licenses/:id
 * PUT    /api/licenses/:id
 * DELETE /api/licenses/:id
 * POST   /api/licenses/:id/renew
 * POST   /api/licenses/:id/disable
 */

import { withAuth } from '../middleware/auth.js';
import { ok, created, badRequest, notFound, conflict, serverError }
  from '../utils/response.js';
import { getLicenseById, getLicenseByKey, listLicenses, countLicenses }
  from '../database/queries.js';
import { generateLicenseKey, expiresAtFromPlan, extendExpiry }
  from '../services/licenseService.js';
import { isValidEmail, isValidPlan, isValidStatus, isValidDeviceLimit,
  parsePagination, parseSort, sanitizeText } from '../utils/validation.js';

// ── GET /api/licenses ────────────────────────────────────────────────────
export const getLicenses = withAuth(async (request, env) => {
  const url     = new URL(request.url);
  const { page, limit, offset } = parsePagination(url);
  const { col, order }          = parseSort(url);
  const filters = {
    status: url.searchParams.get('status') || '',
    plan:   url.searchParams.get('plan')   || '',
    search: url.searchParams.get('q')      || '',
  };

  const [rows, total] = await Promise.all([
    listLicenses(env.DB, { filters, sort: col, order, limit, offset }),
    countLicenses(env.DB, filters),
  ]);

  return ok({ licenses: rows, total, page, limit,
    pages: Math.ceil(total / limit) });
});

// ── POST /api/licenses ───────────────────────────────────────────────────
export const createLicense = withAuth(async (request, env, _ctx, admin) => {
  let body;
  try { body = await request.json(); } catch { return badRequest('JSON không hợp lệ'); }

  const { customer_name, email, plan, device_limit = 1, note = '' } = body;

  // Validation
  const errors = {};
  if (!customer_name?.trim())          errors.customer_name = 'Bắt buộc';
  if (!isValidPlan(plan))              errors.plan          = 'Plan không hợp lệ';
  if (email && !isValidEmail(email))   errors.email         = 'Email không hợp lệ';
  if (!isValidDeviceLimit(device_limit)) errors.device_limit = 'Phải từ 1-100';

  if (Object.keys(errors).length) return badRequest('Dữ liệu không hợp lệ', errors);

  // Sinh key, tránh trùng (retry 3 lần)
  let licenseKey;
  for (let i = 0; i < 3; i++) {
    const candidate = generateLicenseKey();
    const existing  = await getLicenseByKey(env.DB, candidate);
    if (!existing) { licenseKey = candidate; break; }
  }
  if (!licenseKey) return serverError('Không thể sinh key duy nhất');

  const expiresAt = expiresAtFromPlan(plan);
  const now       = new Date().toISOString().slice(0, 19).replace('T', ' ');

  const result = await env.DB.prepare(`
    INSERT INTO licenses
      (license_key, customer_name, email, plan, device_limit, status,
       expires_at, note, created_by, created_at)
    VALUES (?,?,?,?,?,'active',?,?,?,?)
  `).bind(
    licenseKey,
    sanitizeText(customer_name),
    sanitizeText(email),
    plan,
    parseInt(device_limit, 10),
    expiresAt,
    sanitizeText(note, 500),
    admin.sub,
    now
  ).run();

  const newLicense = await getLicenseById(env.DB, result.meta.last_row_id);
  return created(newLicense, 'Tạo license thành công');
});

// ── GET /api/licenses/:id ────────────────────────────────────────────────
export const getLicense = withAuth(async (request, env, _ctx, _admin, id) => {
  const license = await getLicenseById(env.DB, parseInt(id, 10));
  if (!license) return notFound('License không tồn tại');

  const devices = await env.DB.prepare(
    'SELECT * FROM devices WHERE license_id = ? ORDER BY last_seen DESC'
  ).bind(license.id).all();

  return ok({ ...license, devices: devices.results ?? [] });
});

// ── PUT /api/licenses/:id ────────────────────────────────────────────────
export const updateLicense = withAuth(async (request, env, _ctx, _admin, id) => {
  const license = await getLicenseById(env.DB, parseInt(id, 10));
  if (!license) return notFound('License không tồn tại');

  let body;
  try { body = await request.json(); } catch { return badRequest('JSON không hợp lệ'); }

  const allowed   = ['license_key', 'customer_name', 'email', 'plan', 'device_limit', 'status', 'expires_at', 'note'];
  const setClauses = [];
  const args       = [];

  for (const field of allowed) {
    if (!(field in body)) continue;
    const val = body[field];
    if (field === 'license_key') {
      const key = String(val || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{5}(?:-[A-Z0-9]{5}){3}$/.test(key)) return badRequest('License key phải dạng XXXXX-XXXXX-XXXXX-XXXXX');
      const same = await getLicenseByKey(env.DB, key);
      if (same && Number(same.id) !== Number(id)) return conflict('License key đã tồn tại');
      setClauses.push('license_key = ?');
      args.push(key);
      continue;
    }
    if (field === 'customer_name' && !String(val || '').trim()) return badRequest('Tên khách hàng là bắt buộc');
    if (field === 'email'        && val && !isValidEmail(val)) return badRequest('Email không hợp lệ');
    if (field === 'plan'         && !isValidPlan(val)) return badRequest('Plan không hợp lệ');
    if (field === 'status'       && !isValidStatus(val)) return badRequest('Status không hợp lệ');
    if (field === 'device_limit' && !isValidDeviceLimit(val)) return badRequest('Device limit không hợp lệ');
    if (field === 'expires_at'   && val !== null && val !== ''
        && !/^\d{4}-\d{2}-\d{2}$/.test(val)) return badRequest('expires_at phải dạng YYYY-MM-DD hoặc null');
    setClauses.push(`${field} = ?`);
    args.push(field === 'device_limit' ? parseInt(val, 10) : (field === 'customer_name' || field === 'note' ? sanitizeText(val, field === 'note' ? 500 : 200) : (val === '' ? null : val)));
  }

  if (!setClauses.length) return badRequest('Không có field nào để cập nhật');

  args.push(parseInt(id, 10));
  await env.DB.prepare(
    `UPDATE licenses SET ${setClauses.join(', ')} WHERE id = ?`
  ).bind(...args).run();

  const updated = await getLicenseById(env.DB, parseInt(id, 10));
  return ok(updated, 'Cập nhật thành công');
});

// ── DELETE /api/licenses/:id ─────────────────────────────────────────────
export const deleteLicense = withAuth(async (request, env, _ctx, _admin, id) => {
  const license = await getLicenseById(env.DB, parseInt(id, 10));
  if (!license) return notFound('License không tồn tại');

  await env.DB.prepare('DELETE FROM licenses WHERE id = ?').bind(parseInt(id, 10)).run();
  return ok(null, 'Đã xóa license');
});

// ── POST /api/licenses/:id/renew ─────────────────────────────────────────
export const renewLicense = withAuth(async (request, env, _ctx, _admin, id) => {
  const license = await getLicenseById(env.DB, parseInt(id, 10));
  if (!license) return notFound('License không tồn tại');

  let body;
  try { body = await request.json(); } catch { return badRequest('JSON không hợp lệ'); }

  const { days } = body;
  const daysNum  = parseInt(days, 10);
  if (!days || ![30, 60, 90, 180, 365].includes(daysNum) && days !== 'lifetime')
    return badRequest('days phải là: 30 | 60 | 90 | 180 | 365 | lifetime');

  let newExpiry;
  if (days === 'lifetime') {
    newExpiry = null; // null = lifetime
  } else {
    newExpiry = extendExpiry(license.expires_at, daysNum);
  }

  await env.DB.prepare(
    "UPDATE licenses SET expires_at = ?, status = 'active' WHERE id = ?"
  ).bind(newExpiry, parseInt(id, 10)).run();

  const updated = await getLicenseById(env.DB, parseInt(id, 10));
  return ok(updated, `Đã gia hạn ${days === 'lifetime' ? 'Lifetime' : `+${days} ngày`}`);
});

// ── POST /api/licenses/:id/disable ───────────────────────────────────────
export const toggleDisable = withAuth(async (request, env, _ctx, _admin, id) => {
  const license = await getLicenseById(env.DB, parseInt(id, 10));
  if (!license) return notFound('License không tồn tại');

  const newStatus = license.status === 'disabled' ? 'active' : 'disabled';
  await env.DB.prepare(
    'UPDATE licenses SET status = ? WHERE id = ?'
  ).bind(newStatus, parseInt(id, 10)).run();

  const updated = await getLicenseById(env.DB, parseInt(id, 10));
  return ok(updated, newStatus === 'disabled' ? 'Đã vô hiệu hóa' : 'Đã kích hoạt lại');
});

// ── POST /api/licenses/:id/reset-device ──────────────────────────────────
export const resetDevice = withAuth(async (request, env, _ctx, _admin, id) => {
  const license = await getLicenseById(env.DB, parseInt(id, 10));
  if (!license) return notFound('License không tồn tại');

  let machineId;
  try {
    const body = await request.json();
    machineId  = body.machine_id;
  } catch { /* xóa tất cả nếu không có machine_id */ }

  if (machineId) {
    await env.DB.prepare(
      'DELETE FROM devices WHERE license_id = ? AND machine_id = ?'
    ).bind(parseInt(id, 10), machineId).run();
    return ok(null, 'Đã xóa thiết bị');
  } else {
    await env.DB.prepare(
      'DELETE FROM devices WHERE license_id = ?'
    ).bind(parseInt(id, 10)).run();
    return ok(null, 'Đã reset tất cả thiết bị');
  }
});
