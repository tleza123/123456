const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');

function getPlaywright() {
  return require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
}

async function launchBrowser(engine = 'chromium') {
  const pw = getPlaywright();
  const launcher = pw[engine];
  if (!launcher) throw new Error(`Unsupported Playwright engine: ${engine}`);
  if (engine !== 'chromium') {
    return launcher.launch({ headless: true });
  }
  const preferred = process.env.BROWSER_CHANNEL || 'msedge';
  const channels = preferred === 'chrome' ? ['chrome', 'msedge'] : [preferred, 'chrome'];
  let lastError;
  for (const channel of channels) {
    try {
      return await launcher.launch({ headless: true, channel });
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

function getContentType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.html') return 'text/html; charset=utf-8';
  if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return 'application/javascript; charset=utf-8';
  if (ext === '.css') return 'text/css; charset=utf-8';
  if (ext === '.webmanifest' || ext === '.json') return 'application/json; charset=utf-8';
  if (ext === '.woff2') return 'font/woff2';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.svg') return 'image/svg+xml';
  return 'application/octet-stream';
}

function startDistServer(options = {}) {
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error('dist/index.html not found. Run "npm.cmd run build" before running E2E tests.');
  }

  const server = http.createServer(async (req, res) => {
    try {
      if (options.onRequest) {
        const handled = await options.onRequest(req, res);
        if (handled) return;
      }

      const rawPath = (req.url || '/').split('?')[0];
      if (req.method === 'HEAD') {
        const dateHeader = typeof options.getTimeDateHeader === 'function' ? options.getTimeDateHeader() : new Date().toUTCString();
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Date': dateHeader,
          'Cache-Control': 'no-store'
        });
        res.end();
        return;
      }

      if (rawPath === '/fixture-api') {
        req.resume();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ success: true, imageUrl: '/IMG_3131.jpeg', fileUrl: '/fixture-upload.jpg' }));
        return;
      }

      if (rawPath === '/__mock_db' && typeof options.handleMockDb === 'function') {
        await options.handleMockDb(req, res);
        return;
      }

      const decoded = decodeURIComponent(rawPath);
      const relPath = decoded === '/' ? '/index.html' : decoded;
      const candidate = path.resolve(distDir, '.' + relPath);

      if (!candidate.startsWith(distDir + path.sep) && candidate !== path.join(distDir, 'index.html')) {
        res.writeHead(403);
        res.end();
        return;
      }

      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        if (options.staticDelayMs) {
          await new Promise(r => setTimeout(r, options.staticDelayMs));
        }
        res.writeHead(200, { 'Content-Type': getContentType(candidate) });
        res.end(fs.readFileSync(candidate));
        return;
      }

      // GitHub Pages SPA fallback: serve dist/404.html (or public/404.html) for non-asset routes
      const fallback404 = fs.existsSync(path.join(distDir, '404.html'))
        ? path.join(distDir, '404.html')
        : path.join(root, 'public', '404.html');
      const isStaticAsset = /^\/(?:assets|fonts|media)\//.test(decoded) || /\.(?:js|css|woff2|png|jpe?g|webp|svg|ico|json|webmanifest)$/i.test(decoded);

      if (!isStaticAsset && fs.existsSync(fallback404)) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(fs.readFileSync(fallback404));
        return;
      }

      res.writeHead(404);
      res.end('Not found');
    } catch (err) {
      res.writeHead(500);
      res.end(String(err && err.message ? err.message : err));
    }
  });

  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        port: addr.port,
        base: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise(resClose => server.close(() => resClose()))
      });
    });
  });
}

