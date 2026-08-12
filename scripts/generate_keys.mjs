import { generateKeyPairSync } from 'node:crypto';
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const pkcs8 = privateKey.export({ type: 'pkcs8', format: 'der' });
const spki = publicKey.export({ type: 'spki', format: 'der' });
console.log(`PRIVATE_KEY_PKCS8_HEX=${pkcs8.toString('hex')}`);
console.log(`PUBLIC_KEY_RAW_HEX=${spki.subarray(-32).toString('hex')}`);
