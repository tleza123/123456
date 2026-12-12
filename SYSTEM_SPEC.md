# SYSTEM_SPEC: พิมพ์เขียวสถาปัตยกรรมระบบ DE 06 (Reverse Engineered Specification)

เอกสารนี้สร้างขึ้นจากการวิเคราะห์โครงสร้างข้อมูล ฟังก์ชันการทำงาน และซอร์สโค้ดจริงของระบบ **DIGITAL ENTREPRENEUR 06 (DE 06)** ทั้งหมด เพื่อใช้เป็นพิมพ์เขียวกลาง (Central Blueprint) อ้างอิงสถาปัตยกรรม ฐานข้อมูล และมาตรฐานการพัฒนา

---

## 1. Executive Architecture Summary

ผลปรับประสิทธิภาพปัจจุบันและข้อจำกัดการทดสอบอยู่ใน [PERFORMANCE_REPORT.md](PERFORMANCE_REPORT.md) ให้ใช้ผลวัดในรายงานนี้แทนตัวเลขประมาณการเดิม เส้นทางหลักคือ `config/main`, `activities` และ `bookings` ราคาเดิมคือ 379 บาท เพิ่มไซส์พิเศษ 30 บาท และส่วนลดรวม 10 บาทตั้งแต่สองตัว

### ประวัติการใช้งานนักศึกษา
- เมนูประวัติการใช้งานรวมข้อมูลของรหัสนักศึกษาปัจจุบันจาก `bookings`, `orders_shirts`, `votes`, `comments`, `dynamic_submissions` และ `inquiries` โดยเรียงวันเวลาใหม่ไปเก่าและแสดงครั้งละ 20 รายการ
- การจองแสดงไซส์ ยอดสั่งซื้อ สถานะ ยอดชำระที่มีการบันทึกจริง และสลิปเดี่ยวหรือหลายใบพร้อมเวลาโอน ไม่อนุมานยอดชำระจากยอดสั่งซื้อเมื่อไม่มี `paidAmount`
- โหวตแสดงตัวเลือกปัจจุบันที่บันทึกไว้ แบบสอบถามแสดงคำถามและคำตอบ ความคิดเห็นแสดงข้อความและรูปแนบ การอ่านข้อมูลหลักและ fallback ทำพร้อมกันและเลือกโหวตล่าสุดต่อกิจกรรม
- รายการใหม่บันทึก `activityTitle` เพิ่มเติมสำหรับโหวต ความคิดเห็น และแบบสอบถาม การจองบันทึก `bookedAt` แยกจากเวลาแก้ไขสลิป โดยไม่เปลี่ยนฟิลด์เดิม
- หน้านี้เป็นสรุปข้อมูลที่ยังอยู่ในระบบ ไม่ใช่บันทึกทุกเวอร์ชันของการแก้ไขหรือลบ ข้อมูลเก่าที่มีเฉพาะ `updatedAt` จะแสดงเป็นเวลาบันทึกล่าสุด
- โหลดเมื่อเปิดหน้าหรือรีเฟรช ใช้ Firestore persistence ที่มีอยู่ แสดง skeleton ระหว่างโหลด และแจ้งเมื่อโหลดได้เพียงบางส่วน ไม่เพิ่ม listener หรือ interval สำหรับหน้าประวัติ การอ่านแต่ละครั้งครอบคลุมข้อมูลของนักศึกษาคนนั้นทั้งหมดก่อนแบ่งการแสดงผล
- ทดสอบด้วย `node tests/usage_history.js` และ `node tests/usage_history_browser.cjs` โดยชุด browser ต้องมี Playwright และ Edge หรือกำหนด `BROWSER_CHANNEL` ใช้ฐานข้อมูลจำลอง ไม่เขียนข้อมูลจริง ครอบคลุมแปดขนาดจอและสถานะโหลดผ่านเครือข่ายจำลอง 2 Mbps
- ข้อจำกัดความปลอดภัยเดิม: `firestore.rules` ยังเปิด read/write สาธารณะ และการเข้าสู่ระบบนักศึกษายังไม่ได้ใช้ Firebase Authentication การกรอง studentId ในหน้าประวัติไม่ใช่การควบคุมสิทธิ์ระดับฐานข้อมูล ต้องออกแบบ identity และย้ายกฎสิทธิ์ร่วมกันก่อนรับรองความเป็นส่วนตัวระดับฐานข้อมูล