function mockFirebaseInitScript(arg) {
  const opts = arg && arg.data ? arg : { data: arg || {}, studentId: null, studentName: null };
  const MOCK_STATE_KEY = '__de06_mock_state__';
  let restoredState = null;
  try {
    const rawState = sessionStorage.getItem(MOCK_STATE_KEY);
    if (rawState) restoredState = JSON.parse(rawState);
  } catch {}
  window.mockData = restoredState && restoredState.data ? restoredState.data : structuredClone(opts.data || {});
  window.mockReads = [];
  window.mockWrites = [];
  window.mockDelay = opts.delayMs || (location.search.includes('slow') ? 150 : 0);
  window.mockFailure = restoredState && typeof restoredState.failure === 'string' ? restoredState.failure : '';
  window.mockFailureCode =
    restoredState && typeof restoredState.failureCode === 'string' ? restoredState.failureCode : 'unavailable';
  window.saveMockState = () => {
    try {
      sessionStorage.setItem(
        MOCK_STATE_KEY,
        JSON.stringify({
          data: window.mockData,
          failure: window.mockFailure,
          failureCode: window.mockFailureCode
        })
      );
    } catch {}
  };
  window.resetMockState = () => {
    try {
      sessionStorage.removeItem(MOCK_STATE_KEY);
    } catch {}
    window.mockData = structuredClone(opts.data || {});
    window.mockFailure = '';
    window.mockFailureCode = 'unavailable';
  };
  window.addEventListener('pagehide', window.saveMockState);
  window.addEventListener('beforeunload', window.saveMockState);
  window.mockListeners = new Set();
  window.unhandledErrors = [];
  window.addEventListener('unhandledrejection', event => {
    window.unhandledErrors.push(String(event.reason));
  });

  function query(name, filters = [], ordering = null, max = Infinity, cursor = null) {
    return {
      where: (key, _op, value) => query(name, [...filters, [key, value]], ordering, max, cursor),
      orderBy: (key, direction = 'asc') => query(name, filters, [key, direction], max, cursor),
      limit: n => query(name, filters, ordering, n, cursor),
      startAfter: doc => query(name, filters, ordering, max, doc.id),
      onSnapshot(next, error) {
        const token = {
          name,
          emit: () =>
            this.get()
              .then(snapshot => {
                if (window.mockListeners.has(token)) next(snapshot);
              })
              .catch(err => {
                if (typeof error === 'function') error(err);
              })
        };
        window.mockListeners.add(token);
        token.emit();
        return () => window.mockListeners.delete(token);
      },
      async get() {
        window.mockReads.push(name);
        if (window.mockDelay) await new Promise(r => setTimeout(r, window.mockDelay));
        if (window.mockFailure === name || window.mockFailure === `${name}:${cursor}`) {
          const error = new Error('fixture unavailable');
          error.code = window.mockFailureCode || 'unavailable';
          throw error;
        }
        let entries = Object.entries(window.mockData[name] || {}).filter(([, row]) =>
          filters.every(([key, val]) => row && row[key] === val)
        );
        if (ordering) {
          entries.sort((a, b) => {
            const av = ordering[0] === '__name__' ? a[0] : a[1]?.[ordering[0]];
            const bv = ordering[0] === '__name__' ? b[0] : b[1]?.[ordering[0]];
            return String(av ?? '').localeCompare(String(bv ?? '')) * (ordering[1] === 'desc' ? -1 : 1);
          });
        }
        if (cursor) {
          const idx = entries.findIndex(([id]) => id === cursor);
          entries = idx >= 0 ? entries.slice(idx + 1) : entries;
        }
        const docs = entries.slice(0, max).map(([id, row]) => ({
          id,
          exists: true,
          metadata: { fromCache: false },
          data: () => structuredClone(row),
          ref: this.doc(id)
        }));
        return {
          docs,
          size: docs.length,
          empty: !docs.length,
          metadata: { fromCache: false },
          forEach: f => docs.forEach(f)
        };
      },
      doc(id) {
        return {
          id,
          async get() {
            window.mockReads.push(`${name}/${id}`);
            if (window.mockDelay) await new Promise(r => setTimeout(r, window.mockDelay));
            if (window.mockFailure === name || window.mockFailure === `${name}/${id}`) {
              const error = new Error('fixture unavailable');
              error.code = window.mockFailureCode || 'unavailable';
              throw error;
            }
            const row = window.mockData[name]?.[id];
            return {
              id,
              exists: !!row,
              metadata: { fromCache: false },
              data: () => structuredClone(row)
            };
          },
          async set(row, setOpts) {
            window.mockWrites.push({ name, id, row: structuredClone(row) });
            window.mockData[name] ||= {};
            window.mockData[name][id] = setOpts?.merge
              ? { ...(window.mockData[name][id] || {}), ...structuredClone(row) }
              : structuredClone(row);
            window.saveMockState();
          },
          async delete() {
            if (window.mockData[name]) delete window.mockData[name][id];
            window.saveMockState();
          }
        };
      },
      async add(row) {
        const ref = this.doc('fixture-' + window.mockWrites.length);
        await ref.set(row);
        return ref;
      }
    };
  }

  const db = {
    collection: query,
    settings: () => {},
    enablePersistence: async () => {},
    batch: () => ({
      ops: [],
      set(ref, row, setOpts) {
        this.ops.push(() => ref.set(row, setOpts));
      },
      delete(ref) {
        this.ops.push(() => ref.delete());
      },
      async commit() {
        for (const op of this.ops) await op();
      }
    }),
    runTransaction: async f => {
      const writes = [];
      const result = await f({
        get: ref => ref.get(),
        set: (ref, row, setOpts) => writes.push(() => ref.set(row, setOpts)),
        delete: ref => writes.push(() => ref.delete())
      });
      for (const write of writes) await write();
      return result;
    }
  };

  function firestore() {
    return db;
  }
  firestore.FieldValue = { serverTimestamp: () => '2026-10-07T00:00:00Z' };
  firestore.FieldPath = { documentId: () => '__name__' };

  const mockFb = { apps: [], initializeApp() { this.apps = [{}]; }, firestore };
  window.__DE06_MOCK_FIREBASE__ = mockFb;
  window.firebase = mockFb;

  if (opts.studentId || location.search.includes('student')) {
    const sid = opts.studentId || '66000000';
    const sname = opts.studentName || 'นักศึกษา';
    try {
      localStorage.setItem(
        'de06_current_session',
        JSON.stringify({ studentId: sid, name: sname, activeSection: 'home-section' })
      );
    } catch {}
  }
  if (opts.adminRole) {
    try {
      sessionStorage.setItem('de06_admin_auth', 'true');
      sessionStorage.setItem('de06_admin_role', opts.adminRole);
      sessionStorage.setItem('de06_admin_id', opts.adminId || (opts.adminRole === 'master' ? 'master' : '66000000'));
      sessionStorage.setItem('de06_admin_name', opts.adminName || 'ผู้ดูแลทดสอบ');
    } catch {}
  }

  window.alert = message => {
    window.lastAlert = message;
  };
  window.confirm = () => true;
}

