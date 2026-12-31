import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Clock, Copy } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useConfig } from '../../contexts/ConfigContext';
import { isActivityOpenNow } from '../../services/configService';
import {
  createProductOrder,
  loadPendingProductOrder,
  saveProductPaymentSlips
} from '../../services/activityService';
import { syncRowToMasterSheet } from '../../services/sheetsService';
import { productOptions, productQuote } from '../../lib/pricing';
import { copyTextWithFallback, runtime, uiMotion } from '../../lib/runtime';
import { formatBangkokNow, time } from '../../lib/time';
import type { Activity } from '../../types/activity';
import type { SlipEntry } from '../../types/booking';
import { CountdownTimer } from '../common/CountdownTimer';
import { MultiSlipUploader, type MultiSlipStatusMeta } from '../common/MultiSlipUploader';
import { SafeImage } from '../common/SafeImage';
import { Button } from '../ui/Button';
import { StatusBanner } from '../ui/StatusBanner';
import { Stepper } from '../ui/Stepper';

export interface ProductOrderEngineProps {
  task: Activity;
}

const PRODUCT_SHEET_HEADERS = [
  'รหัสนักศึกษา',
  'ชื่อ-สกุล',
  'แบบสินค้า',
  'สี',
  'ไซส์',
  'จำนวน',
  'ราคาต่อชิ้น',
  'ยอดสั่งซื้อ',
  'สถานะ',
  'สลิปชำระเงิน',
  'วัน-เวลาที่ส่ง'
];

const DEFAULT_SLIP_META: MultiSlipStatusMeta = {
  hasUploading: false,
  hasError: false,
  readyCount: 0,
  totalCount: 0,
  allReady: false
};