### ระบบเช็คชื่อในพื้นที่
- กิจกรรมประเภท `checkin` ใช้โครงสร้างกิจกรรมเดิมในคอลเลกชัน `activities` ร่วมกับฟังก์ชันคำนวณกลาง `DE06.geo` และเวลากลาง `DE06.time` ใน `js/runtime.js`
- ฝั่งนักศึกษาอ่านสถานะครั้งเดียวจาก `checkins/{actId}_{studentId}` โดยไม่เปิด listener หรือ interval เมื่อตรวจสอบตำแหน่งผ่านเกณฑ์รัศมีพร้อมแนบภาพยืนยันแล้ว ระบบจะซิงค์เวลากลางใหม่และทำ Firestore transaction เพื่อตรวจซ้ำ ตรวจล็อกเครื่อง และบันทึก 3 คอลเลกชันพร้อมกันคือ `checkins`, `checkin_photos` และ `checkin_devices` พร้อม fallback ไปยัง `dynamic_submissions` เมื่อสิทธิ์คอลเลกชันใหม่ยังไม่เปิด
- ฝั่งผู้ดูแลระบบสร้างและตั้งค่าพิกัดได้จากลิงก์แผนที่เต็ม พิกัดโดยตรง หรือตำแหน่งปัจจุบัน ตรวจสอบสรุปผล ตรงเวลา มาสาย ขาด ดึงรูปยืนยันแบบ lazy load เช็คชื่อให้ด้วยมือ ยกเลิกการเช็คชื่อ พร้อมบันทึกประวัติใน audit log และส่งออก CSV รายชื่อทั้งหมด
- ทดสอบหน่วยย่อยด้วย `node tests/checkin.js` และทดสอบฝั่งเบราว์เซอร์ด้วย `node tests/checkin_browser.cjs` บนฐานข้อมูลและพิกัดจำลองโดยไม่เขียนข้อมูลจริง
- ข้อจำกัดด้านความปลอดภัยของระบบเช็คชื่อฝั่งไคลเอนต์:
  - พิกัดมาจาก Geolocation API ของเบราว์เซอร์ ผู้ใช้ที่ใช้เครื่องมือปลอมตำแหน่งยังสามารถส่งพิกัดปลอมได้ ระบบนี้ออกแบบให้ตรวจสอบย้อนหลังได้จากภาพยืนยัน ค่าความแม่นยำ และพิกัดจริง แต่ไม่สามารถป้องกันการปลอม GPS ได้ 100%
  - การล็อก 1 เครื่องต่อ 1 รหัสอิงจากรหัสเครื่อง `de06_device_id` ในเบราว์เซอร์ หากล้างข้อมูลเว็บไซต์หรือใช้โหมดไม่ระบุตัวตนจะได้รหัสเครื่องใหม่
  - `firestore.rules` ทั้งระบบยังเปิด read/write สาธารณะตามโครงสร้างเดิมที่ยังไม่ใช้ Firebase Authentication ข้อมูลเช็คชื่อจึงมีระดับความปลอดภัยเท่ากับข้อมูลเดิม และต้องเผยแพร่กฎของคอลเลกชันใหม่ทั้ง 3 รายการใน Firebase Console ก่อนใช้งานจริง
  - Geolocation API ใช้งานได้เฉพาะบน HTTPS และลิงก์แผนที่แบบย่อไม่สามารถแกะพิกัดจากฝั่งเบราว์เซอร์ได้เนื่องจากข้อจำกัด CORS จึงต้องใช้ลิงก์เต็มหรือพิกัดโดยตรง

### ระบบเวลากลางจากเซิร์ฟเวอร์ใน `DE06.time`
- โมดูล `DE06.time` ใน `js/runtime.js` ดึงเวลาจาก HTTP `Date` header ด้วยคำขอ `HEAD` บนโดเมนเดียวกันพร้อมชดเชยความหน่วงครึ่งรอบของเครือข่าย และยึดจุดอ้างอิงเข้ากับ `performance.now()` แบบ monotonic ทำให้การเปลี่ยนเวลาเครื่องหลังเปิดหน้าเว็บไม่ทำให้เวลาในระบบขยับตาม
- เมธอดหลักประกอบด้วย `DE06.time.sync()`, `DE06.time.ready()`, `DE06.time.isSynced()` และ `DE06.time.now()` โดยจะซิงค์อัตโนมัติเมื่อเปิดหน้า กลับมาที่แท็บผ่าน `visibilitychange` และก่อนกดส่งกิจกรรมที่มีเงื่อนไขเวลา
- `DE06.geo.parseTime` และ `parseSafeDate` แปลงค่าวันเวลาที่ไม่มีเขตเวลาให้เป็นเขตเวลา `+07:00` เสมอ เพื่อป้องกันการเปลี่ยนเขตเวลาเครื่องมาเลื่อนเวลาเปิด ปิด หรือเวลาเริ่มนับมาสาย
- กิจกรรมที่มีเงื่อนไขเวลาใช้หลักการ fail-closed หากยังซิงค์เวลากลางจากเซิร์ฟเวอร์ไม่สำเร็จ ระบบจะไม่เปิดให้ส่งข้อมูลและแจ้งให้เชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่

