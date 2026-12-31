import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useConfig } from '../../contexts/ConfigContext';
import { useLightbox } from '../../contexts/LightboxContext';
import {
  calculateShirtBooking,
  EXTRA_PRICE,
  extractBookingSizes,
  PRICE_PER_SHIRT
} from '../../lib/pricing';
import { copyTextWithFallback, runtime, uiMotion } from '../../lib/runtime';
import { time } from '../../lib/time';
import {
  getStudentBooking,
  mergeBookingSlipsTransaction,
  saveShirtBooking
} from '../../services/bookingService';
import { isActivityOpenNow } from '../../services/configService';
import { sendEmailReceipt } from '../../services/sheetsService';
import type { Activity } from '../../types/activity';
import type { SlipEntry } from '../../types/booking';
import { MultiSlipUploader, type MultiSlipStatusMeta } from '../common/MultiSlipUploader';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';
import { StatusBanner } from '../ui/StatusBanner';
import { Stepper } from '../ui/Stepper';

export interface DeShopBookingEngineProps {
  task: Activity;
}

type BookingStep = 'booking' | 'upload' | 'done';

const STANDARD_SIZES = [
  { key: 'xs', label: 'XS', inputId: 'qty-xs' },
  { key: 's', label: 'S', inputId: 'qty-s' },
  { key: 'm', label: 'M', inputId: 'qty-m' },
  { key: 'l', label: 'L', inputId: 'qty-l' },
  { key: 'xl', label: 'XL', inputId: 'qty-xl' },
  { key: 'xxl', label: '2XL', inputId: 'qty-xxl' }
] as const;

const DEFAULT_SLIP_META: MultiSlipStatusMeta = {
  hasUploading: false,
  hasError: false,
  readyCount: 0,
  totalCount: 0,
  allReady: false
};

