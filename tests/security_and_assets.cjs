const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');

function walkFiles(dirRel) {
  const fullDir = path.join(root, dirRel);
  if (!fs.existsSync(fullDir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.posix.join(dirRel.replace(/\\/g, '/'), entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(rel));
    } else if (/\.(?:ts|tsx|js|cjs|mjs|css|html|webmanifest)$/i.test(entry.name)) {
      results.push(rel);
    }
  }
  return results;
}

const sources = [
  'index.html',
  'public/404.html',
  'public/sw.js',
  'public/manifest.webmanifest',
  ...walkFiles('src')
];

const prohibited = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /"private_key"\s*:\s*"/,
  /VAPID_PRIVATE_KEY\s*[:=]\s*['"][^'"]+['"]/,
  /PUSH_ADMIN_SECRET\s*[:=]\s*['"][^'"]+['"]/,
  /ADMIN_PASSWORD\s*[:=]\s*['"][^'"]+['"]/,
  /admin1234/,
  /fonts\.googleapis\.com/,
  /fonts\.gstatic\.com/,
  /backdrop-filter\s*:/,
  /-webkit-backdrop-filter\s*:/,
  /letter-spacing:\s*-/,
  /translateZ\(0\)/,
  /will-change:\s*transform/
];

for (const name of sources) {
  const fullPath = path.join(root, name);
  assert(fs.existsSync(fullPath), `Missing expected source file: ${name}`);
  const text = fs.readFileSync(fullPath, 'utf8');

  for (const pattern of prohibited) {
    assert(!pattern.test(text), `${name}: prohibited credential or presentation pattern (${pattern})`);
  }

  // Zero emojis in HTML & SPA source files
  if (name === 'index.html' || name.startsWith('src/')) {
    const emojiMatch = text.match(/\p{Extended_Pictographic}/gu);
    assert(!emojiMatch, `${name}: prohibited emoji character(s) found (${(emojiMatch || []).join(', ')})`);
  }

  // Forbid dangerouslySetInnerHTML in React components/pages
  if (name.startsWith('src/') && /\.(?:ts|tsx)$/i.test(name)) {
    assert(!/dangerouslySetInnerHTML/.test(text), `${name}: dangerouslySetInnerHTML is forbidden`);
  }

  if (name.endsWith('.js')) new Function(text);
  if (name.endsWith('.webmanifest')) JSON.parse(text);
}

// Verify local assets referenced in index.html exist under public/
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert(!indexHtml.includes('js/index.js'), 'index.html: must not reference deleted js/index.js');
for (const match of indexHtml.matchAll(/(?:src|href)="\/((?:fonts|media|manifest\.webmanifest|sw\.js)[^"?]*)"/g)) {
  const assetPath = path.join(root, 'public', match[1]);
  assert(fs.existsSync(assetPath), `index.html: missing public asset /${match[1]}`);
}

// Verify local WOFF2 fonts & media images exist under public/
for (const fontFile of [
  'public/fonts/inter-latin-wght-normal.woff2',
  'public/fonts/ibm-plex-sans-thai-thai-400-normal.woff2',
  'public/fonts/ibm-plex-sans-thai-thai-500-normal.woff2',
  'public/fonts/ibm-plex-sans-thai-thai-600-normal.woff2'
]) {
  assert(fs.existsSync(path.join(root, fontFile)), `Missing local font file: ${fontFile}`);
}

for (const mediaFile of [
  'public/07E47613-B049-450F-9185-E6C68EF5604E.jpeg',
  'public/755732903_3416811905158788_5651129749747833900_n.jpg',
  'public/IMG_3102.jpeg',
  'public/IMG_3131.jpeg',
  'public/Pre-order shirt de06 - 3.png',
  'public/media/product-0-320.webp',
  'public/media/product-0-640.webp',
  'public/media/product-0-960.webp',
  'public/media/product-1-320.webp',
  'public/media/product-1-640.webp',
  'public/media/product-1-960.webp',
  'public/media/product-2-320.webp',
  'public/media/product-2-640.webp',
  'public/media/product-3-320.webp',
  'public/media/product-3-640.webp',
  'public/media/product-3-960.webp'
]) {
  assert(fs.existsSync(path.join(root, mediaFile)), `Missing local media asset: ${mediaFile}`);
}

// Verify AGENTS.md === CLAUDE.md === GEMINI.md
const rules = fs.readFileSync(path.join(root, 'AGENTS.md'));
for (const name of ['CLAUDE.md', 'GEMINI.md']) {
  assert(rules.equals(fs.readFileSync(path.join(root, name))), `Project rule files differ (${name})`);
}

// Verify HtmlSandboxView enforces strict iframe sandbox
const htmlSandboxSrc = fs.readFileSync(path.join(root, 'src/components/activities/HtmlSandboxView.tsx'), 'utf8');
assert(
  htmlSandboxSrc.includes('sandbox="allow-forms allow-scripts allow-popups"'),
  'HtmlSandboxView.tsx must enforce sandbox="allow-forms allow-scripts allow-popups"'
);

// Verify legacy shop/index entrypoints are deleted
for (const obsolete of ['shop.html', 'js/page-shop.js', 'js/index.js']) {
  assert(!fs.existsSync(path.join(root, obsolete)), `Obsolete ${obsolete} must be removed`);
}

// Verify npm dependencies use strictly permissive licenses (MIT / Apache-2.0 / ISC / BSD)
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const allowedLicenseRe = /^(?:MIT|Apache-2\.0|ISC|BSD(?:-\d-Clause)?)$/i;
for (const dep of [...Object.keys(pkg.dependencies || {}), ...Object.keys(pkg.devDependencies || {})]) {
  const depPkgPath = path.join(root, 'node_modules', dep, 'package.json');
  assert(fs.existsSync(depPkgPath), `Dependency ${dep} must be installed in node_modules`);
  const depPkg = JSON.parse(fs.readFileSync(depPkgPath, 'utf8'));
  const lic = String(depPkg.license || '');
  assert(allowedLicenseRe.test(lic), `Package ${dep} has non-permissive or unrecognized license: ${lic}`);
}

console.log(
  'SPA security, local assets, licenses, iframe sandbox, deleted legacy shop/index files, and synchronized project instructions passed.'
);