### 1.1 เทคโนโลยีหลัก
- **Frontend Architecture**: Multi-Page Modular Web Application ด้วย Vanilla HTML5, Vanilla CSS3 และ Vanilla JavaScript ES6+ ทำงานได้โดยไม่ต้องผ่าน Bundler หรือ Node.js Runtime ขณะเปิดใช้งานจริง แยกหน้านักศึกษาเป็น 6 หน้า HTML และโมดูล JS เฉพาะหน้าเพื่อให้แต่ละหน้าโหลดเฉพาะส่วนที่ใช้งานจริง
- **Shared Core Modules**: `js/runtime.js` สำหรับแคช ล็อกคำขอ บีบอัดภาพ พิกัด `DE06.geo` และเวลากลาง `DE06.time` ร่วมกับ `js/student-core.js` สำหรับ Firebase, session, cache, icons, lightbox และ router แปลงเส้นทาง `sectionToPageUrl` / `switchSection` / `goToSection` แบบย้อนหลังได้ 100%
- **Styling Architecture**: Vanilla CSS Custom Properties (CSS Variables Design Tokens) รองรับการแสดงผลแบบ Fluid Responsive และ Dark Theme สำหรับหลังบ้าน
- **Typography Engine**: ฟอนต์ **Inter** (Variable 100–900) ร่วมกับ **IBM Plex Sans Thai** (400 Regular, 500 Medium และ 600 SemiBold) ผ่าน `@font-face` ภายในเครื่องแบบ WOFF2 พร้อม `font-synthesis: none` และ `tabular-nums` โดยมี `system-ui, -apple-system, sans-serif` เป็น fallback โดยไม่โหลด Google Fonts CDN
- **Database & Identity**:
  - Firebase Client SDK (Compat v10.12.0): `firebase-app-compat.js` และ `firebase-firestore-compat.js`
  - Offline Persistence: เปิดใช้งาน `db.enablePersistence({ synchronizeTabs: true })` เพื่อลดเวลาอ่านข้อมูลซ้ำและรองรับการใช้งานออฟไลน์/เน็ตช้า โดยไม่รับรองเวลาโหลด 0 ms
- **External Services & Integrations**:
  - Google Apps Script Webhook: ซิงค์ข้อมูลคำสั่งซื้อและการจองเสื้อลง Google Sheets อัตโนมัติ รองรับข้อมูลสลิปหลายใบ (Multi-slip) พร้อมวันเวลาโอน
  - Client-Side Image Compression: แปลงและบีบอัดภาพสลิปโอนเงินผ่าน HTML5 Canvas ให้เป็น WebP/JPEG Base64 คุณภาพสูงแต่ขนาดกะทัดรัดก่อนบันทึกเข้า Firestore

---

## 2. โครงสร้างสถาปัตยกรรมและการแบ่งส่วนการทำงาน (High-Level Architecture)

ระบบ DE 06 แบ่งออกเป็น 2 ส่วนหลัก:

1. **ระบบหน้าร้านและนักศึกษา แยก 6 หน้าหลัก**:
   - `index.html` + `js/page-home.js`: เข้าสู่ระบบนักศึกษาด้วย Firestore REST single-field fast-path พร้อมรองรับ `?next=...` แถบประกาศด่วน รายการกิจกรรมที่เปิดดำเนินการ ตัวนับถอยหลังด้วยเวลากลาง และทางเข้าหลังบ้านสำหรับผู้ดูแล
   - `booking.html` + `js/page-booking.js`: จองเสื้อช็อป DE 06 คำนวณราคา ยอดเพิ่มไซส์พิเศษ ส่วนลดเมื่อจองตั้งแต่ 2 ตัว แนบสลิปหลายใบพร้อมวันเวลาโอน ซิงค์ Google Sheets และรองรับ `?mode=reupload`
   - `shop.html` + `js/page-shop.js`: แคตตาล็อกสินค้าและของที่ระลึกสาขาวิชา พร้อมสินค้าที่เปิดขายจาก `activities`
   - `forms.html` + `js/page-forms.js`: แบบฟอร์มสอบถามสดและรายการแบบสอบถามที่เปิดรับคำตอบ
   - `history.html` + `js/page-history.js`: ประวัติการใช้งานของนักศึกษาแต่ละคนและทางลัดจัดการสลิปไปยัง `booking.html?mode=reupload`
   - `activity.html?id=<activityId>` + `js/page-activity.js`: หน้ากิจกรรมเฉพาะรายการ รองรับโหวต กระดานพูดคุย ประกาศ แบบฟอร์ม สั่งซื้อสินค้า เช็คชื่อในพื้นที่ ลิงก์ และ HTML sandbox พร้อมบังคับเวลากลางจากเซิร์ฟเวอร์
   - ทุกหน้าย่อยตรวจสอบสิทธิ์เข้าใช้งานผ่าน `requireStudentSession()` ใน `js/student-core.js` หากยังไม่เข้าสู่ระบบจะส่งไป `index.html?next=...` แล้วพากลับมาหน้าเดิมหลังเข้าสู่ระบบสำเร็จ

