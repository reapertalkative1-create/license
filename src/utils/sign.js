/** Ed25519 signing for Cloudflare Workers. */
const encoder = new TextEncoder();
let cached = null;

function hexBytes(value) {
  const hex = String(value || '').trim().replace(/^0x/i, '');
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2) throw new Error('Private key must be hex');
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
function hex(value) { return [...value].map(x => x.toString(16).padStart(2, '0')).join(''); }
function seedToPkcs8(seed) {
  const prefix = hexBytes('302e020100300506032b657004220420');
  const out = new Uint8Array(prefix.length + seed.length);
  out.set(prefix); out.set(seed, prefix.length); return out;
}
function text(value) { return value ? String(value) : ''; }

export function canonical(data) {
  const limit = data.device_limit == null || data.device_limit === '' ? '' : String(data.device_limit);
  return ['JFP1', text(data.license_key), text(data.machine_id), text(data.expires_at),
    text(data.plan), limit, text(data.issued_at), text(data.nonce)].join('|');
}

async function signingKey(env) {
  const rawValue = String(env.LICENSE_PRIVATE_KEY_PKCS8_HEX || '').trim();
  if (!rawValue) throw new Error('LICENSE_PRIVATE_KEY_PKCS8_HEX is missing');
  if (cached?.value === rawValue) return cached;
  const raw = hexBytes(rawValue);
  const der = raw.length === 32 ? seedToPkcs8(raw) : raw;
  try {
    const key = await crypto.subtle.importKey('pkcs8', der, { name: 'Ed25519' }, false, ['sign']);
    cached = { value: rawValue, key }; return cached;
  } catch (error) {
    throw new Error(`Invalid Ed25519 private key: ${error.message}`);
  }
}

export async function signedLicense(env, license, requestFields, extra = {}) {
  const data = {
    license_key: license.license_key,
    machine_id: requestFields.machine_id,
    expires_at: license.expires_at || null,
    plan: license.plan || '',
    device_limit: license.device_limit ?? '',
    issued_at: Math.floor(Date.now() / 1000),
    nonce: requestFields.nonce || '',
  };
  const { key } = await signingKey(env);
  const signature = await crypto.subtle.sign('Ed25519', key, encoder.encode(canonical(data)));
  return { ...extra, ...data, signature: hex(new Uint8Array(signature)) };
}
