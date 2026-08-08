/**
 * scripts/hash_password.js
 * Chạy: node scripts/hash_password.js
 * Xuất ra chuỗi hash để dùng lệnh: wrangler secret put ADMIN_PASSWORD_HASH
 */
import { createHash, randomBytes, pbkdf2Sync } from 'node:crypto';
import { createInterface } from 'node:readline';

const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question('Nhập mật khẩu admin: ', (password) => {
  rl.close();
  const saltHex    = randomBytes(16).toString('hex');
  const saltBuf    = Buffer.from(saltHex, 'hex'); // 16 raw bytes — khớp với hexToBytes() của Web Crypto
  const iterations = 100_000;
  const keylen     = 32;
  const hash       = pbkdf2Sync(password, saltBuf, iterations, keylen, 'sha256').toString('hex');
  const stored     = `pbkdf2:sha256:${iterations}:${saltHex}:${hash}`;
  console.log('\nHash (paste vào wrangler secret put ADMIN_PASSWORD_HASH):');
  console.log(stored);
});