export const ProductOrderEngine: React.FC<ProductOrderEngineProps> = ({ task }) => {
  const { studentId, studentName } = useAuth();
  const { appConfig } = useConfig();
  const navigate = useNavigate();

  const designOpts = useMemo(() => productOptions(task.designs), [task.designs]);
  const colorOpts = useMemo(() => productOptions(task.colors), [task.colors]);
  const sizeOpts = useMemo(() => {
    const opts = productOptions(task.sizes);
    if (task.hasCustomSize) opts.push('ไซส์พิเศษ');
    return opts;
  }, [task.hasCustomSize, task.sizes]);

  const maxQty = Math.max(1, Number(task.maxQuantity) || 99);

  const [step, setStep] = useState<'select' | 'payment' | 'done'>('select');
  const [designs, setDesigns] = useState('');
  const [colors, setColors] = useState('');
  const [sizes, setSizes] = useState('');
  const [customSize, setCustomSize] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState('');

  const [pendingOrder, setPendingOrder] = useState<{ docId: string; data: Record<string, unknown> } | null>(null);
  const [activeOrderDocId, setActiveOrderDocId] = useState('');
  const [activeFormData, setActiveFormData] = useState<Record<string, string | number>>({});
  const [activeTotalPrice, setActiveTotalPrice] = useState(0);

  const [slips, setSlips] = useState<SlipEntry[]>([]);
  const [slipsMeta, setSlipsMeta] = useState<MultiSlipStatusMeta>(DEFAULT_SLIP_META);
  const [phone, setPhone] = useState('');
  const [payMsg, setPayMsg] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);
  const [paidSlipCount, setPaidSlipCount] = useState(0);
  const [copyFeedback, setCopyFeedback] = useState<'success' | 'error' | null>(null);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const identity = studentId;
    if (!identity || !task.id) return;
    setPendingOrder(null);
    void loadPendingProductOrder(task.id, identity)
      .then(res => {
        if (active && studentIdRef.current === identity) setPendingOrder(res);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, [studentId, task.id]);

  const quoteResult = useMemo(() => {
    try {
      const q = productQuote(
        task,
        { designs, colors, sizes, customSize },
        quantity,
        true
      );
      return { ok: true as const, quote: q, error: '' };
    } catch (err) {
      return {
        ok: false as const,
        quote: null,
        error: err instanceof Error ? err.message : 'เลือกสินค้าเพื่อดูยอดสั่งซื้อ'
      };
    }
  }, [colors, customSize, designs, quantity, sizes, task]);

  const hasSale =
    task.salePrice !== '' && task.salePrice != null && Number(task.salePrice) < Number(task.price);
  const displayPrice = hasSale ? Number(task.salePrice) : Number(task.price || 0);

  const ppNumber = useMemo(() => {
    const raw = String(appConfig.PROMPTPAY_NUMBER || '').replace(/[^0-9]/g, '');
    if (raw.length === 9) return '0' + raw;
    return raw || '0643040487';
  }, [appConfig.PROMPTPAY_NUMBER]);
  const accName = String(appConfig.ACCOUNT_NAME || '').trim() || 'นายพิชยะ ประจิตต์';
  const bankName = String(appConfig.BANK_NAME || '').trim() || 'ธนาคารกสิกรไทย';

  const basePayloadBytes = useMemo(() => {
    const sample = JSON.stringify({
      formData: activeFormData,
      contactPhone: phone.trim(),
      status: 'paid'
    });
    return typeof Blob === 'function' ? new Blob([sample]).size : sample.length;
  }, [activeFormData, phone]);

  const handleSlipsChange = useCallback((nextSlips: SlipEntry[], meta: MultiSlipStatusMeta) => {
    setSlips(nextSlips);
    setSlipsMeta(meta);
    setPayMsg('');
  }, []);

  const handleCopyPromptPay = async () => {
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    const ok = await copyTextWithFallback(ppNumber);
    setCopyFeedback(ok ? 'success' : 'error');
    copyTimerRef.current = setTimeout(() => setCopyFeedback(null), 2000);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const identity = studentId;
    if (!identity) return;
    setOrderMessage('');

    if (designOpts.length && !designs) {
      setOrderMessage('กรุณาเลือกแบบสินค้า');
      return;
    }
    if (colorOpts.length && !colors) {
      setOrderMessage('กรุณาเลือกสี');
      return;
    }
    if (sizeOpts.length && !sizes) {
      setOrderMessage('กรุณาเลือกไซส์');
      return;
    }
    if (sizes === 'ไซส์พิเศษ' && !customSize.trim()) {
      setOrderMessage('กรุณาระบุรายละเอียดไซส์พิเศษ');
      return;
    }
    if (!quoteResult.ok || !quoteResult.quote) {
      setOrderMessage(quoteResult.error || 'กรุณาตรวจสอบข้อมูลสินค้า');
      return;
    }
    if (navigator.onLine === false) {
      setOrderMessage('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
      return;
    }

    const lockKey = `student:write:product:${identity}:${task.id}`;
    if (!runtime.lock(lockKey)) return;
    setCreatingOrder(true);

    try {
      await time.sync();
      if (studentIdRef.current !== identity) return;
      if (!isActivityOpenNow(task)) {
        setOrderMessage('สินค้านี้ปิดรับแล้ว');
        return;
      }

      const selection: Record<string, string> = {
        designs,
        colors,
        sizes,
        customSize: customSize.trim(),
        quantity: String(quantity)
      };
      const formData: Record<string, string | number> = {
        แบบสินค้า: designs || '-',
        สี: colors || '-',
        ไซส์:
          sizes === 'ไซส์พิเศษ'
            ? `ไซส์พิเศษ: ${customSize.trim()}`
            : sizes || '-',
        จำนวน: quoteResult.quote.quantity,
        ราคาต่อชิ้น: quoteResult.quote.unitPrice,
        ยอดสั่งซื้อ: quoteResult.quote.totalPrice,
        สถานะ: 'รอดำเนินการ'
      };

      const { docId } = await createProductOrder({
        task,
        studentId: identity,
        studentName,
        selection,
        quote: quoteResult.quote,
        formData
      });
      if (studentIdRef.current !== identity) return;

      const submittedAt = formatBangkokNow(time.now());
      syncRowToMasterSheet(appConfig, task, '', PRODUCT_SHEET_HEADERS, [
        identity,
        studentName || '',
        formData['แบบสินค้า'],
        formData['สี'],
        formData['ไซส์'],
        formData['จำนวน'],
        formData['ราคาต่อชิ้น'],
        formData['ยอดสั่งซื้อ'],
        formData['สถานะ'],
        '',
        submittedAt
      ]);

      setActiveOrderDocId(docId);
      setActiveFormData(formData);
      setActiveTotalPrice(quoteResult.quote.totalPrice);
      setPendingOrder(null);
      setStep('payment');
      window.scrollTo({ top: 0, behavior: uiMotion.reduced() ? 'auto' : 'smooth' });
    } catch (err) {
      if (studentIdRef.current === identity) {
        setOrderMessage(err instanceof Error ? err.message : 'บันทึกการสั่งซื้อไม่สำเร็จ');
      }
    } finally {
      runtime.unlock(lockKey);
      setCreatingOrder(false);
    }
  };

  const handleResumePending = () => {
    if (!pendingOrder) return;
    const data = pendingOrder.data;
    const snap = (data.productSnapshot || {}) as Record<string, unknown>;
    const fd = (data.formData || {}) as Record<string, string | number>;
    const total = Number(snap.totalPrice ?? fd['ยอดสั่งซื้อ'] ?? 0);
    setActiveOrderDocId(pendingOrder.docId);
    setActiveFormData(fd);
    setActiveTotalPrice(total);
    setStep('payment');
    window.scrollTo({ top: 0, behavior: uiMotion.reduced() ? 'auto' : 'smooth' });
  };

  const handleSubmitPayment = async () => {
    const identity = studentId;
    if (!identity || !activeOrderDocId) return;
    setPayMsg('');
    if (navigator.onLine === false) {
      setPayMsg('ไม่มีสัญญาณอินเทอร์เน็ต กรุณาลองใหม่');
      return;
    }
    if (slipsMeta.hasUploading) {
      setPayMsg('กำลังอัปโหลดสลิป กรุณารอสักครู่');
      return;
    }
    if (!slips.length || !slipsMeta.allReady) {
      setPayMsg('กรุณาแนบสลิปอย่างน้อย 1 ใบ');
      return;
    }

    const lockKey = `student:write:productpay:${identity}:${activeOrderDocId}`;
    if (!runtime.lock(lockKey)) return;
    setSubmittingPay(true);

    try {
      if (task.endDate) {
        await time.sync();
        if (studentIdRef.current !== identity) return;
        if (!isActivityOpenNow(task)) {
          setPayMsg('สินค้านี้ปิดรับแล้ว');
          return;
        }
      }

      const { slipUrls } = await saveProductPaymentSlips({
        orderDocId: activeOrderDocId,
        slips,
        phone: phone.trim(),
        formData: activeFormData
      });
      if (studentIdRef.current !== identity) return;

      const paidAt = formatBangkokNow(time.now());
      syncRowToMasterSheet(appConfig, task, '', PRODUCT_SHEET_HEADERS, [
        identity,
        studentName || '',
        activeFormData['แบบสินค้า'] || '-',
        activeFormData['สี'] || '-',
        activeFormData['ไซส์'] || '-',
        activeFormData['จำนวน'] || 1,
        activeFormData['ราคาต่อชิ้น'] || 0,
        activeFormData['ยอดสั่งซื้อ'] || activeTotalPrice,
        'แนบสลิปแล้ว',
        slipUrls.map(u => (u.startsWith('data:') ? 'แนบภาพแล้ว' : u)).join('\n'),
        paidAt
      ]);

      setPaidSlipCount(slips.length);
      setStep('done');
      window.scrollTo({ top: 0, behavior: uiMotion.reduced() ? 'auto' : 'smooth' });
    } catch (err) {
      if (studentIdRef.current === identity) {
        setPayMsg(
          `ไม่สามารถบันทึกสลิปได้: ${err instanceof Error ? err.message : 'กรุณาลองใหม่'}`
        );
      }
    } finally {
      runtime.unlock(lockKey);
      setSubmittingPay(false);
    }
  };

  const summaryParts = ['แบบสินค้า', 'สี', 'ไซส์', 'จำนวน']
    .map(k => {
      const v = activeFormData[k];
      return v && v !== '-' ? `${k}: ${v}` : '';
    })
    .filter(Boolean)
    .join(' · ');

  return (
    <div id={`product-engine-${task.id}`}>
      <div className="booking-stepper-header" role="list" aria-label="ขั้นตอนการสั่งซื้อสินค้า">
        <div
          role="listitem"
          className={`booking-stepper-item${step === 'select' ? ' is-active' : ' is-done'}`}
        >
          <span className="booking-stepper-num">
            {step === 'select' ? '1' : <Check size={14} strokeWidth={1.75} aria-hidden="true" />}
          </span>
          <span>1. เลือกตัวเลือกสินค้า</span>
        </div>
        <div
          role="listitem"
          className={`booking-stepper-item${step === 'payment' ? ' is-active' : step === 'done' ? ' is-done' : ''}`}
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

      {step === 'select' && (
        <>
          {pendingOrder && (
            <div id={`product-pending-banner-${task.id}`} style={{ marginBottom: '1rem', textAlign: 'left' }}>
              <StatusBanner
                variant="warning"
                title="รายการสั่งซื้อรอแนบสลิป"
                description={`ยอดชำระ ${Number(
                  (pendingOrder.data.productSnapshot as Record<string, unknown> | undefined)?.totalPrice ??
                    (pendingOrder.data.formData as Record<string, unknown> | undefined)?.['ยอดสั่งซื้อ'] ??
                    0
                ).toLocaleString('th-TH')} บาท`}
                action={
                  <Button
                    variant="success"
                    size="sm"
                    trailingIcon={<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={handleResumePending}
                  >
                    ชำระเงิน
                  </Button>
                }
              />
            </div>
          )}

          <div id={`product-step1-${task.id}`} className="responsive-two-col">
            <div>
              {task.imageUrl && (
                <SafeImage
                  src={task.imageUrl}
                  width={task.imageWidth}
                  height={task.imageHeight}
                  alt={runtime.stripEmojis(task.title)}
                  lightbox
                  lightboxTitle={runtime.stripEmojis(task.title)}
                  className="activity-cover-img"
                />
              )}
              <h2 className="checkin-title">{runtime.stripEmojis(task.title)}</h2>
              {task.desc && <p className="checkin-desc">{runtime.stripEmojis(task.desc)}</p>}
              <CountdownTimer endDate={task.endDate} />
              <p className="product-price-line">
                ราคา {displayPrice.toLocaleString('th-TH')} บาท
                {hasSale && (
                  <del className="product-price-old">
                    {Number(task.price).toLocaleString('th-TH')} บาท
                  </del>
                )}
              </p>
              {task.productDetails && (
                <p className="product-details-text">{runtime.stripEmojis(task.productDetails)}</p>
              )}
            </div>

            <form
              id={`product-order-${task.id}`}
              className="product-order-card"
              onSubmit={handleCreateOrder}
            >
              {designOpts.length > 0 && (
                <label>
                  แบบสินค้า
                  <select
                    name="designs"
                    required
                    value={designs}
                    onChange={e => setDesigns(e.target.value)}
                  >
                    <option value="">เลือกแบบสินค้า</option>
                    {designOpts.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {colorOpts.length > 0 && (
                <label>
                  สี
                  <select
                    name="colors"
                    required
                    value={colors}
                    onChange={e => setColors(e.target.value)}
                  >
                    <option value="">เลือกสี</option>
                    {colorOpts.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {sizeOpts.length > 0 && (
                <label>
                  ไซส์
                  <select
                    name="sizes"
                    required
                    value={sizes}
                    onChange={e => setSizes(e.target.value)}
                  >
                    <option value="">เลือกไซส์</option>
                    {sizeOpts.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {sizes === 'ไซส์พิเศษ' && (
                <label>
                  รายละเอียดไซส์พิเศษ
                  <input
                    name="customSize"
                    maxLength={200}
                    required
                    placeholder="ระบุรายละเอียดไซส์พิเศษ"
                    value={customSize}
                    onChange={e => setCustomSize(e.target.value)}
                  />
                </label>
              )}

              <div className="product-qty-field">
                <label htmlFor={`product-qty-${task.id}`}>จำนวน</label>
                <Stepper
                  inputId={`product-qty-${task.id}`}
                  value={quantity}
                  min={1}
                  max={maxQty}
                  block
                  ariaLabel="จำนวนสินค้า"
                  decrementLabel="ลดจำนวนสินค้า"
                  incrementLabel="เพิ่มจำนวนสินค้า"
                  onChange={setQuantity}
                />
              </div>

              <p
                id={`product-total-${task.id}`}
                aria-live="polite"
                className="product-total-line"
              >
                {quoteResult.ok && quoteResult.quote
                  ? `ยอดสั่งซื้อ ${quoteResult.quote.totalPrice.toLocaleString('th-TH')} บาท`
                  : quoteResult.error}
              </p>

              <Button
                type="submit"
                variant="success"
                block
                loading={creatingOrder}
                loadingLabel="กำลังบันทึก..."
                icon={<Check size={16} strokeWidth={1.75} aria-hidden="true" />}
              >
                สั่งซื้อและชำระเงิน
              </Button>

              {orderMessage && (
                <p
                  id={`product-message-${task.id}`}
                  role="status"
                  className="activity-inline-msg error"
                >
                  {orderMessage}
                </p>
              )}
            </form>
          </div>
        </>
      )}

      {step === 'payment' && (
        <div id={`product-payment-${task.id}`}>
          <div className="page-header">
            <h2>ชำระเงินผ่านบัญชีธนาคาร</h2>
          </div>

          <div className="checkin-status ok" style={{ marginBottom: '1rem', textAlign: 'left' }}>
            <strong>ยอดที่ต้องชำระ {activeTotalPrice.toLocaleString('th-TH')} บาท</strong>
            {summaryParts && <p style={{ margin: '0.25rem 0 0' }}>{summaryParts}</p>}
          </div>

          <div className="payment-grid">
            <div className="payment-qr-col">
              <div className="payment-qr-card">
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
                  <span className="payment-meta-val">{accName}</span>
                </div>
                <div className="payment-meta-row">
                  <span>เลขบัญชี / พร้อมเพย์</span>
                  <span id={`product-pp-${task.id}`} className="payment-meta-val">
                    {ppNumber}
                  </span>
                </div>
                <div className="payment-meta-row">
                  <span>ธนาคาร</span>
                  <span className="payment-meta-val">{bankName}</span>
                </div>
                <Button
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

            <div className="payment-form-col">
              <MultiSlipUploader
                mode="product"
                studentId={studentId}
                allowInlineFallback
                basePayloadBytes={basePayloadBytes}
                disabled={submittingPay}
                onSlipsChange={handleSlipsChange}
              />

              <div className="contact-box">
                <label htmlFor={`product-phone-${task.id}`}>เบอร์โทรศัพท์</label>
                <input
                  type="tel"
                  id={`product-phone-${task.id}`}
                  placeholder="0812345678"
                  autoComplete="tel"
                  value={phone}
                  disabled={submittingPay}
                  onChange={e => setPhone(e.target.value)}
                />
              </div>

              {payMsg && (
                <p
                  id={`product-pay-msg-${task.id}`}
                  role="status"
                  aria-live="polite"
                  className="activity-inline-msg error"
                >
                  {payMsg}
                </p>
              )}

              <Button
                id={`btn-product-pay-${task.id}`}
                variant="success"
                block
                disabled={!slipsMeta.allReady || submittingPay}
                loading={submittingPay}
                loadingLabel="กำลังบันทึกสลิป..."
                icon={
                  slipsMeta.allReady ? (
                    <Check size={16} strokeWidth={1.75} aria-hidden="true" />
                  ) : slipsMeta.hasUploading ? (
                    <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
                  ) : undefined
                }
                onClick={handleSubmitPayment}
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
                disabled={submittingPay}
                icon={<ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={() => setStep('select')}
              >
                แก้ไขรายการ
              </Button>
            </div>
          </div>
        </div>
      )}

      {step === 'done' && (
        <div className="product-done-card">
          <div className="done-icon-circle" aria-hidden="true">
            <CheckCircle2 size={36} strokeWidth={1.75} />
          </div>
          <h2>บันทึกการชำระเงินแล้ว</h2>
          <p>ได้รับข้อมูลคำสั่งซื้อและสลิป {paidSlipCount} ใบแล้ว</p>
          <div className="nav-group">
            <Button variant="secondary" onClick={() => navigate('/history')}>
              ดูประวัติคำสั่งซื้อ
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
