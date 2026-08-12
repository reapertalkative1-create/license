import { ok, badRequest, notFound, forbidden, serverError } from '../utils/response.js';
import { getLicenseByKey, countDevicesByLicenseId, upsertDevice, insertLog } from '../database/queries.js';
import { isLicenseActive } from '../services/licenseService.js';
import { getClientIP } from '../middleware/rateLimit.js';
import { signedLicense } from '../utils/sign.js';

const country = request => request.headers.get('CF-IPCountry') || '';
const normalize = raw => {
  const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length === 20 ? clean.match(/.{5}/g).join('-') : String(raw || '').trim().toUpperCase();
};
async function bodyOf(request) { try { return await request.json(); } catch { return null; } }
function required(body, activate = false) {
  if (!body?.license_key?.trim()) return 'Missing license_key';
  if (!body?.machine_id?.trim()) return 'Missing machine_id';
  if (activate && !body?.nonce?.trim()) return 'Missing nonce';
  return '';
}
function errorForLicense(license) {
  if (!license) return 'not_found';
  if (license.status === 'disabled') return 'disabled';
  if (!isLicenseActive(license)) return 'expired';
  return '';
}
async function signedResponse(env, license, body, extra) {
  try {
    const data = await signedLicense(env, license, body, extra);
    return ok(data, 'License valid');
  } catch (error) {
    console.error('LICENSE_SIGNING_FAILED', error.message);
    return serverError('License signing is not configured correctly');
  }
}

export async function handleVerify(request, env) {
  const body = await bodyOf(request);
  const missing = required(body);
  if (missing) return badRequest(missing);
  const key = normalize(body.license_key);
  const ip = getClientIP(request), cc = country(request);
  const license = await getLicenseByKey(env.DB, key);
  const state = errorForLicense(license);
  if (state === 'not_found') return notFound('License key invalid');
  if (state === 'disabled') return forbidden('License disabled');
  if (state === 'expired') return forbidden(`License expired on ${license.expires_at}`);

  const rows = (await env.DB.prepare('SELECT * FROM devices WHERE license_id = ?').bind(license.id).all()).results || [];
  const existing = rows.some(row => row.machine_id === body.machine_id);
  if (!existing && rows.length >= Number(license.device_limit || 1)) return forbidden(`Device limit ${license.device_limit} reached`);
  await upsertDevice(env.DB, license.id, body.machine_id, { ip, country: cc, app_version: body.app_version || '' });
  await insertLog(env.DB, { licenseId: license.id, licenseKey: key, machineId: body.machine_id, action: 'verify', result: 'success', ip, country: cc, appVersion: body.app_version || '' });
  return signedResponse(env, { ...license, license_key: key }, body, { valid: true, customer_name: license.customer_name, email: license.email });
}

export async function handleActivate(request, env) {
  const body = await bodyOf(request);
  const missing = required(body, true);
  if (missing) return badRequest(missing);
  const key = normalize(body.license_key);
  const ip = getClientIP(request), cc = country(request);
  const license = await getLicenseByKey(env.DB, key);
  const state = errorForLicense(license);
  if (state === 'not_found') return notFound('License key invalid');
  if (state === 'disabled') return forbidden('License disabled');
  if (state === 'expired') return forbidden(`License expired on ${license.expires_at}`);

  const count = await countDevicesByLicenseId(env.DB, license.id);
  const existing = await env.DB.prepare('SELECT id FROM devices WHERE license_id = ? AND machine_id = ?').bind(license.id, body.machine_id).first();
  if (!existing && count >= Number(license.device_limit || 1)) return forbidden(`Device limit ${license.device_limit} reached`);
  await upsertDevice(env.DB, license.id, body.machine_id, { hostname: body.hostname || '', os_info: body.os_info || '', app_version: body.app_version || '', ip, country: cc });
  await insertLog(env.DB, { licenseId: license.id, licenseKey: key, machineId: body.machine_id, action: 'activate', result: 'success', ip, country: cc, appVersion: body.app_version || '' });
  return signedResponse(env, { ...license, license_key: key }, body, { activated: true, valid: true, customer_name: license.customer_name });
}