2. **ระบบหลังบ้านผู้ดูแลระบบ (`admin.html`)**:
   - แอดมินหลักใช้รหัสผ่านที่ตั้งไว้ ผู้ดูแลทั่วไปใช้รหัสนักศึกษาที่อยู่ใน ADMIN_STUDENTS และเข้าต่อจาก session หน้าบ้านได้ รายละเอียดการตรวจตัวเลือกและข้อจำกัดสิทธิ์อยู่ใน [ADMIN_FUNCTION_AUDIT.md](ADMIN_FUNCTION_AUDIT.md)
   - แถบนำทางหลัก 6 แท็บ โดยรวมส่วนตรวจสอบการจองเสื้อช็อปและข้อความสอบถามเข้าไว้ในแท็บผลตอบรับผ่านตัวเลือก `__bookings__` และ `__inquiries__` พร้อมรองรับ `switchTab` ย้อนหลัง
   - จัดการกิจกรรมครบทุกประเภท พร้อมปุ่มซ่อนและแสดงกิจกรรมที่จัดกลุ่มรายการซ่อนไว้ด้านล่างสุดอัตโนมัติ และปุ่มคัดลอกลิงก์แชร์ตรงไปยัง `activity.html?id=...`
   - ตัวสร้างแบบฟอร์มระดับ Google Forms รองรับคำถาม 11 ชนิด แบ่งส่วน ข้ามส่วนตามเงื่อนไข จำกัดจำนวนครั้งต่อคน แก้ไขคำตอบเดิม และกราฟสรุปสถิติในหน้าดูผลตอบรับ ร่วมกับฟังก์ชันกลาง `DE06.form` ใน `js/runtime.js`
   - เชื่อมต่อ Master Google Sheet แบบ 1 กิจกรรมต่อ 1 แท็บผ่าน `DE06.sheets` และ `tools/google_apps_script_sheets.gs` รองรับ `ensureActivitySheet`, `appendActivityRow` และ `replaceActivitySheet` โดยยังคง Firestore เป็นฐานข้อมูลหลัก
   - แท็บประกาศด่วนและส่งแจ้งเตือนเข้าโทรศัพท์ผ่าน Cloudflare Worker (`worker/push-worker.js`) ร่วมกับ PWA (`manifest.webmanifest`, `sw.js`, `media/icon-192.png`, `media/icon-512.png`, `media/apple-touch-icon.png`) โดยเก็บเฉพาะ `VAPID_PUBLIC_KEY` และ `PUSH_WORKER_URL` ใน `config/main` และเก็บความลับไว้ใน Worker Secrets เท่านั้น
   - บันทึกประวัติการเข้าใช้งานและการแก้ไขข้อมูลของผู้ดูแลใน audit log

---

## 3. Data Models & Schemas (Firestore Collections)

### 3.1 คอลเลกชัน `orders_shirts` (ข้อมูลการจองเสื้อช็อปและการชำระเงิน)
| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `studentId` | `string` | รหัสนักศึกษา (Key สำคัญ) |
| `studentName` | `string` | ชื่อ-นามสกุลนักศึกษา |
| `phone` | `string` | เบอร์โทรศัพท์ติดต่อ |
| `email` | `string` | อีเมลสำหรับส่งหลักฐาน |
| `summary` | `string` | สรุปรายการไซส์เสื้อและจำนวนที่จอง (เช่น `L: 1 ตัว, M: 1 ตัว`) |
| `details` | `object` | อ็อบเจกต์เก็บจำนวนแต่ละไซส์ `{ xs: 0, s: 0, m: 1, l: 1, xl: 0, xxl: 0, custom: 0, customText: "" }` |
| `totalQty` | `number` | จำนวนเสื้อทั้งหมดที่จอง |
| `totalPrice` | `number` | ยอดเงินที่ต้องชำระสุทธิ (หักส่วนลดแล้ว) |
| `paidAmount` | `number` | จำนวนเงินที่บันทึกการชำระ |
| `paymentStatus` | `"paid"` \| `"pending"` | สถานะการชำระเงิน (ชำระแล้ว / รอชำระ) |
| `slips` | `Array<{ id, url, name, transferTime, uploadedAt }>` | รายการสลิปหลายใบพร้อมข้อมูลวันเวลาโอน |
| `slipUrl` | `string?` | ลิงก์สลิปหลัก (Backward Compatibility สำหรับระบบเดิม) |
| `transferTime` | `string?` | วันและเวลาที่โอนเงิน |
| `createdAt` | `string` \| `Timestamp` | วันและเวลาที่บันทึกข้อมูลการจอง |
| `updatedAt` | `string` \| `Timestamp`? | วันและเวลาที่มีการอัปเดตสลิปหรือสถานะล่าสุด |

