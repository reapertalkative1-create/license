/**
 * src/utils/crypto.js
 * Hàm tiện ích crypto dùng Web Crypto API (Cloudflare Workers native)
 */

const enc = new TextEncoder();
const dec = new TextDecoder();

// ── Password hashing (PBKDF2-SHA256) ─────────────────────────────────────

/** Tạo hash từ plaintext password */
export async function hashPassword(password) {
  const salt       = crypto.getRandomValues(new Uint8Array(16));
  const saltHex    = bytesToHex(salt);
  const iterations = 100_000;
  const keyMat     = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits       = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMat, 256
  );
  const hashHex = bytesToHex(new Uint8Array(bits));
  return `pbkdf2:sha256:${iterations}:${saltHex}:${hashHex}`;
}

/** Xác minh password với stored hash */
export async function verifyPassword(password, stored) {
  const parts = stored.split(':');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2') return false;
  const [, , itersStr, saltHex, hashHex] = parts;
  const iterations = parseInt(itersStr, 10);
  const salt       = hexToBytes(saltHex);
  const keyMat     = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits       = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMat, 256
  );
  const candidate = bytesToHex(new Uint8Array(bits));
  return timingSafeEqual(candidate, hashHex);
}

// ── JWT (HMAC-SHA256) ─────────────────────────────────────────────────────

function b64url(data) {
  const bytes = typeof data === 'string' ? enc.encode(data) : data;
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
}

function b64urlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin    = atob(padded);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

/** Tạo JWT token */
export async function signJWT(payload, secret, expiryHours = 24) {
  const now    = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const claims = { ...payload, iat: now, exp: now + expiryHours * 3600 };

  const headerB64  = b64url(JSON.stringify(header));
  const payloadB64 = b64url(JSON.stringify(claims));
  const msg        = `${headerB64}.${payloadB64}`;

  const key = await crypto.subtle.importKey(
    'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const sig    = await crypto.subtle.sign('HMAC', key, enc.encode(msg));
  const sigB64 = b64url(new Uint8Array(sig));
  return `${msg}.${sigB64}`;
}

/** Xác minh JWT, trả về payload hoặc null nếu invalid/expired */
export async function verifyJWT(token, secret) {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  const msg = `${headerB64}.${payloadB64}`;

  try {
    const key = await crypto.subtle.importKey(
      'raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']
    );
    const sig   = b64urlDecode(sigB64);
    const valid = await crypto.subtle.verify('HMAC', key, sig, enc.encode(msg));
    if (!valid) return null;

    const payload = JSON.parse(dec.decode(b64urlDecode(payloadB64)));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// ── CSRF token ────────────────────────────────────────────────────────────

export function generateCSRF() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
}

// ── Helpers ───────────────────────────────────────────────────────────────

export function bytesToHex(bytes) {
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

export function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2)
    bytes[i / 2] = parseInt(hex.slice(i, i + 2), 16);
  return bytes;
}

/** So sánh timing-safe để tránh timing attack */
function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
