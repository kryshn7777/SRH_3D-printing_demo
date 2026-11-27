// File encryption for BST-Cloud: AES-256-GCM, a fresh random IV per file.
// Stored format: [0x01 version][12-byte IV][ciphertext + 16-byte tag].
// WebCrypto only (no Deno or npm imports), so Node can run the tests.

const VERSION = 1;
const IV_BYTES = 12;

export async function importKey(base64: string): Promise<CryptoKey> {
  let raw: Uint8Array;
  try {
    raw = Uint8Array.from(atob(base64 ?? ''), (c) => c.charCodeAt(0));
  } catch {
    raw = new Uint8Array(0);
  }
  if (raw.length !== 32) throw new Error('FILES_ENCRYPTION_KEY must be 32 bytes, base64.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export async function encrypt(key: CryptoKey, plain: Uint8Array): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(1 + IV_BYTES + sealed.length);
  out[0] = VERSION;
  out.set(iv, 1);
  out.set(sealed, 1 + IV_BYTES);
  return out;
}

export async function decrypt(key: CryptoKey, stored: Uint8Array): Promise<Uint8Array> {
  if (stored.length < 1 + IV_BYTES + 16 || stored[0] !== VERSION) throw new Error('Unknown file format.');
  const iv = stored.subarray(1, 1 + IV_BYTES);
  // Throws if the file was changed: the GCM tag no longer matches.
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, stored.subarray(1 + IV_BYTES)));
}