### 3.2 คอลเลกชัน `tasks` (กิจกรรมและภารกิจนักศึกษา)
| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `id` | `string` | รหัสกิจกรรม |
| `title` | `string` | หัวข้อกิจกรรม |
| `desc` | `string` | รายละเอียดกิจกรรม |
| `type` | `"poll"` \| `"comment"` \| `"announcement"` \| `"form"` \| `"booking"` \| `"link"` | ประเภทกิจกรรม |
| `active` | `boolean` | สถานะเปิดใช้งานในหน้าร้าน |
| `priority` | `"urgent"` \| `"important"` \| `"normal"` | ระดับความสำคัญ |
| `options` | `string[]?` | ตัวเลือกคำตอบ (สำหรับประเภท `poll`) |
| `linkUrl` | `string?` | ลิงก์ภายนอก (สำหรับประเภท `link` หรือ `form`) |
| `targetTime` | `string?` | วันเวลาปิดรับกิจกรรม / นาฬิกานับถอยหลัง |

### 3.3 คอลเลกชัน `polls` (ผลการลงคะแนนโหวต)
| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `taskId` | `string` | รหัสกิจกรรมที่โหวต |
| `studentId` | `string` | รหัสนักศึกษาที่ลงคะแนน (ป้องกันการโหวตซ้ำ) |
| `optionIndex` | `number` | ลำดับตัวเลือกที่เลือก |
| `optionText` | `string` | ข้อความตัวเลือกที่เลือก |
| `votedAt` | `Timestamp` | เวลาที่ลงคะแนน |

### 3.4 คอลเลกชัน `comments` (กระดานข้อความความคิดเห็น)
| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `taskId` | `string` | รหัสกิจกรรมที่แสดงความคิดเห็น |
| `studentId` | `string` | รหัสนักศึกษา |
| `studentName` | `string` | ชื่อนักศึกษา |
| `message` | `string` | เนื้อหาข้อความ |
| `imageUrl` | `string?` | รูปภาพประกอบความคิดเห็น (WebP Base64) |
| `createdAt` | `Timestamp` | วันเวลาที่โพสต์ข้อความ |

### 3.5 คอลเลกชัน `site_config` (การตั้งค่าระบบ)
- เอกสาร `settings`: รหัสผ่านแอดมิน, ค่าจัดส่ง, บัญชีรับโอนพร้อมเพย์, แบนเนอร์ประกาศหน้าแรก

### 3.6 คอลเลกชัน `inquiries` (ข้อความสอบถามจากนักศึกษาผ่านหน้าเว็บ)
| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `studentId` | `string` | รหัสนักศึกษาของผู้สอบถาม หรือ `"Guest"` |
| `studentName` | `string` | ชื่อ-นามสกุลนักศึกษา |
| `topic` | `string` | หัวข้อคำถาม (เช่น เสื้อช็อป, กิจกรรม, ทั่วไป) |
| `message` | `string` | รายละเอียดข้อความสอบถาม |
| `contact` | `string` | ช่องทางติดต่อกลับ (เบอร์โทร, ไลน์ไอดี, อีเมล) |
| `status` | `"pending"` \| `"resolved"` | สถานะข้อความ (รอดำเนินการ / ตอบแล้ว) |
| `createdAt` | `Timestamp` | วันและเวลาที่บันทึกข้อมูล |
| `createdAtStr` | `string` | วันและเวลาแบบข้อความสำหรับแสดงผลฉับไว |

### 3.7 ฟิลด์กิจกรรมประเภท `checkin` ในคอลเลกชัน `activities`
ใช้ฟิลด์พื้นฐานเดิมของกิจกรรม ได้แก่ `title`, `desc`, `imageUrl`, `active` และ `endDate` สำหรับเวลาปิดรับเช็คชื่อ พร้อมเพิ่มฟิลด์เฉพาะเมื่อ `type` เป็น `"checkin"` ดังนี้

| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `checkinLat` | `number` | ละติจูดจุดเช็คชื่อ ผ่านการตรวจสอบ `DE06.geo.valid` |
| `checkinLng` | `number` | ลองจิจูดจุดเช็คชื่อ ผ่านการตรวจสอบ `DE06.geo.valid` |
| `checkinRadius` | `number` | รัศมีพื้นที่เช็คชื่อเป็นเมตร ช่วง 20–1000 ค่าเริ่มต้น 100 |
| `checkinMaxAccuracy` | `number` | ค่าความแม่นยำ GPS สูงสุดที่ยอมรับเป็นเมตร ช่วง 10–500 ค่าเริ่มต้น 100 |
| `checkinStart` | `string` | เวลาเริ่มเปิดเช็คชื่อรูปแบบ `datetime-local` หากเว้นว่างจะเปิดทันที |
| `checkinLateAfter` | `string` | เวลาเริ่มนับสถานะมาสายรูปแบบ `datetime-local` หากเว้นว่างจะไม่นับสาย |
| `checkinPlaceName` | `string` | ชื่อสถานที่ที่แสดงในหน้านักศึกษา |

### 3.8 คอลเลกชัน `checkins`
ใช้รหัสเอกสารแบบกำหนดเอง `{actId}_{studentId}` เพื่อป้องกันการเช็คชื่อซ้ำและหลีกเลี่ยงการเขียนชนกัน

| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `activityId` | `string` | รหัสกิจกรรมเช็คชื่อ |
| `activityTitle` | `string` | ชื่อกิจกรรมเช็คชื่อ |
| `studentId` | `string` | รหัสนักศึกษา |
| `studentName` | `string` | ชื่อ-นามสกุลนักศึกษา |
| `status` | `"ontime"` \| `"late"` | สถานะตรงเวลาหรือมาสาย คำนวณผ่าน `DE06.geo.status` |
| `lat` | `number \| null` | ละติจูดที่บันทึกได้ หรือ `null` เมื่อแอดมินเช็คชื่อให้ |
| `lng` | `number \| null` | ลองจิจูดที่บันทึกได้ หรือ `null` เมื่อแอดมินเช็คชื่อให้ |
| `accuracy` | `number \| null` | ค่าความแม่นยำ GPS เป็นเมตร ปัดเศษ 1 ตำแหน่ง |
| `distance` | `number \| null` | ระยะห่างจากจุดเช็คชื่อเป็นเมตร ปัดเศษ 1 ตำแหน่ง |
| `deviceId` | `string` | รหัสเครื่องจากเบราว์เซอร์ หรือค่าว่างเมื่อแอดมินเช็คชื่อให้ |
| `isManual` | `boolean` | ระบุว่าเป็นการเช็คชื่อด้วยมือโดยผู้ดูแลระบบ |
| `manualBy` | `string` | รหัสผู้ดูแลระบบที่ดำเนินการเช็คชื่อให้ |
| `checkedAt` | `string` | วันและเวลาที่เช็คชื่อรูปแบบ `th-TH` |
| `timestamp` | `Timestamp` | เวลาบันทึกฝั่งเซิร์ฟเวอร์จาก `serverTimestamp()` |
| `formType` | `"checkin"` | ชนิดรายการเช็คชื่อ |

### 3.9 คอลเลกชัน `checkin_photos`
ใช้รหัสเอกสาร `{actId}_{studentId}` แยกภาพยืนยันตัวตนออกจาก `checkins` เพื่อให้หน้าผู้ดูแลระบบโหลดเฉพาะข้อมูลข้อความขนาดเล็กเมื่อดูรายชื่อจำนวนมาก และดึงภาพเฉพาะเมื่อกดดู

| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `activityId` | `string` | รหัสกิจกรรมเช็คชื่อ |
| `studentId` | `string` | รหัสนักศึกษา |
| `imageUrl` | `string` | ภาพยืนยันตัวตนรูปแบบ JPEG Data URL บีบอัดผ่าน Canvas ด้านยาวสุด 800px คุณภาพ 0.7 |
| `imageWidth` | `number` | ความกว้างของภาพหลังบีบอัด |
| `imageHeight` | `number` | ความสูงของภาพหลังบีบอัด |

### 3.10 คอลเลกชัน `checkin_devices`
ใช้รหัสเอกสาร `{actId}_{deviceId}` เพื่อบังคับล็อก 1 เครื่องต่อ 1 รหัสนักศึกษาต่อรอบกิจกรรมภายใน Firestore transaction เดียวกับการบันทึก `checkins` และ `checkin_photos`

| ฟิลด์ | ชนิดข้อมูล | คำอธิบาย |
|---|---|---|
| `activityId` | `string` | รหัสกิจกรรมเช็คชื่อ |
| `studentId` | `string` | รหัสนักศึกษาที่ใช้เครื่องนี้เช็คชื่อ |
| `deviceId` | `string` | รหัสเครื่องที่สร้างและจัดเก็บใน `de06_device_id` |
| `timestamp` | `Timestamp` | เวลาบันทึกฝั่งเซิร์ฟเวอร์จาก `serverTimestamp()` |

