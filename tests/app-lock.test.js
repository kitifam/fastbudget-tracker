import assert from 'node:assert';
import { readFileSync } from 'node:fs';
// browser script: no document here, so it does not lock anything on load
const AppLock = new Function(readFileSync(new URL('../js/app-lock.js', import.meta.url), 'utf8') + '\nreturn AppLock;')();

for (const len of [1, 2, 3, 16, 32, 64, 65]) {
    const bytes = Uint8Array.from({ length: len }, (_, i) => (i * 37 + 250) % 256);
    const id = AppLock._b64(bytes.buffer);
    assert.match(id, /^[A-Za-z0-9_-]+$/, 'base64url without padding');
    assert.deepEqual(AppLock._bytes(id), bytes, `round trip ${len} bytes`);
}

console.log('app-lock ok');
