const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');

// 1. Validate manifest.webmanifest
const manifestPath = path.join(root, 'manifest.webmanifest');
assert(fs.existsSync(manifestPath), 'manifest.webmanifest must exist');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
assert.strictEqual(manifest.name, 'DIGITAL ENTREPRENEUR 06');
assert.strictEqual(manifest.short_name, 'DE 06');
assert.strictEqual(manifest.display, 'standalone');
assert.strictEqual(manifest.theme_color, '#133e87');
assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest must list 192 & 512 icons');

// 2. Verify local PNG icons exist and have valid PNG signature
for (const icon of ['media/icon-192.png', 'media/icon-512.png', 'media/apple-touch-icon.png']) {
  const full = path.join(root, icon);
  assert(fs.existsSync(full), icon + ' must exist');
  const buf = fs.readFileSync(full);
  assert(buf.length > 500, icon + ' must be non-empty');
  assert.strictEqual(buf.slice(0, 4).toString('hex'), '89504e47', icon + ' must be a valid PNG');
}

// 3. Validate sw.js syntax & push/notificationclick/font-cache handlers
const swCode = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
new Function(swCode);
assert(swCode.includes("addEventListener('push'"), 'sw.js must handle push event');
assert(swCode.includes("addEventListener('notificationclick'"), 'sw.js must handle notificationclick event');
assert(swCode.includes('.woff2'), 'sw.js must cache-first local WOFF2 fonts');
assert(!swCode.includes('event.respondWith(fetch(req))'), 'sw.js must bypass non-font requests without respondWith to avoid WebView stalls');

// 4. Validate worker/push-worker.js, wrangler.toml, README.md & zero hardcoded secrets
const workerPath = path.join(root, 'worker', 'push-worker.js');
assert(fs.existsSync(workerPath), 'worker/push-worker.js must exist');
assert(fs.existsSync(path.join(root, 'worker', 'wrangler.toml')), 'worker/wrangler.toml must exist');
assert(fs.existsSync(path.join(root, 'worker', 'README.md')), 'worker/README.md must exist');
const workerCode = fs.readFileSync(workerPath, 'utf8');
// ESM worker syntax check via stripped export default
new Function(workerCode.replace(/export\s+default\s+/, 'const _default = '));
assert(workerCode.includes('X-Push-Secret'), 'push-worker must enforce X-Push-Secret');
assert(workerCode.includes('https://de06.space'), 'push-worker must restrict CORS to https://de06.space');
assert(!/-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/.test(workerCode), 'push-worker must not hardcode private keys');

// 5. Verify all 6 student HTML pages include manifest, theme-color, apple-touch-icon
for (const page of ['index.html', 'booking.html', 'shop.html', 'forms.html', 'history.html', 'activity.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  assert(html.includes('rel="manifest" href="manifest.webmanifest"'), page + ' must link manifest.webmanifest');
  assert(html.includes('name="theme-color" content="#133e87"'), page + ' must include theme-color');
  assert(html.includes('rel="apple-touch-icon" href="media/apple-touch-icon.png"'), page + ' must include apple-touch-icon');
}

console.log('Phase 4 PWA & Push tests: manifest, PNG icons, sw.js, worker/push-worker.js, and 6 HTML pages passed.');