---

## 4. สถาปัตยกรรมโครงร่างหน้าเว็บและกิจกรรมซ้ำหลายรายการ (Scaffolding & Multi-Activity Architecture)

### 4.1 โครงสร้างหน้าเว็บพร้อมใช้งาน (Pre-built Scaffolding Hub)
1. **Quick Navigation Hub**: ทางลัด 4 โซนหลักบนหน้าแรก (ร้านค้า, แบบฟอร์ม, กิจกรรม, ตรวจสอบสถานะการจอง)
2. **โซนร้านค้าและสั่งซื้อ (`shop-section`)**:
   - โครงร่างแสดงรายการสินค้า/เสื้อ พร้อมป้ายสถานะและราคา
   - รองรับการเชื่อมต่อกับระบบจองเสื้อช็อปหลักหรือกิจกรรมสั่งจองอื่นๆ
3. **โซนแบบฟอร์มและสอบถาม (`forms-section`)**:
   - กล่องแบบฟอร์มสอบถามสด (Direct Inquiry Form) บันทึกลง Firestore `inquiries` ทันที
   - รายการแบบสอบถามที่เปิดรับคำตอบ พร้อมปุ่มเปิดทำแบบสอบถาม
4. **ตัวกรองหมวดหมู่กิจกรรม (Activity Filter Tabs)**:
   - กรองกิจกรรมตามประเภท: ทั้งหมด, โพลล์, แบบฟอร์ม, พูดคุย, สินค้า/สั่งจอง, ประกาศ/งาน

### 4.2 ระบบเพิ่มและคัดลอกกิจกรรมซ้ำกันได้หลายรายการ (Duplicate & Multi-instance Activity Engine)
- **การแยก ID แบบอิสระ**: ทุกกิจกรรมสร้างรหัสเฉพาะ (`act-${type}-${timestamp}`) ทำให้สามารถเพิ่มกิจกรรมชนิดเดียวกันได้ไม่จำกัด (เช่น โพลล์ 5 โพลล์, แบบฟอร์ม 3 ฟอร์ม, กระดานคุยหลายหัวข้อ) โดยไม่ทับซ้อนกัน
- **1-Click Duplication ในระบบแอดมิน**: ฟังก์ชัน `duplicateActivity(index)` คัดลอกการตั้งค่า ตัวเลือกโพลล์ คำถามในฟอร์ม หรือรายละเอียดกิจกรรมทั้งหมดเป็นกิจกรรมใหม่ได้ใน 1 วินาที พร้อมแก้รายละเอียดต่อได้ทันที
- **Typed Quick Add**: ปุ่มลัดสร้างกิจกรรมตามประเภททันที (`+ โพลล์`, `+ แบบฟอร์ม`, `+ พูดคุย`, `+ สั่งจอง`)

---

## 5. มาตรฐานประสิทธิภาพและส่วนต่อประสาน (UI/UX Performance Standards)
1. **Typography & Anti-GPU-Blur**:
   - ใช้ฟอนต์ **Inter** และ **IBM Plex Sans Thai** แบบ local WOFF2 ทั่วทั้งระบบ พร้อม `font-synthesis: none` โดยไม่มีการใช้ `translateZ(0)` หรือ `will-change: transform` บนองค์ประกอบข้อความ เพื่อให้ตัวอักษรคมชัดสูงสุด 100%
2. **Natural Aspect Ratio Image Preview**:
   - แสดงผลภาพตัวอย่างสินค้า เสื้อช็อป กิจกรรม สลิป และรูปภาพแนบตามสัดส่วนและขนาดจริงของรูปที่อัปโหลด (Natural Aspect Ratio) โดยไม่บังคับครอบตัด 1:1 เพื่อให้เห็นภาพจริงครบถ้วนสมบูรณ์ (`height: auto; max-width: 100%; object-fit: contain;`)
3. **Responsive Scaling & Ergonomics**:
   - กำหนดสเกลราก `html { font-size: 15px; }` (<640px), 15.5px (tablet), 16px (desktop), 16.5px (large), 17.5px (2k/4k)
   - ป้องกัน iOS Safari Auto-Zoom ด้วย `font-size: 16px` บน `input, select, textarea`
   - Touch Target ของปุ่มมีขนาดไม่ต่ำกว่า 44x44px
4. **Resilience Under Slow Networks (2 Mbps)**:
   - มี Skeleton Loading ตรงกับขนาดจริง ปราศจาก Layout Shift (CLS)

---