export const DeShopBookingEngine: React.FC<DeShopBookingEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const { appConfig } = useConfig();
  const { openLightbox } = useLightbox();
  const location = useLocation();
  const navigate = useNavigate();

  const initialStep: BookingStep = useMemo(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('mode') === 'reupload' || location.hash === '#upload') return 'upload';
    if (location.hash === '#done') return 'done';
    return 'booking';
  }, [location.hash, location.search]);

  const [step, setStep] = useState<BookingStep>(initialStep);
  const [sizes, setSizes] = useState({ xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, otherNum: 0 });
  const [otherText, setOtherText] = useState('');
  const [existingBooking, setExistingBooking] = useState<Record<string, unknown> | null>(null);
  const [confirmedTotalPrice, setConfirmedTotalPrice] = useState<number | null>(null);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [slips, setSlips] = useState<SlipEntry[]>([]);
  const [slipsMeta, setSlipsMeta] = useState<MultiSlipStatusMeta>(DEFAULT_SLIP_META);
  const [savingBooking, setSavingBooking] = useState(false);
  const [submittingSlips, setSubmittingSlips] = useState(false);
  const [stepError, setStepError] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [copyFeedback, setCopyFeedback] = useState<'success' | 'error' | null>(null);
  const [receiptStatus, setReceiptStatus] = useState('');

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setStep(initialStep);
  }, [initialStep]);

  useEffect(() => {
    let active = true;
    const targetId = studentId;
    if (!targetId) return;
    setExistingBooking(null);
    setConfirmedTotalPrice(null);
    setPhone('');
    setEmail('');
    setStepError('');
    setUploadError('');

    void getStudentBooking(targetId)
      .then(data => {
        if (!active || studentIdRef.current !== targetId || !data) return;
        setExistingBooking(data);
        const extracted = extractBookingSizes(data);
        if (extracted.totalQty > 0) {
          setSizes({
            xs: extracted.xs,
            s: extracted.s,
            m: extracted.m,
            l: extracted.l,
            xl: extracted.xl,
            xxl: extracted.xxl,
            otherNum: extracted.otherNum
          });
          if (extracted.otherText) {
            setOtherText(extracted.otherText.replace(/\s*\(\d+\s*ตัว\)$/, '').trim());
          }
        }
        if (Number.isFinite(Number(data.totalPrice)) && Number(data.totalPrice) > 0) {
          setConfirmedTotalPrice(Number(data.totalPrice));
        }
        if (typeof data.phone === 'string' && data.phone) setPhone(data.phone);
        if (typeof data.email === 'string' && data.email) setEmail(data.email);
      })
      .catch(() => {
        // Non-blocking prefill
      });

    return () => {
      active = false;
    };
  }, [studentId]);

  const calc = useMemo(
    () =>
      calculateShirtBooking({
        ...sizes,
        otherText
      }),
    [sizes, otherText]
  );

  const displayPayAmount =
    confirmedTotalPrice !== null && calc.totalQty === 0
      ? confirmedTotalPrice
      : calc.totalQty > 0
        ? calc.totalPrice
        : confirmedTotalPrice || 0;

  const ppNumber = useMemo(() => {
    const raw = String(appConfig.PROMPTPAY_NUMBER || '').replace(/[^0-9]/g, '');
    if (raw.length === 9) return '0' + raw;
    return raw || '0643040487';
  }, [appConfig.PROMPTPAY_NUMBER]);

  const accName = String(appConfig.ACCOUNT_NAME || '').trim() || 'นายพิชยะ ประจิตต์';
  const bankName = String(appConfig.BANK_NAME || '').trim() || 'ธนาคารกสิกรไทย';

  const handleSlipsChange = useCallback((nextSlips: SlipEntry[], meta: MultiSlipStatusMeta) => {
    setSlips(nextSlips);
    setSlipsMeta(meta);
    setUploadError('');
  }, []);

  const handleCopyPromptPay = async () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    const ok = await copyTextWithFallback(ppNumber);
    setCopyFeedback(ok ? 'success' : 'error');
    copyTimerRef.current = setTimeout(() => setCopyFeedback(null), 2000);
  };

  const handleSaveBookingStep = async () => {
    const identity = studentId;
    if (!identity) return;
    setStepError('');
    if (navigator.onLine === false) {
      setStepError('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
      return;
    }
    if (calc.totalQty <= 0) {
      setStepError('กรุณาเลือกเสื้ออย่างน้อย 1 ตัว');
      return;
    }

    const lockKey = `student:booking:${identity}`;
    if (!runtime.lock(lockKey)) return;
    setSavingBooking(true);

    try {
      if (task?.endDate) {
        await time.sync();
        if (studentIdRef.current !== identity) return;
        if (!isActivityOpenNow(task)) {
          setStepError('กิจกรรมนี้ปิดรับแล้ว');
          return;
        }
      }

      const saved = await saveShirtBooking({
        studentId: identity,
        studentName,
        quantities: { ...sizes, otherText }
      });
      if (studentIdRef.current !== identity) return;
      setConfirmedTotalPrice(saved.totalPrice);
      setStep('upload');
      runtime.scrollTop = 0;
      window.scrollTo({ top: 0, behavior: uiMotion.reduced() ? 'auto' : 'smooth' });
    } catch (err) {
      if (studentIdRef.current === identity) {
        setStepError(err instanceof Error ? err.message : 'ส่งข้อมูลไม่สำเร็จ');
      }
    } finally {
      runtime.unlock(lockKey);
      setSavingBooking(false);
    }
  };

  const handleFinalizePayment = async () => {
    const identity = studentId;
    if (!identity) return;
    setUploadError('');
    if (navigator.onLine === false) {
      setUploadError('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
      return;
    }

    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();
    if (!cleanPhone) {
      setUploadError('กรุณากรอกเบอร์โทรศัพท์');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setUploadError('กรุณากรอกอีเมลให้ถูกต้อง');
      return;
    }
    if (slipsMeta.hasUploading) {
      setUploadError('กำลังอัปโหลดสลิป กรุณารอสักครู่');
      return;
    }
    if (slips.length === 0 || !slipsMeta.allReady) {
      setUploadError('กรุณาแนบสลิปและรอให้อัปโหลดเสร็จสมบูรณ์พร้อมระบุเวลาโอน');
      return;
    }

    const lockKey = `student:booking:upload:${identity}`;
    if (!runtime.lock(lockKey)) return;
    setSubmittingSlips(true);

    try {
      if (task?.endDate) {
        await time.sync();
        if (studentIdRef.current !== identity) return;
        if (!isActivityOpenNow(task)) {
          setUploadError('กิจกรรมนี้ปิดรับแล้ว');
          return;
        }
      }

      const merged = await mergeBookingSlipsTransaction({
        studentId: identity,
        getCurrentStudentId: () => studentIdRef.current,
        phone: cleanPhone,
        email: cleanEmail,
        newSlips: slips
      });
      if (studentIdRef.current !== identity) return;

      const slipUrlsJoined = merged.slipUrls.join('\n');
      const primaryUrl = merged.slipsData[0]?.fileUrl || merged.slipsData[0]?.imageUrl || '';

      setReceiptStatus('กำลังส่งใบเสร็จยืนยัน...');
      setStep('done');
      window.scrollTo({ top: 0, behavior: uiMotion.reduced() ? 'auto' : 'smooth' });

      void sendEmailReceipt({
        studentId: identity,
        studentName,
        orderSummary: merged.orderSummary,
        totalPrice: merged.totalPrice,
        email: cleanEmail,
        transferDateTime: merged.overallTransferDateTime,
        fileUrl: slipUrlsJoined || primaryUrl,
        slipUrls: slipUrlsJoined
      })
        .then(() => {
          if (studentIdRef.current === identity) {
            setReceiptStatus('ส่งใบเสร็จยืนยันแล้ว');
          }
        })
        .catch(() => {
          if (studentIdRef.current === identity) {
            setReceiptStatus('บันทึกการจองแล้ว แต่ยังยืนยันการส่งใบเสร็จไม่ได้');
          }
        });
    } catch (err) {
      if (studentIdRef.current === identity) {
        setUploadError(err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการบันทึกสลิป');
      }
    } finally {
      runtime.unlock(lockKey);
      setSubmittingSlips(false);
    }
  };

  const existingSlipCount = existingBooking
    ? Array.isArray(existingBooking.slips)
      ? existingBooking.slips.length
      : Array.isArray(existingBooking.slipUrls)
        ? existingBooking.slipUrls.length
        : existingBooking.slipImageUrl || existingBooking.slipFileUrl || existingBooking.slipUrl
          ? 1
          : 0
    : 0;

  return (
    <div id="de-shop-booking-engine">
      <div className="booking-stepper-header" role="list" aria-label="ขั้นตอนการสั่งจองเสื้อช็อป">
        <div
          role="listitem"
          className={`booking-stepper-item${step === 'booking' ? ' is-active' : ' is-done'}`}
        >
          <span className="booking-stepper-num">
            {step === 'booking' ? '1' : <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
          </span>
          <span>1. เลือกไซส์</span>
        </div>
        <div
          role="listitem"
          className={`booking-stepper-item${step === 'upload' ? ' is-active' : step === 'done' ? ' is-done' : ''}`}
        >
          <span className="booking-stepper-num">
            {step === 'done' ? <Check size={14} strokeWidth={1.75} aria-hidden="true" /> : '2'}
          </span>
          <span>2. ชำระเงินและแนบสลิป</span>
        </div>
        <div
          role="listitem"
          className={`booking-stepper-item${step === 'done' ? ' is-active' : ''}`}
        >
          <span className="booking-stepper-num">3</span>
          <span>3. เสร็จสมบูรณ์</span>
        </div>
      </div>

      {step === 'booking' && (
        <div id="booking-section" className="section active">
          <div className="page-header">
            <h1>{runtime.stripEmojis(task.title || 'สั่งจองเสื้อช็อป DE 06')}</h1>
            <p className="page-subtitle">
              ผู้จอง <span id="studentName" className="student-name-accent">{studentName || studentId}</span>
            </p>
          </div>

          {existingBooking && (
            <div style={{ marginBottom: '1rem', textAlign: 'left' }}>
              <StatusBanner
                variant={existingSlipCount > 0 ? 'success' : 'warning'}
                title={
                  existingSlipCount > 0
                    ? `มีรายการจองเดิมแล้ว · แนบสลิปแล้ว ${existingSlipCount} ใบ`
                    : 'มีรายการจองเดิมที่รอแนบสลิป'
                }
                description={
                  existingBooking.summary
                    ? `รายการเดิม: ${String(existingBooking.summary)} · ยอด ${Number(existingBooking.totalPrice || 0).toLocaleString('th-TH')} บาท`
                    : undefined
                }
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setStep('upload')}
                    trailingIcon={<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {existingSlipCount > 0 ? 'เพิ่มสลิป' : 'ไปชำระเงิน'}
                  </Button>
                }
              />
            </div>
          )}

          <div className="responsive-two-col">
            <div>
              <div className="shirt-gallery">
                <SafeImage
                  src="/755732903_3416811905158788_5651129749747833900_n.jpg"
                  srcSet="/media/product-0-320.webp 320w, /media/product-0-640.webp 640w, /media/product-0-960.webp 960w"
                  sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem"
                  width={1129}
                  height={1451}
                  alt="ภาพประกอบเสื้อช็อป DE 06 ด้านหน้า"
                  lightbox
                  lightboxTitle="เสื้อช็อป DE 06"
                  className="shirt-preview"
                />
                <SafeImage
                  src="/IMG_3102.jpeg"
                  srcSet="/media/product-1-320.webp 320w, /media/product-1-640.webp 640w, /media/product-1-960.webp 960w"
                  sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem"
                  width={1129}
                  height={1451}
                  alt="ภาพประกอบเสื้อช็อป DE 06 ตารางไซส์"
                  lightbox
                  lightboxTitle="ตารางไซส์เสื้อช็อป DE 06"
                  className="shirt-preview"
                />
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="ดูภาพขนาดใหญ่เสื้อช็อป DE 06"
                  onClick={() =>
                    openLightbox('/07E47613-B049-450F-9185-E6C68EF5604E.jpeg', 'ภาพประกอบเสื้อช็อป DE 06')
                  }
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      openLightbox('/07E47613-B049-450F-9185-E6C68EF5604E.jpeg', 'ภาพประกอบเสื้อช็อป DE 06');
                    }
                  }}
                >
                  <SafeImage
                    src="/Pre-order shirt de06 - 3.png"
                    srcSet="/media/product-3-320.webp 320w, /media/product-3-640.webp 640w, /media/product-3-960.webp 960w"
                    sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem"
                    width={1080}
                    height={1350}
                    alt="ภาพประกอบเสื้อช็อป DE 06 รายละเอียดเพิ่มเติม"
                    className="shirt-preview"
                  />
                </div>
              </div>
              <p className="booking-price-note">
                ราคาตัวละ <span id="show-price" className="booking-price-num">{PRICE_PER_SHIRT}</span> บาท
                <span className="booking-discount-note">จอง 2 ตัวขึ้นไป ลด 10 บาท</span>
              </p>
            </div>

            <div>
              <div className="size-grid-container">
                {STANDARD_SIZES.map(sz => (
                  <div key={sz.key} className="size-row">
                    <label htmlFor={sz.inputId}>{sz.label}</label>
                    <Stepper
                      inputId={sz.inputId}
                      value={sizes[sz.key]}
                      min={0}
                      max={999}
                      ariaLabel={`จำนวนไซส์ ${sz.label}`}
                      decrementLabel={`ลดจำนวนไซส์ ${sz.label}`}
                      incrementLabel={`เพิ่มจำนวนไซส์ ${sz.label}`}
                      onChange={val => {
                        setStepError('');
                        setSizes(prev => ({ ...prev, [sz.key]: val }));
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="custom-size-box">
                <label htmlFor="qty-other-text" className="custom-size-label">
                  ไซส์ 3XL ขึ้นไป เพิ่มตัวละ {EXTRA_PRICE} บาท
                </label>
                <div className="custom-size-inputs">
                  <input
                    type="text"
                    id="qty-other-text"
                    placeholder="เช่น 3XL, 4XL"
                    value={otherText}
                    maxLength={80}
                    onChange={e => setOtherText(e.target.value)}
                  />
                  <Stepper
                    inputId="qty-other-num"
                    value={sizes.otherNum}
                    min={0}
                    max={999}
                    ariaLabel="จำนวนไซส์พิเศษ"
                    decrementLabel="ลดจำนวนไซส์พิเศษ"
                    incrementLabel="เพิ่มจำนวนไซส์พิเศษ"
                    onChange={val => {
                      setStepError('');
                      setSizes(prev => ({ ...prev, otherNum: val }));
                    }}
                  />
                </div>
              </div>

              <div className="price-box">
                <div className="price-box-qty">
                  จำนวนรวม <span id="total-qty">{calc.totalQty}</span> ตัว
                </div>
                <div className="price-box-total">
                  ยอดชำระ <span id="total-price">{calc.totalPrice.toLocaleString('th-TH')}</span> บาท
                </div>
              </div>

              {stepError && (
                <p className="error" role="alert">
                  {stepError}
                </p>
              )}

              <div className="nav-group">
                <Button
                  variant="secondary"
                  icon={<ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={() => navigate('/')}
                >
                  หน้าหลัก
                </Button>
                <Button
                  id="btnBook"
                  variant="primary"
                  loading={savingBooking}
                  loadingLabel="กำลังบันทึก..."
                  trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={handleSaveBookingStep}
                >
                  ถัดไป
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 'upload' && (
        <div id="upload-section" className="section active">
          <div className="page-header">
            <h2>ชำระเงินผ่านบัญชีธนาคาร</h2>
          </div>

          <div className="responsive-two-col">
            <div>
              <div className="payment-box">
                <div className="payment-label">ยอดชำระ</div>
                <div className="payment-amount">
                  <span id="pay-amount">{displayPayAmount.toLocaleString('th-TH')}</span> บาท
                </div>
                <SafeImage
                  src="/IMG_3131.jpeg"
                  srcSet="/media/product-2-320.webp 320w, /media/product-2-640.webp 640w"
                  sizes="(max-width: 639px) 90vw, (max-width: 1023px) 45vw, 32rem"
                  width={885}
                  height={1200}
                  alt="คิวอาร์โค้ดชำระเงิน DE 06"
                  lightbox
                  lightboxTitle="คิวอาร์โค้ดชำระเงิน DE 06"
                  className="shirt-preview payment-qr-img"
                />
                <div className="payment-meta-row">
                  <span>ชื่อบัญชี</span>
                  <span id="show-acc-name" className="payment-meta-val">{accName}</span>
                </div>
                <div className="payment-meta-row">
                  <span>เลขบัญชี / พร้อมเพย์</span>
                  <span id="show-pp-number" className="payment-meta-val">{ppNumber}</span>
                </div>
                <div className="payment-meta-row">
                  <span>ธนาคาร</span>
                  <span id="show-bank-name" className="payment-meta-val">{bankName}</span>
                </div>
                <Button
                  id="btnCopyPromptPay"
                  variant="secondary"
                  block
                  className="payment-copy-btn"
                  feedback={copyFeedback}
                  feedbackLabel={copyFeedback === 'success' ? 'คัดลอกแล้ว' : 'คัดลอกไม่สำเร็จ'}
                  icon={<Copy size={16} strokeWidth={1.75} aria-hidden="true" />}
                  onClick={handleCopyPromptPay}
                >
                  คัดลอกพร้อมเพย์
                </Button>
              </div>
            </div>

            <div>
              <div className="contact-box">
                <label htmlFor="contact-phone">ข้อมูลติดต่อกลับ</label>
                <input
                  type="tel"
                  id="contact-phone"
                  placeholder="เบอร์โทรศัพท์"
                  aria-label="เบอร์โทรศัพท์"
                  autoComplete="tel"
                  value={phone}
                  disabled={submittingSlips}
                  onChange={e => setPhone(e.target.value)}
                />
                <label htmlFor="contact-email" className="sr-only">
                  อีเมล
                </label>
                <input
                  type="email"
                  id="contact-email"
                  placeholder="อีเมล"
                  aria-label="อีเมล"
                  autoComplete="email"
                  value={email}
                  disabled={submittingSlips}
                  onChange={e => setEmail(e.target.value)}
                />
              </div>

              <MultiSlipUploader
                mode="booking"
                studentId={studentId}
                allowInlineFallback={false}
                inputId="slipFileInput"
                disabled={submittingSlips}
                onSlipsChange={handleSlipsChange}
              />

              <Button
                id="btnUpload"
                variant="success"
                block
                disabled={!slipsMeta.allReady || submittingSlips}
                loading={submittingSlips}
                loadingLabel="กำลังบันทึก..."
                icon={
                  slipsMeta.allReady ? (
                    <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                  ) : slipsMeta.hasUploading ? (
                    <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
                  ) : undefined
                }
                onClick={handleFinalizePayment}
              >
                {slipsMeta.totalCount === 0
                  ? 'แนบสลิปก่อนยืนยัน'
                  : slipsMeta.hasUploading
                    ? 'กำลังอัปโหลดสลิป...'
                    : slipsMeta.hasError
                      ? 'สลิปไม่สำเร็จ กรุณาแก้ไข'
                      : `ยืนยันชำระเงิน · ${slips.length} ใบ`}
              </Button>

              <Button
                variant="secondary"
                block
                className="booking-back-step-btn"
                disabled={submittingSlips}
                icon={<ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => setStep('booking')}
              >
                แก้ไขรายการ
              </Button>

              <div id="uploadMsg" className="error booking-upload-msg" role="status" aria-live="polite">
                {uploadError ? (
                  <span className="activity-inline-err">{uploadError}</span>
                ) : slipsMeta.hasUploading ? (
                  <span className="activity-inline-warn">
                    <Clock size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      กำลังอัปโหลดสลิป {slipsMeta.readyCount}/{slipsMeta.totalCount}...
                    </span>
                  </span>
                ) : slipsMeta.hasError ? (
                  <span className="activity-inline-err">
                    บางสลิปอัปโหลดไม่สำเร็จ กรุณาลองใหม่หรือลบออก
                  </span>
                ) : slipsMeta.allReady ? (
                  <span className="activity-inline-ok">
                    <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>พร้อมส่งแล้ว {slips.length} ใบ</span>
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div id="done-section" className="section active done-section-wrap">
          <p id="receipt-status" className="data-status" role="status">
            {receiptStatus}
          </p>
          <div className="done-icon-circle" aria-hidden="true">
            <CheckCircle2 size={36} strokeWidth={1.75} />
          </div>
          <h2 className="done-heading">บันทึกการจองและสลิปแล้ว</h2>
          <div className="nav-group" style={{ marginTop: '1.25rem' }}>
            <Button variant="secondary" onClick={() => navigate('/history')}>
              ดูประวัติและสลิป
            </Button>
            <Button variant="success" onClick={() => navigate('/')}>
              กลับหน้าหลัก
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
