const crypto = require('node:crypto');

// Enkripsi ringan (AES-256-GCM) untuk parameter URL yang dipakai barcode.
// Kunci diturunkan dari salt dengan scrypt; hasilnya base64url agar aman di URL.
const KEY_CONTEXT = 'scanwh-download-link';

function deriveKey(salt) {
  return crypto.scryptSync(String(salt ?? ''), KEY_CONTEXT, 32);
}

function encryptPayload(text, salt) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(salt), iv);
  const encrypted = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function decryptPayload(token, salt) {
  const raw = Buffer.from(String(token ?? ''), 'base64url');
  if (raw.length < 29) throw new Error('Data terenkripsi tidak valid');
  const iv = raw.subarray(0, 12);
  const tag = raw.subarray(12, 28);
  const data = raw.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(salt), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
}

// Decode parameter QR dari APK: Base64 URL-safe (boleh tanpa padding) -> XOR
// byte-per-byte dengan salt yang diulang -> string UTF-8
// ("ContainerNo=<container>&Type=Foto|Report").
function decodeXorPayload(encoded, salt) {
  const text = String(encoded ?? '').trim();
  if (!text) throw new Error('Parameter kosong');
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bytes = Buffer.from(b64 + pad, 'base64');
  if (bytes.length === 0) throw new Error('Data tidak valid');
  const key = Buffer.from(String(salt ?? ''), 'utf8');
  if (key.length === 0) throw new Error('Salt kosong');
  const out = Buffer.alloc(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) out[i] = bytes[i] ^ key[i % key.length];
  return out.toString('utf8');
}

module.exports = { encryptPayload, decryptPayload, decodeXorPayload };