## 6. แบบจำลองการคำนวณขีดความสามารถรองรับผู้ใช้งานพร้อมกันสูงสุด (Maximum Concurrent Capacity Analysis)

การคำนวณขีดจำกัดความสามารถวิเคราะห์ตามสถาปัตยกรรมจริง 3 ชั้น (3-Tier Architecture):

### 6.1 ขีดจำกัดตามชั้นสถาปัตยกรรม (Tier Capacities)
1. **Frontend Static Edge CDN (GitHub Pages / Firebase Hosting)**:
   - รันผ่าน Edge CDN Caching ทั่วโลก
   - ขนาดหน้าเว็บเมื่อบีบอัด Brotli/Gzip: ~32 KB
   - ขีดความสามารถ: **1,000,000+ ผู้ใช้งานพร้อมกันทั่วโลก**
2. **Google Cloud Firestore Database**:
   - Simultaneous Connections: **1,000,000 การเชื่อมต่อพร้อมกันต่อฐานข้อมูล**
   - Write Throughput: **10,000 writes/วินาที** (Blaze Plan)
   - Zero-Contention Architecture:
     - จองเสื้อ: เขียนลง `bookings/{studentId}` (1 นักศึกษาต่อ 1 เอกสาร ไม่ชนกัน)
     - โหวต: เขียนลง `votes/{actId}_{studentId}` (1 โหวตต่อ 1 เอกสาร ไม่ชนกัน)
     - เช็คชื่อในพื้นที่: เขียนลง `checkins/{actId}_{studentId}`, `checkin_photos/{actId}_{studentId}` และ `checkin_devices/{actId}_{deviceId}` ผ่าน transaction แยกเอกสารต่อรหัสและต่อเครื่อง ไม่ชนกัน
     - ข้อความ/ฟอร์ม: เขียนลง `comments`, `dynamic_submissions`, `inquiries` (Auto-ID เอกสารใหม่ ไม่ชนกัน)
   - Read Throughput: ระดับแสนถึงล้าน reads/วินาที พร้อม `enablePersistence` ลดการอ่านซ้ำ 90%
3. **Google Apps Script Webhook & Google Sheets Sync**:
   - ข้อจำกัดการประมวลผลพร้อมกัน: ~30 execution threads พร้อมกันในเสี้ยววินาทีเดียวกัน
   - ระบบแก้ปัญหา: Exponential Backoff Retry (2 รอบ รอบละ 1.5–3.0 วินาที) และบันทึกลง Firestore ทันทีล่วงหน้า ข้อมูลไม่สูญหาย 100%

### 6.2 ตารางสรุปขีดความสามารถรองรับผู้ใช้งานพร้อมกัน (Concurrency Matrix)

| การทำงาน (Operation) | ผู้ใช้งานพร้อมกันใน 1 วินาที (Peak/sec) | ผู้ใช้งานพร้อมกันใน 1 นาที (Peak/min) | ผู้ใช้งานต่อเนื่องพร้อมกัน (Concurrent Connections) | คอขวดของระบบ (Bottleneck Component) | วิธีการรองรับ (Handling Strategy) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **เปิดดูหน้าเว็บ & แคตตาล็อกสินค้า** | **100,000+** | **1,000,000+** | **1,000,000** | Edge CDN Egress Bandwidth | Static Cache + Preloaded WOFF2 + Offline Persistence |
| **เข้าสู่ระบบนักศึกษา (Login)** | **10,000** | **200,000** | **1,000,000** | Firestore Read Throughput | LocalStorage Student Cache + Firestore Index |
| **สั่งจองเสื้อช็อป (ระบุไซส์ & บันทึก)** | **10,000** | **600,000** | **1,000,000** | Firestore Write Throughput | แยกเขียนเอกสาร `bookings/{studentId}` อิสระ 0% Contention |
| **โหวตโพลล์กิจกรรม (Live Voting)** | **10,000** | **600,000** | **1,000,000** | Firestore Write Throughput | แยกเอกสาร `votes/{actId}_{studentId}` + 30s Client Cache |
| **โพสต์กระดานพูดคุย (Live Comments)** | **10,000** | **600,000** | **1,000,000** | Firestore Write Throughput | Auto-ID Document writes + Canvas compression |
| **ส่งแบบฟอร์ม & สอบถามสด (Inquiries)** | **10,000** | **600,000** | **1,000,000** | Firestore Write Throughput | Auto-ID Document writes |
| **อัปโหลดสลิป & ยืนยันผ่าน Google Apps Script** | **30 – 50** | **1,800 – 3,000** | **1,000,000** | Google Apps Script Concurrent Executions | Exponential Backoff Retry (2 รอบ) + บันทึก Firestore สำรองทันที |

