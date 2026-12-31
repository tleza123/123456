import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

// 1. Validate public/manifest.webmanifest
const manifestPath = path.join(root, 'public', 'manifest.webmanifest');
assert(fs.existsSync(manifestPath), 'public/manifest.webmanifest must exist');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
assert.strictEqual(manifest.name, 'DIGITAL ENTREPRENEUR 06');
assert.strictEqual(manifest.short_name, 'DE 06');
assert.strictEqual(manifest.start_url, '/');
assert.strictEqual(manifest.scope, '/');
assert.strictEqual(manifest.display, 'standalone');
assert.strictEqual(manifest.theme_color, '#133e87');
assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest must list 192 & 512 icons');
assert(manifest.icons.some(i => i.src === '/media/icon-192.png' && i.sizes === '192x192'), 'manifest must list /media/icon-192.png');
assert(manifest.icons.some(i => i.src === '/media/icon-512.png' && i.sizes === '512x512'), 'manifest must list /media/icon-512.png');

// 2. Verify local PNG icons exist and have valid PNG signature (89504e47)
for (const icon of ['public/media/icon-192.png', 'public/media/icon-512.png', 'public/media/apple-touch-icon.png']) {
  const full = path.join(root, icon);
  assert(fs.existsSync(full), icon + ' must exist');
  const buf = fs.readFileSync(full);
  assert(buf.length > 500, icon + ' must be non-empty');
  assert.strictEqual(buf.slice(0, 4).toString('hex'), '89504e47', icon + ' must be a valid PNG');
}

// 3. Validate public/sw.js syntax & push/notificationclick/font-cache handlers
const swCode = fs.readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');
new Function(swCode);
assert(swCode.includes("addEventListener('push'"), 'public/sw.js must handle push event');
assert(swCode.includes("addEventListener('notificationclick'"), 'public/sw.js must handle notificationclick event');
assert(swCode.includes('.woff2'), 'public/sw.js must cache-first local WOFF2 fonts');
assert(!swCode.includes('event.respondWith(fetch(req))'), 'public/sw.js must bypass non-font requests without respondWith to avoid WebView stalls');
assert(swCode.includes('normalizeNotificationUrl'), 'public/sw.js must normalize SPA & legacy notification URLs');

// 4. Validate worker/push-worker.js, wrangler.toml, README.md & zero hardcoded secrets
const workerPath = path.join(root, 'worker', 'push-worker.js');
assert(fs.existsSync(workerPath), 'worker/push-worker.js must exist');
assert(fs.existsSync(path.join(root, 'worker', 'wrangler.toml')), 'worker/wrangler.toml must exist');
assert(fs.existsSync(path.join(root, 'worker', 'README.md')), 'worker/README.md must exist');
const workerCode = fs.readFileSync(workerPath, 'utf8');
new Function(workerCode.replace(/export\s+default\s+/, 'const _default = '));
assert(workerCode.includes('X-Push-Secret'), 'push-worker must enforce X-Push-Secret');
assert(workerCode.includes('https://de06.space'), 'push-worker must restrict CORS to https://de06.space');
assert(!/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(workerCode), 'push-worker must not hardcode private keys');

// 5. Verify index.html SPA entrypoint includes manifest, theme-color, apple-touch-icon & font preloads
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert(html.includes('rel="manifest" href="/manifest.webmanifest"'), 'index.html must link /manifest.webmanifest');
assert(html.includes('name="theme-color" content="#133e87"'), 'index.html must include theme-color');
assert(html.includes('rel="apple-touch-icon" href="/media/apple-touch-icon.png"'), 'index.html must include /media/apple-touch-icon.png');
assert(html.includes('href="/fonts/inter-latin-wght-normal.woff2"'), 'index.html must preload local Inter WOFF2 font');

console.log('SPA PWA & Push tests: public/manifest.webmanifest, PNG magic bytes, public/sw.js, worker/push-worker.js, and index.html passed.');
