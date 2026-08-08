/**
 * src/routes/verify.js
 * API dành cho desktop app gọi đến:
 *   POST /api/verify    — kiểm tra key có hợp lệ không
 *   POST /api/activate  — kích hoạt key trên thiết bị
 */

import { ok, badRequest, notFound, forbidden, serverError }
  from '../utils/response.js';
import { getLicenseByKey } from '../database/queries.js';
import { countDevicesByLicenseId, upsertDevice, insertLog }
  from '../database/queries.js';
import { isLicenseActive } from '../services/licenseService.js';
import { getClientIP } from '../middleware/rateLimit.js';

/** Lấy country từ Cloudflare header */
function getCountry(request) {
  return request.headers.get('CF-IPCountry') || '';
}

// ── POST /api/verify ─────────────────────────────────────────────────────
export async function handleVerify(request, env) {
  let body;
  try { body = await request.json(); } catch { return badRequest('JSON không hợp lệ'); }

  const { license_key, machine_id, app_version = '' } = body;
  if (!license_key?.trim()) return badRequest('Thiếu license_key');

  const ip      = getClientIP(request);
  const country = getCountry(request);
  const license = await getLicenseByKey(env.DB, license_key.trim().toUpperCase());

  // Không tồn tại
  if (!license) {
    await insertLog(env.DB, {
      licenseId: null, licenseKey: license_key, machineId: machine_id ?? '',
      action: 'verify', result: 'failed', ip, country, appVersion: app_version,
      message: 'Key không tồn tại',
    });
    return notFound('License key không hợp lệ');
  }

  // Bị vô hiệu hóa
  if (license.status === 'disabled') {
    await insertLog(env.DB, {
      licenseId: license.id, licenseKey: license_key, machineId: machine_id ?? '',
      action: 'verify', result: 'disabled', ip, country, appVersion: app_version,
      message: 'License đã bị vô hiệu hóa',
    });
    return forbidden('License đã bị vô hiệu hóa');
  }

  // Hết hạn
  if (!isLicenseActive(license)) {
    await insertLog(env.DB, {
      licenseId: license.id, licenseKey: license_key, machineId: machine_id ?? '',
      action: 'verify', result: 'expired', ip, country, appVersion: app_version,
      message: `Hết hạn ngày ${license.expires_at}`,
    });
    return forbidden(`License đã hết hạn ngày ${license.expires_at}`);
  }

  // Kiểm tra thiết bị (nếu có machine_id)
  if (machine_id) {
    const existingDevices = await env.DB.prepare(
      'SELECT * FROM devices WHERE license_id = ?'
    ).bind(license.id).all();
    const devices   = existingDevices.results ?? [];
    const thisDevice = devices.find(d => d.machine_id === machine_id);

    // Thiết bị chưa được đăng ký và đã đạt giới hạn
    if (!thisDevice && devices.length >= license.device_limit) {
      await insertLog(env.DB, {
        licenseId: license.id, licenseKey: license_key, machineId: machine_id,
        action: 'verify', result: 'device_limit', ip, country, appVersion: app_version,
        message: `Vượt giới hạn thiết bị (${devices.length}/${license.device_limit})`,
      });
      return forbidden(
        `Đã đạt giới hạn ${license.device_limit} thiết bị. ` +
        'Liên hệ admin để reset thiết bị.'
      );
    }

    // Cập nhật last_seen
    await upsertDevice(env.DB, license.id, machine_id, {
      ip, country, app_version,
    });
  }

  await insertLog(env.DB, {
    licenseId: license.id, licenseKey: license_key, machineId: machine_id ?? '',
    action: 'verify', result: 'success', ip, country, appVersion: app_version,
  });

  return ok({
    valid:          true,
    customer_name:  license.customer_name,
    email:          license.email,
    plan:           license.plan,
    expires_at:     license.expires_at,
    device_limit:   license.device_limit,
  }, 'License hợp lệ');
}

// ── POST /api/activate ───────────────────────────────────────────────────
export async function handleActivate(request, env) {
  let body;
  try { body = await request.json(); } catch { return badRequest('JSON không hợp lệ'); }

  const { license_key, machine_id, hostname = '', os_info = '', app_version = '' } = body;
  if (!license_key?.trim()) return badRequest('Thiếu license_key');
  if (!machine_id?.trim())  return badRequest('Thiếu machine_id');

  const ip      = getClientIP(request);
  const country = getCountry(request);
  const license = await getLicenseByKey(env.DB, license_key.trim().toUpperCase());

  if (!license) {
    return notFound('License key không hợp lệ');
  }
  if (license.status === 'disabled') {
    return forbidden('License đã bị vô hiệu hóa');
  }
  if (!isLicenseActive(license)) {
    return forbidden(`License đã hết hạn ngày ${license.expires_at}`);
  }

  // Kiểm tra device limit
  const deviceCount = await countDevicesByLicenseId(env.DB, license.id);
  const existing    = await env.DB.prepare(
    'SELECT id FROM devices WHERE license_id = ? AND machine_id = ?'
  ).bind(license.id, machine_id).first();

  if (!existing && deviceCount >= license.device_limit) {
    await insertLog(env.DB, {
      licenseId: license.id, licenseKey: license_key, machineId: machine_id,
      action: 'activate', result: 'device_limit', ip, country, appVersion: app_version,
      message: `Vượt giới hạn thiết bị`,
    });
    return forbidden(
      `Đã đạt giới hạn ${license.device_limit} thiết bị.`
    );
  }

  await upsertDevice(env.DB, license.id, machine_id, {
    hostname, os_info, app_version, ip, country,
  });

  await insertLog(env.DB, {
    licenseId: license.id, licenseKey: license_key, machineId: machine_id,
    action: 'activate', result: 'success', ip, country, appVersion: app_version,
    message: existing ? 'Tái kích hoạt' : 'Kích hoạt mới',
  });

  return ok({
    activated:      true,
    customer_name:  license.customer_name,
    plan:           license.plan,
    expires_at:     license.expires_at,
    device_limit:   license.device_limit,
  }, 'Kích hoạt thành công');
}