async function routeLocalOnly(page, options = {}) {
  await page.route('**/*', route => {
    const url = route.request().url();
    if (options.apiMock && url.includes('script.google.com')) {
      const postData = route.request().postData() || '{}';
      let action = '';
      try {
        action = JSON.parse(postData).action || '';
      } catch {}
      if (action === 'preUploadImage') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ success: true, imageUrl: '/IMG_3131.jpeg', fileUrl: '/fixture-upload.jpg' })
        });
      }
      if (typeof options.apiMock === 'function') {
        return options.apiMock(route, action, postData);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, ok: true })
      });
    }
    if (/^(?:http:\/\/127\.0\.0\.1|blob:|data:)/.test(url)) {
      return route.continue();
    }
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
      return route.abort();
    }
    return route.fulfill({ status: 200, contentType: 'application/javascript', body: '' });
  });
}

function runSuiteFile(relPath, extraArgs = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, relPath), ...extraArgs], {
      cwd: root,
      stdio: 'inherit',
      env: process.env
    });
    child.on('exit', code => {
      if (code === 0) resolve();
      else reject(new Error(`${relPath} exited with code ${code}`));
    });
    child.on('error', reject);
  });
}

if (require.main === module) {
  (async () => {
    const suites = [
      'tests/system_browser.cjs',
      'tests/usage_history_browser.cjs',
      'tests/checkin_browser.cjs',
      'tests/forms_browser.cjs',
      'tests/registration_browser.cjs'
    ];
    for (const suite of suites) {
      console.log(`\n=== Running ${suite} ===`);
      await runSuiteFile(suite, process.argv.slice(2));
    }
    console.log('\nAll Playwright SPA E2E suites passed.');
  })().catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = {
  root,
  distDir,
  launchBrowser,
  startDistServer,
  mockFirebaseInitScript,
  routeLocalOnly
};
