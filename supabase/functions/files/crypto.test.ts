// AES-256-GCM file encryption. Run: node supabase/functions/files/crypto.test.ts
import assert from 'node:assert/strict';
import { decrypt, encrypt, importKey } from './crypto.ts';

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const key = await importKey(b64(crypto.getRandomValues(new Uint8Array(32))));
const data = new TextEncoder().encode('solid part\nendsolid');

const a = await encrypt(key, data);
const b = await encrypt(key, data);
assert.equal(a[0], 1, 'version byte');
assert.notDeepEqual(a, b, 'fresh IV each time');
assert.deepEqual(await decrypt(key, a), data, 'round trip');

const tampered = a.slice();
tampered[20] ^= 1;
await assert.rejects(decrypt(key, tampered), 'tag check');
const wrongVersion = a.slice();
wrongVersion[0] = 2;
await assert.rejects(decrypt(key, wrongVersion), 'unknown version');

await assert.rejects(importKey(btoa('x'.repeat(16))), /32 bytes/, 'importKey rejects a 16-byte key');
await assert.rejects(importKey(''), /32 bytes/, 'importKey rejects a missing key');

console.log('crypto: all tests passed');
