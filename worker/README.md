# DE 06 Web Push Worker

Cloudflare Worker แบบไม่ต้องติดตั้ง dependency เพิ่ม ใช้ส่ง Web Push Notification แบบ ES256 VAPID และเข้ารหัส RFC 8291 ไปยังเครื่องนักศึกษาที่เปิดรับแจ้งเตือน

## 1. สร้างชุดกุญแจ VAPID

รันคำสั่งนี้ด้วย Node.js 18 ขึ้นไปเพื่อสร้าง `VAPID_PUBLIC_KEY` และ `VAPID_PRIVATE_KEY` ใหม่:

```bash
node -e "
const { subtle } = globalThis.crypto;
(async () => {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubRaw = new Uint8Array(await subtle.exportKey('raw', pair.publicKey));
  const privJwk = await subtle.exportKey('jwk', pair.privateKey);
  const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  console.log('VAPID_PUBLIC_KEY=' + b64u(pubRaw));
  console.log('VAPID_PRIVATE_KEY=' + privJwk.d);
})();
"
```

## 2. ตั้งค่า Secrets และ Deploy

```bash
cd worker
npx wrangler login
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put PUSH_ADMIN_SECRET
npx wrangler deploy
```

- ห้ามบันทึก `VAPID_PRIVATE_KEY` หรือ `PUSH_ADMIN_SECRET` ลงใน Git หรือ Firestore
- หลัง deploy เสร็จ ให้นำ `VAPID_PUBLIC_KEY` และ URL ของ Worker ไปกรอกในหน้าตั้งค่าของ `admin.html`
- เมื่อต้องการส่งแจ้งเตือนในแท็บประกาศด่วน ให้กรอก `PUSH_ADMIN_SECRET` ในช่องรหัสส่งแจ้งเตือนซึ่งเก็บเฉพาะใน `sessionStorage` ของเบราว์เซอร์เท่านั้น

## 3. การใช้งานบนมือถือ

- **Android**: เปิด `https://de06.space` แล้วกดเพิ่มลงหน้าจอโฮมหรือกดปุ่มเปิดรับแจ้งเตือนได้ทันที
- **iOS 16.4 ขึ้นไป**: กดปุ่มแชร์ใน Safari แล้วเลือก เพิ่มไปยังหน้าจอโฮม จากนั้นเปิดผ่านไอคอนบนหน้าโฮมแล้วกดปุ่มเปิดรับแจ้งเตือน
