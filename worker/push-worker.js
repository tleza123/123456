/* Zero-dependency Cloudflare Worker for DE 06 Web Push (ES256 VAPID + RFC 8291 aes128gcm). */

const encoder = new TextEncoder();

function base64UrlEncode(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) binary += String.fromCharCode(arr[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str) {
  const norm = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) { out.set(c, offset); offset += c.length; }
  return out;
}

function timingSafeEqual(a, b) {
  const ab = encoder.encode(String(a || ''));
  const bb = encoder.encode(String(b || ''));
  if (ab.length !== bb.length || ab.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

async function importVapidKey(publicKeyB64, privateKeyB64) {
  const pubRaw = base64UrlDecode(publicKeyB64);
  if (pubRaw.length !== 65 || pubRaw[0] !== 4) throw new Error('Invalid VAPID public key');
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: base64UrlEncode(pubRaw.slice(1, 33)),
    y: base64UrlEncode(pubRaw.slice(33, 65)),
    d: privateKeyB64
  };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

async function buildVapidHeader(endpoint, subject, publicKeyB64, signingKey) {
  const origin = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const header = base64UrlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = base64UrlEncode(encoder.encode(JSON.stringify({ aud: origin, exp, sub: subject })));
  const unsigned = header + '.' + claims;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, encoder.encode(unsigned));
  const token = unsigned + '.' + base64UrlEncode(new Uint8Array(sig));
  return 'vapid t=' + token + ', k=' + publicKeyB64;
}

async function hkdfExpand(salt, ikm, info, length) {
  const prkKey = await crypto.subtle.importKey('raw', salt, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const prk = new Uint8Array(await crypto.subtle.sign('HMAC', prkKey, ikm));
  const expandKey = await crypto.subtle.importKey('raw', prk, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const t1 = new Uint8Array(await crypto.subtle.sign('HMAC', expandKey, concatBytes(info, new Uint8Array([1]))));
  return t1.slice(0, length);
}

async function encryptWebPushPayload(plaintext, p256dhB64, authB64) {
  const userPubBytes = base64UrlDecode(p256dhB64);
  const authSecret = base64UrlDecode(authB64);
  const userPubKey = await crypto.subtle.importKey('raw', userPubBytes, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ephemeral = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const serverPubBytes = new Uint8Array(await crypto.subtle.exportKey('raw', ephemeral.publicKey));
  const sharedSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: userPubKey }, ephemeral.privateKey, 256));

  const keyInfo = concatBytes(encoder.encode('WebPush: info\0'), userPubBytes, serverPubBytes);
  const ikm = await hkdfExpand(authSecret, sharedSecret, keyInfo, 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdfExpand(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfExpand(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const paddedPlaintext = concatBytes(encoder.encode(plaintext), new Uint8Array([2]));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, paddedPlaintext));

  const rsBytes = new Uint8Array(4);
  new DataView(rsBytes.buffer).setUint32(0, 4096, false);
  const header = concatBytes(salt, rsBytes, new Uint8Array([serverPubBytes.length]), serverPubBytes);
  return concatBytes(header, ciphertext);
}

function readFsString(fields, key) {
  return fields && fields[key] && typeof fields[key].stringValue === 'string' ? fields[key].stringValue : '';
}

function isAllowedPushEndpoint(endpoint) {
  try {
    const parsed = new URL(String(endpoint || ''));
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return host === 'fcm.googleapis.com' ||
      host === 'android.googleapis.com' ||
      host === 'web.push.apple.com' ||
      host.endsWith('.push.apple.com') ||
      host === 'updates.push.services.mozilla.com' ||
      host.endsWith('.push.services.mozilla.com') ||
      host.endsWith('.notify.windows.com') ||
      host === 'wns.windows.com';
  } catch {
    return false;
  }
}

function parseSubscriptionDoc(doc) {
  const f = doc && doc.fields;
  if (!f) return null;
  const endpoint = readFsString(f, 'endpoint');
  const keysMap = f.keys && f.keys.mapValue && f.keys.mapValue.fields;
  const p256dh = readFsString(keysMap, 'p256dh') || readFsString(f, 'p256dh');
  const auth = readFsString(keysMap, 'auth') || readFsString(f, 'auth');
  if (!endpoint || !p256dh || !auth || !isAllowedPushEndpoint(endpoint)) return null;
  return { docName: doc.name || '', endpoint, keys: { p256dh, auth } };
}

async function fetchFirestoreSubscriptions(projectId) {
  const base = 'https://firestore.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/databases/(default)/documents';
  const subs = new Map();

  async function collect(collectionName, filterFormType) {
    let pageToken = '';
    for (let page = 0; page < 20; page++) {
      const url = base + '/' + collectionName + '?pageSize=200' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
      const res = await fetch(url);
      if (!res.ok) break;
      const json = await res.json();
      const docs = Array.isArray(json.documents) ? json.documents : [];
      for (const doc of docs) {
        if (filterFormType && readFsString(doc.fields, 'formType') !== filterFormType) continue;
        const parsed = parseSubscriptionDoc(doc);
        if (parsed && !subs.has(parsed.endpoint)) subs.set(parsed.endpoint, parsed);
      }
      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    }
  }

  await collect('push_subscriptions', '');
  await collect('dynamic_submissions', 'push_subscription');
  return Array.from(subs.values());
}

async function pruneFirestoreDoc(docName) {
  if (!docName) return;
  try {
    await fetch('https://firestore.googleapis.com/v1/' + docName, { method: 'DELETE' });
  } catch {}
}

function corsHeaders(env) {
  return {
    'Access-Control-Allow-Origin': (env && env.ALLOWED_ORIGIN) || 'https://de06.space',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Push-Secret',
    'Vary': 'Origin'
  };
}

function jsonResponse(body, status, env) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(env) }
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(env) });
    }
    if (request.method !== 'POST' || pathname !== '/send') {
      return jsonResponse({ ok: false, message: 'Not Found' }, 404, env);
    }

    const secret = request.headers.get('X-Push-Secret') || '';
    if (!env || !env.PUSH_ADMIN_SECRET || !timingSafeEqual(secret, env.PUSH_ADMIN_SECRET)) {
      return jsonResponse({ ok: false, message: 'Unauthorized' }, 401, env);
    }
    if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
      return jsonResponse({ ok: false, message: 'VAPID keys not configured' }, 500, env);
    }

    let payload;
    try { payload = await request.json(); } catch { return jsonResponse({ ok: false, message: 'Invalid JSON' }, 400, env); }
    const title = String(payload.title || '').trim();
    const body = String(payload.body || '').trim();
    const targetUrl = String(payload.url || '/index.html').trim() || '/index.html';
    if (!title) return jsonResponse({ ok: false, message: 'Title is required' }, 400, env);

    const projectId = env.FIREBASE_PROJECT_ID || 'de06-af21e';
    const subject = env.VAPID_SUBJECT || 'mailto:admin@de06.space';
    const signingKey = await importVapidKey(env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
    const subscriptions = Array.isArray(payload.subscriptions)
      ? payload.subscriptions
      : await fetchFirestoreSubscriptions(projectId);

    const messageText = JSON.stringify({ title, body, url: targetUrl, icon: 'media/icon-192.png' });
    let sent = 0;
    let failed = 0;
    let pruned = 0;

    const BATCH_SIZE = 6;
    for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
      const batch = subscriptions.slice(i, i + BATCH_SIZE);
      await Promise.all(batch.map(async sub => {
        if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth || !isAllowedPushEndpoint(sub.endpoint)) { failed++; return; }
        try {
          const encrypted = await encryptWebPushPayload(messageText, sub.keys.p256dh, sub.keys.auth);
          const authorization = await buildVapidHeader(sub.endpoint, subject, env.VAPID_PUBLIC_KEY, signingKey);
          const res = await fetch(sub.endpoint, {
            method: 'POST',
            headers: {
              'Authorization': authorization,
              'Content-Encoding': 'aes128gcm',
              'Content-Type': 'application/octet-stream',
              'TTL': '86400'
            },
            body: encrypted
          });
          if (res.status >= 200 && res.status < 300) {
            sent++;
          } else if (res.status === 404 || res.status === 410) {
            pruned++;
            await pruneFirestoreDoc(sub.docName);
          } else {
            failed++;
          }
        } catch {
          failed++;
        }
      }));
    }

    return jsonResponse({ ok: true, sent, failed, pruned, total: subscriptions.length }, 200, env);
  }
};
