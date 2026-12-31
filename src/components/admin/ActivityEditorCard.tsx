import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  ChevronDown,
  Code2,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Link2,
  MapPin,
  MessageSquare,
  Plus,
  ShoppingBag,
  Ticket,
  Trash2,
  Upload
} from 'lucide-react';
import { geo, hasValidCheckinCoords } from '../../lib/geo';
import { productOptions } from '../../lib/pricing';
import { registration } from '../../lib/registration';
import { runtime } from '../../lib/runtime';
import type { Activity, ActivityType } from '../../types/activity';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Stepper } from '../ui/Stepper';
import { Switch } from '../ui/Switch';
import { VisualSelect, type VisualSelectOption } from '../ui/VisualSelect';
import { FormBuilder } from './FormBuilder';
import { RegistrationGroupEditor } from './RegistrationGroupEditor';

const TYPE_LABELS: Record<string, string> = {
  poll: 'โหวต',
  comment: 'กระดานความคิดเห็น',
  announcement: 'ประกาศ',
  form: 'แบบสอบถาม',
  inquiry: 'สอบถาม',
  booking: 'การขายสินค้า',
  product: 'การขายสินค้า',
  checkin: 'เช็คชื่อในพื้นที่',
  registration: 'ลงทะเบียนและเช็คอิน',
  link: 'ลิงก์ภายนอก',
  html: 'โค้ด HTML กำหนดเอง'
};

const ACTIVITY_TYPE_OPTIONS: VisualSelectOption<ActivityType>[] = [
  {
    value: 'poll',
    label: 'ระบบโหวต',
    preview: <BarChart3 size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'comment',
    label: 'กระดานความคิดเห็น',
    preview: <MessageSquare size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'announcement',
    label: 'ประกาศและแจ้งเตือนงาน',
    preview: <Bell size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'form',
    label: 'แบบสอบถาม',
    preview: <FileText size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'inquiry',
    label: 'ส่งข้อความสอบถาม',
    preview: <HelpCircle size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'product',
    label: 'การขายสินค้า',
    preview: <ShoppingBag size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'checkin',
    label: 'เช็คชื่อในพื้นที่',
    preview: <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'registration',
    label: 'ลงทะเบียนและเช็คอิน',
    preview: <Ticket size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'link',
    label: 'ลิงก์ภายนอก',
    preview: <Link2 size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    value: 'html',
    label: 'กำหนดเองด้วยโค้ด HTML',
    preview: <Code2 size={16} strokeWidth={1.75} aria-hidden="true" />
  }
];

export interface ActivityEditorCardProps {
  activity: Activity;
  index: number;
  isSaved: boolean;
  isEditing: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  focusTitleOnMount?: boolean;
  onStartEditing: (id: string) => void;
  onUpdate: (index: number, patch: Partial<Activity>) => void;
  onChangeType: (index: number, nextType: ActivityType) => void;
  onToggleHide: (index: number) => void;
  onDuplicate: (index: number) => void;
  onMove: (index: number, direction: -1 | 1) => void;
  onRemove: (index: number) => void;
  onCopyShareLink: (actId: string) => void;
  onOpenImageModal: (url: string, title: string) => void;
  onToast: (msg: string, type: 'loading' | 'success' | 'error') => void;
}

export const ActivityEditorCard: React.FC<ActivityEditorCardProps> = ({
  activity,
  index,
  isSaved,
  isEditing,
  canMoveUp,
  canMoveDown,
  focusTitleOnMount = false,
  onStartEditing,
  onUpdate,
  onChangeType,
  onToggleHide,
  onDuplicate,
  onMove,
  onRemove,
  onCopyShareLink,
  onOpenImageModal,
  onToast
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [geoInput, setGeoInput] = useState('');
  const [geoMsg, setGeoMsg] = useState<{ text: string; tone: '' | 'is-ok' | 'is-error' }>({
    text: '',
    tone: ''
  });

  useEffect(() => {
    if (!focusTitleOnMount) return;
    cardRef.current?.scrollIntoView?.({
      behavior:
        typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
      block: 'start'
    });
    if (
      titleInputRef.current &&
      cardRef.current &&
      !cardRef.current.contains(document.activeElement)
    ) {
      titleInputRef.current.focus({ preventScroll: true });
    }
  }, [focusTitleOnMount]);

  const isHidden = activity.active === false;
  const endMs = geo.parseTime(activity.endDate);
  const isExpired = endMs !== null && endMs <= Date.now();
  const currentType: ActivityType = (activity.type as ActivityType) || 'announcement';
  const canShare =
    isSaved &&
    [
      'form',
      'inquiry',
      'checkin',
      'registration',
      'poll',
      'comment',
      'booking',
      'product',
      'announcement',
      'link',
      'html'
    ].includes(currentType);

  const safeCoverImg = runtime.safeUrl(activity.imageUrl, true);

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onToast('กำลังประมวลผลรูปภาพ...', 'loading');
    try {
      const compressed = await runtime.compress(file, 1000, 0.8);
      onUpdate(index, {
        imageUrl: compressed.dataUrl,
        imageWidth: compressed.width,
        imageHeight: compressed.height
      });
      onToast('อัปโหลดรูปสำเร็จ', 'success');
    } catch (err) {
      onToast(err instanceof Error && err.message ? err.message : 'ไฟล์ภาพไม่ถูกต้อง', 'error');
    }
  };

  const handlePollOptionUpload = async (
    optIdx: number,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    onToast('กำลังประมวลผลรูป...', 'loading');
    try {
      const compressed = await runtime.compress(file, 600, 0.8);
      const nextImages = [...(activity.pollOptionImages || [])];
      nextImages[optIdx] = compressed.dataUrl;
      onUpdate(index, { pollOptionImages: nextImages });
      onToast(`อัปโหลดรูปตัวเลือกที่ ${optIdx + 1} สำเร็จ`, 'success');
    } catch (err) {
      onToast(err instanceof Error && err.message ? err.message : 'ไฟล์ภาพไม่ถูกต้อง', 'error');
    }
  };

  const parseCheckinLocation = (rawValue: string, showUnparseableError: boolean) => {
    const text = String(rawValue || '').trim();
    if (!text) {
      setGeoMsg({ text: '', tone: '' });
      return;
    }
    const parsed = geo.parse(text);
    if (parsed) {
      const lat = Math.round(parsed.lat * 1e6) / 1e6;
      const lng = Math.round(parsed.lng * 1e6) / 1e6;
      onUpdate(index, { checkinLat: lat, checkinLng: lng });
      setGeoMsg({ text: `ดึงพิกัดสำเร็จ ${lat}, ${lng}`, tone: 'is-ok' });
      return;
    }
    if (/maps\.app\.goo\.gl|goo\.gl\/maps/i.test(text)) {
      setGeoMsg({
        text: 'ลิงก์ย่ออ่านพิกัดไม่ได้ กรุณาวาง URL เต็มหรือพิกัดละติจูด, ลองจิจูด',
        tone: 'is-error'
      });
      return;
    }
    if (showUnparseableError) {
      setGeoMsg({
        text: 'ไม่พบพิกัด กรุณาวางลิงก์ Google Maps เต็ม หรือพิกัด 13.7563, 100.5018',
        tone: 'is-error'
      });
    } else {
      setGeoMsg({ text: '', tone: '' });
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGeoMsg({ text: 'เบราว์เซอร์นี้ไม่รองรับการระบุตำแหน่ง', tone: 'is-error' });
      return;
    }
    setGeoMsg({ text: 'กำลังค้นหาตำแหน่งปัจจุบัน...', tone: '' });
    navigator.geolocation.getCurrentPosition(
      pos => {
        const lat = Math.round(pos.coords.latitude * 1e6) / 1e6;
        const lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
        const acc = Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : 0;
        onUpdate(index, { checkinLat: lat, checkinLng: lng });
        setGeoMsg({
          text: `ดึงตำแหน่งปัจจุบันสำเร็จ ความแม่นยำ ${acc} ม.`,
          tone: 'is-ok'
        });
      },
      err => {
        let msg = 'ไม่สามารถดึงตำแหน่งปัจจุบันได้';
        if (err?.code === 1) msg = 'ไม่อนุญาตเข้าถึงตำแหน่ง กรุณาเปิดสิทธิ์ตำแหน่งในเบราว์เซอร์';
        else if (err?.code === 2) msg = 'ไม่สามารถระบุตำแหน่งได้ในขณะนี้';
        else if (err?.code === 3) msg = 'หมดเวลาในการค้นหาตำแหน่ง กรุณาลองใหม่';
        setGeoMsg({ text: msg, tone: 'is-error' });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const renderCheckinGeoControls = (includeAccuracy: boolean) => {
    const coords = hasValidCheckinCoords(activity.checkinLat, activity.checkinLng);
    const mapHref = coords
      ? `https://www.google.com/maps?q=${encodeURIComponent(`${coords.lat},${coords.lng}`)}`
      : '#';

    return (
      <>
        <label
          htmlFor={`checkin-parse-input-${index}`}
          style={{ color: 'var(--ui-text-accent)', fontSize: '0.875rem' }}
        >
          วางลิงก์ Google Maps หรือพิกัด
        </label>
        <div className="checkin-toolbar-row">
          <input
            type="text"
            id={`checkin-parse-input-${index}`}
            aria-label="วางลิงก์ Google Maps หรือพิกัด"
            placeholder="13.7563, 100.5018 หรือลิงก์ Google Maps"
            value={geoInput}
            onChange={e => {
              const val = e.target.value;
              setGeoInput(val);
              parseCheckinLocation(val, false);
            }}
            onBlur={() => parseCheckinLocation(geoInput, true)}
          />
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<MapPin size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => parseCheckinLocation(geoInput, true)}
          >
            ดึงพิกัด
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={<Crosshair size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={useCurrentLocation}
          >
            ใช้ตำแหน่งปัจจุบัน
          </Button>
          {coords && (
            <a
              id={`checkin-map-link-${index}`}
              className="ui-btn ui-btn-secondary ui-btn-sm checkin-map-link"
              href={mapHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>ดูแผนที่</span>
            </a>
          )}
        </div>

        <p
          id={`checkin-geo-msg-${index}`}
          className={`checkin-geo-status${geoMsg.tone ? ` ${geoMsg.tone}` : ''}`}
          aria-live="polite"
        >
          {geoMsg.text}
        </p>

        <label htmlFor={`checkin-place-${index}`}>ชื่อสถานที่</label>
        <input
          type="text"
          id={`checkin-place-${index}`}
          aria-label="ชื่อสถานที่"
          value={activity.checkinPlaceName || ''}
          placeholder="ชื่อสถานที่"
          onChange={e => onUpdate(index, { checkinPlaceName: e.target.value })}
        />

        <div className="field-row">
          <div>
            <label htmlFor={`checkin-lat-${index}`}>ละติจูด</label>
            <input
              type="number"
              step="any"
              id={`checkin-lat-${index}`}
              aria-label="ละติจูด"
              value={String(activity.checkinLat ?? '')}
              placeholder="13.756300"
              onChange={e => onUpdate(index, { checkinLat: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor={`checkin-lng-${index}`}>ลองจิจูด</label>
            <input
              type="number"
              step="any"
              id={`checkin-lng-${index}`}
              aria-label="ลองจิจูด"
              value={String(activity.checkinLng ?? '')}
              placeholder="100.501800"
              onChange={e => onUpdate(index, { checkinLng: e.target.value })}
            />
          </div>
        </div>

        <div className="field-row">
          <div>
            <label htmlFor={`checkin-radius-${index}`}>รัศมี ม.</label>
            <Stepper
              block
              className="field-stepper-wrap"
              inputId={`checkin-radius-${index}`}
              ariaLabel="รัศมี ม."
              value={Number(activity.checkinRadius ?? 100)}
              min={20}
              max={1000}
              step={10}
              onChange={val => onUpdate(index, { checkinRadius: val })}
            />
          </div>
          {includeAccuracy && (
            <div>
              <label htmlFor={`checkin-accuracy-${index}`}>ความแม่นยำสูงสุด ม.</label>
              <Stepper
                block
                className="field-stepper-wrap"
                inputId={`checkin-accuracy-${index}`}
                ariaLabel="ความแม่นยำสูงสุด ม."
                value={Number(activity.checkinMaxAccuracy ?? 100)}
                min={10}
                max={500}
                step={10}
                onChange={val => onUpdate(index, { checkinMaxAccuracy: val })}
              />
            </div>
          )}
        </div>
      </>
    );
  };

  const renderTypeControls = () => {
    if (currentType === 'checkin') {
      return (
        <div className="type-options-box">
          {renderCheckinGeoControls(true)}
          <div className="field-row">
            <div>
              <label htmlFor={`checkin-start-${index}`}>เวลาเริ่มเปิดเช็คชื่อ</label>
              <input
                type="datetime-local"
                id={`checkin-start-${index}`}
                aria-label="เวลาเริ่มเปิดเช็คชื่อ"
                value={activity.checkinStart || ''}
                onChange={e => onUpdate(index, { checkinStart: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor={`checkin-late-${index}`}>เวลาเริ่มนับมาสาย</label>
              <input
                type="datetime-local"
                id={`checkin-late-${index}`}
                aria-label="เวลาเริ่มนับมาสาย"
                value={activity.checkinLateAfter || ''}
                onChange={e => onUpdate(index, { checkinLateAfter: e.target.value })}
              />
            </div>
          </div>
        </div>
      );
    }

    if (currentType === 'registration') {
      const rawStart = Number(activity.regStartNum);
      const startNum = Number.isInteger(rawStart) && rawStart >= 0 ? rawStart : 1;
      const rawEnd = Number(activity.regEndNum);
      const endNum = Number.isInteger(rawEnd) && rawEnd >= startNum ? rawEnd : Math.max(startNum, 100);
      const padDigits = Number.isInteger(Number(activity.regPadDigits))
        ? Number(activity.regPadDigits)
        : 0;
      const previewValid =
        Number.isInteger(startNum) &&
        startNum >= 0 &&
        Number.isInteger(endNum) &&
        endNum >= startNum;
      const previewStart = previewValid ? registration.formatCode(activity, startNum) : '';
      const previewEnd = previewValid ? registration.formatCode(activity, endNum) : '';
      const seatTotal = endNum - startNum + 1;

      return (
        <div className="type-options-box">
          <div className="field-row">
            <div>
              <label htmlFor={`reg-prefix-${index}`}>คำนำหน้าเลขลงทะเบียน</label>
              <input
                type="text"
                id={`reg-prefix-${index}`}
                aria-label="คำนำหน้าเลขลงทะเบียน"
                maxLength={16}
                value={activity.regPrefix || ''}
                placeholder="เช่น DE- หรือ A"
                onChange={e => onUpdate(index, { regPrefix: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor={`reg-pad-${index}`}>รูปแบบเติมเลข 0 ข้างหน้า</label>
              <VisualSelect<string>
                id={`reg-pad-${index}`}
                mode="dropdown"
                value={String(padDigits)}
                onChange={val => onUpdate(index, { regPadDigits: Number(val) })}
                options={[
                  { value: '0', label: 'ไม่เติมเลข 0', preview: '1' },
                  { value: '2', label: '2 หลัก', preview: '01' },
                  { value: '3', label: '3 หลัก', preview: '001' },
                  { value: '4', label: '4 หลัก', preview: '0001' },
                  { value: '5', label: '5 หลัก', preview: '00001' },
                  { value: '6', label: '6 หลัก', preview: '000001' }
                ]}
              />
            </div>
          </div>

          <div className="field-row">
            <div>
              <label htmlFor={`reg-start-num-${index}`}>เลขเริ่มต้น</label>
              <Stepper
                block
                className="field-stepper-wrap"
                inputId={`reg-start-num-${index}`}
                ariaLabel="เลขเริ่มต้น"
                value={startNum}
                min={0}
                max={999999}
                step={1}
                onChange={val => onUpdate(index, { regStartNum: val })}
              />
            </div>
            <div>
              <label htmlFor={`reg-end-num-${index}`}>เลขสิ้นสุด</label>
              <Stepper
                block
                className="field-stepper-wrap"
                inputId={`reg-end-num-${index}`}
                ariaLabel="เลขสิ้นสุด"
                value={endNum}
                min={0}
                max={999999}
                step={1}
                onChange={val => onUpdate(index, { regEndNum: val })}
              />
            </div>
          </div>

          <p
            id={`reg-preview-${index}`}
            className={`checkin-geo-status ${previewValid ? 'is-ok' : 'is-error'}`}
          >
            {previewValid
              ? `ตัวอย่างหมายเลข: ${previewStart} - ${previewEnd} · รวม ${seatTotal} ที่นั่ง`
              : 'เลขเริ่มต้นและเลขสิ้นสุดต้องเป็นจำนวนเต็มและเลขสิ้นสุดต้องไม่น้อยกว่าเลขเริ่มต้น'}
          </p>

          <div className="field-row">
            <div>
              <label htmlFor={`reg-start-${index}`}>เวลาเริ่มเปิดลงทะเบียน</label>
              <input
                type="datetime-local"
                id={`reg-start-${index}`}
                aria-label="เวลาเริ่มเปิดลงทะเบียน"
                value={activity.regStart || ''}
                onChange={e => onUpdate(index, { regStart: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor={`reg-end-${index}`}>เวลาปิดรับลงทะเบียน</label>
              <input
                type="datetime-local"
                id={`reg-end-${index}`}
                aria-label="เวลาปิดรับลงทะเบียน"
                value={activity.regEnd || ''}
                onChange={e => onUpdate(index, { regEnd: e.target.value })}
              />
            </div>
          </div>

          <div className="reg-section-block">
            <Switch
              id={`reg-group-enabled-${index}`}
              checked={Boolean(activity.regGroupEnabled)}
              label="เปิดระบบจับกลุ่ม"
              onChange={checked => {
                const patch: Partial<Activity> = { regGroupEnabled: checked };
                if (checked) {
                  if (
                    !['random', 'sequential', 'locked'].includes(String(activity.regGroupMode))
                  ) {
                    patch.regGroupMode = 'random';
                  }
                  if (
                    !['both', 'icon', 'text', 'hidden'].includes(
                      String(activity.regGroupDisplay)
                    )
                  ) {
                    patch.regGroupDisplay = 'both';
                  }
                  if (!Array.isArray(activity.regGroups) || activity.regGroups.length === 0) {
                    patch.regGroups = [
                      { name: '', shape: 'heart', color: '#dc2626', lockedIds: [] },
                      { name: '', shape: 'heart', color: '#2563eb', lockedIds: [] }
                    ];
                  }
                }
                onUpdate(index, patch);
              }}
            />
            {activity.regGroupEnabled && (
              <RegistrationGroupEditor
                activity={activity}
                activityIndex={index}
                onChange={patch => onUpdate(index, patch)}
              />
            )}
          </div>

          <div className="reg-section-block">
            <Switch
              id={`reg-checkin-enabled-${index}`}
              checked={Boolean(activity.regCheckinEnabled)}
              label="เปิดระบบเช็คอินสำหรับผู้ลงทะเบียนแล้ว"
              onChange={checked => onUpdate(index, { regCheckinEnabled: checked })}
            />
            {activity.regCheckinEnabled && (
              <>
                <div className="field-row" style={{ marginTop: '0.5rem' }}>
                  <div>
                    <label htmlFor={`reg-checkin-start-${index}`}>เวลาเริ่มเปิดเช็คอิน</label>
                    <input
                      type="datetime-local"
                      id={`reg-checkin-start-${index}`}
                      aria-label="เวลาเริ่มเปิดเช็คอิน"
                      value={activity.regCheckinStart || ''}
                      onChange={e => onUpdate(index, { regCheckinStart: e.target.value })}
                    />
                  </div>
                  <div>
                    <label htmlFor={`reg-checkin-end-${index}`}>เวลาปิดรับเช็คอิน</label>
                    <input
                      type="datetime-local"
                      id={`reg-checkin-end-${index}`}
                      aria-label="เวลาปิดรับเช็คอิน"
                      value={activity.regCheckinEnd || ''}
                      onChange={e => onUpdate(index, { regCheckinEnd: e.target.value })}
                    />
                  </div>
                </div>
                <div style={{ marginTop: '0.625rem' }}>
                  <Switch
                    id={`reg-checkin-geo-${index}`}
                    checked={Boolean(activity.regCheckinRequireGeo)}
                    label="จำกัดพิกัดสถานที่เมื่อเช็คอิน"
                    onChange={checked => onUpdate(index, { regCheckinRequireGeo: checked })}
                  />
                </div>
                {activity.regCheckinRequireGeo && renderCheckinGeoControls(false)}
              </>
            )}
          </div>
        </div>
      );
    }

    if (currentType === 'product') {
      return (
        <div className="type-options-box">
          <div className="field-row">
            <div>
              <label>ราคา บาท</label>
              <input
                aria-label="ราคา บาท"
                type="number"
                min="0"
                step="0.01"
                value={String(activity.price ?? 0)}
                onChange={e => onUpdate(index, { price: e.target.value })}
              />
            </div>
            <div>
              <label>ราคาลด บาท</label>
              <input
                aria-label="ราคาลด บาท"
                type="number"
                min="0"
                step="0.01"
                value={String(activity.salePrice ?? '')}
                onChange={e => onUpdate(index, { salePrice: e.target.value })}
              />
            </div>
          </div>

          <div className="field-row">
            <div>
              <label>แบบสินค้า</label>
              <input
                aria-label="แบบสินค้า"
                type="text"
                value={
                  Array.isArray(activity.designs)
                    ? activity.designs.join(', ')
                    : String(activity.designs || '')
                }
                placeholder="คั่นแต่ละตัวเลือกด้วยจุลภาค"
                onChange={e => onUpdate(index, { designs: e.target.value })}
                onBlur={e => onUpdate(index, { designs: productOptions(e.target.value) })}
              />
            </div>
            <div>
              <label>สี</label>
              <input
                aria-label="สี"
                type="text"
                value={
                  Array.isArray(activity.colors)
                    ? activity.colors.join(', ')
                    : String(activity.colors || '')
                }
                placeholder="คั่นแต่ละตัวเลือกด้วยจุลภาค"
                onChange={e => onUpdate(index, { colors: e.target.value })}
                onBlur={e => onUpdate(index, { colors: productOptions(e.target.value) })}
              />
            </div>
          </div>

          <div className="field-row">
            <div>
              <label>ไซส์</label>
              <input
                aria-label="ไซส์"
                type="text"
                value={
                  Array.isArray(activity.sizes)
                    ? activity.sizes.join(', ')
                    : String(activity.sizes || '')
                }
                placeholder="คั่นแต่ละตัวเลือกด้วยจุลภาค"
                onChange={e => onUpdate(index, { sizes: e.target.value })}
                onBlur={e => onUpdate(index, { sizes: productOptions(e.target.value) })}
              />
            </div>
            <div>
              <label>ราคาเพิ่มสำหรับไซส์พิเศษ บาท</label>
              <input
                aria-label="ราคาเพิ่มสำหรับไซส์พิเศษ บาท"
                type="number"
                min="0"
                step="0.01"
                value={String(activity.customSizePrice ?? 0)}
                onChange={e => onUpdate(index, { customSizePrice: e.target.value })}
              />
            </div>
          </div>

          <div style={{ marginBottom: '0.75rem' }}>
            <Switch
              checked={Boolean(activity.hasCustomSize)}
              label="เปิดรับไซส์พิเศษ"
              onChange={checked => onUpdate(index, { hasCustomSize: checked })}
            />
          </div>

          <label>รายละเอียดสินค้า</label>
          <textarea
            value={activity.productDetails || ''}
            onChange={e => onUpdate(index, { productDetails: e.target.value })}
          />

          <label>จำนวนสูงสุดต่อรายการ</label>
          <Stepper
            block
            className="field-stepper-wrap"
            ariaLabel="จำนวนสูงสุดต่อรายการ"
            value={Number(activity.maxQuantity || 99)}
            min={1}
            max={999}
            step={1}
            onChange={val => onUpdate(index, { maxQuantity: val })}
          />
        </div>
      );
    }

    if (currentType === 'poll') {
      const opts =
        Array.isArray(activity.pollOptions) && activity.pollOptions.length > 0
          ? activity.pollOptions
          : ['เห็นด้วย', 'ไม่เห็นด้วย'];
      const optImgs = Array.isArray(activity.pollOptionImages) ? activity.pollOptionImages : [];

      return (
        <div className="type-options-box">
          <label
            style={{
              color: 'var(--ui-text-accent)',
              fontSize: '0.875rem',
              marginBottom: '0.625rem'
            }}
          >
            ตัวเลือกโหวต
          </label>
          <div id={`poll-options-list-${index}`}>
            {opts.map((opt, optIdx) => {
              const optImg = runtime.safeUrl(optImgs[optIdx] || '', true);
              return (
                <div key={optIdx} className="poll-opt-row">
                  <div className="poll-opt-main-row">
                    <span
                      style={{
                        fontWeight: 600,
                        color: 'var(--ui-text-secondary)',
                        width: '1.375rem'
                      }}
                    >
                      {optIdx + 1}.
                    </span>
                    <input
                      type="text"
                      value={opt}
                      placeholder={`ข้อความตัวเลือกที่ ${optIdx + 1}`}
                      onChange={e => {
                        const next = [...opts];
                        next[optIdx] = e.target.value;
                        onUpdate(index, { pollOptions: next });
                      }}
                    />
                    <IconButton
                      variant="danger"
                      aria-label={`ลบตัวเลือกที่ ${optIdx + 1}`}
                      title="ลบ"
                      onClick={() => {
                        if (opts.length <= 2) {
                          onToast('ต้องมีตัวเลือกอย่างน้อย 2 ข้อ', 'error');
                          return;
                        }
                        onUpdate(index, {
                          pollOptions: opts.filter((_, i) => i !== optIdx),
                          pollOptionImages: optImgs.filter((_, i) => i !== optIdx)
                        });
                      }}
                    >
                      <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                    </IconButton>
                  </div>

                  <div className="poll-opt-upload-row">
                    <label className="upload-btn-label">
                      <Upload size={16} strokeWidth={1.75} aria-hidden="true" />
                      <span>อัปโหลดรูป</span>
                      <input
                        type="file"
                        accept="image/*"
                        style={{ display: 'none' }}
                        onChange={e => handlePollOptionUpload(optIdx, e)}
                      />
                    </label>
                    {optImg ? (
                      <div className="admin-thumb-group">
                        <img
                          src={optImg}
                          className="img-preview-thumb"
                          loading="lazy"
                          alt="ภาพประกอบ DE 06"
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            onOpenImageModal(optImg, `รูปตัวเลือกที่ ${optIdx + 1}`)
                          }
                          onKeyDown={e => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onOpenImageModal(optImg, `รูปตัวเลือกที่ ${optIdx + 1}`);
                            }
                          }}
                        />
                        <IconButton
                          variant="danger-soft"
                          aria-label={`ลบรูปตัวเลือกที่ ${optIdx + 1}`}
                          title="ลบรูป"
                          onClick={() => {
                            const nextImgs = [...optImgs];
                            nextImgs[optIdx] = '';
                            onUpdate(index, { pollOptionImages: nextImgs });
                          }}
                        >
                          <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                        </IconButton>
                      </div>
                    ) : (
                      <span className="admin-muted-text">ยังไม่มีรูป</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            style={{ marginTop: '0.375rem' }}
            icon={<Plus size={16} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() =>
              onUpdate(index, {
                pollOptions: [...opts, 'ตัวเลือกใหม่'],
                pollOptionImages: [...optImgs, '']
              })
            }
          >
            เพิ่มตัวเลือกโหวต
          </Button>

          <div className="admin-toggle-group">
            <Switch
              checked={activity.allowChangeVote !== false}
              label="เปลี่ยนผลโหวตได้"
              onChange={checked => onUpdate(index, { allowChangeVote: checked })}
            />
            <Switch
              checked={activity.showResults !== false}
              label="แสดงผลโหวตทันที"
              onChange={checked => onUpdate(index, { showResults: checked })}
            />
          </div>
        </div>
      );
    }

    if (currentType === 'comment') {
      return (
        <div className="type-options-box">
          <label style={{ color: 'var(--ui-text-accent)', fontSize: '0.875rem' }}>
            กติกาการแสดงความคิดเห็น
          </label>
          <textarea
            value={activity.commentGuidelines || ''}
            placeholder="กติกาหรือคำชี้แจง"
            onChange={e => onUpdate(index, { commentGuidelines: e.target.value })}
          />
          <div className="admin-toggle-group">
            <Switch
              checked={activity.allowDeleteOwn !== false}
              label="ลบความคิดเห็นของตัวเองได้"
              onChange={checked => onUpdate(index, { allowDeleteOwn: checked })}
            />
            <Switch
              checked={activity.allowImageInComment !== false}
              label="แนบรูปภาพในความคิดเห็นได้"
              onChange={checked => onUpdate(index, { allowImageInComment: checked })}
            />
          </div>
        </div>
      );
    }

    if (currentType === 'announcement') {
      const priorityVal: 'urgent' | 'important' | 'normal' =
        activity.priority === 'urgent' || activity.priority === 'important'
          ? activity.priority
          : 'normal';
      return (
        <div className="type-options-box">
          <label style={{ color: 'var(--ui-text-accent)', fontSize: '0.875rem' }}>
            รายละเอียดประกาศ
          </label>
          <textarea
            value={activity.taskDetails || ''}
            placeholder="รายละเอียดหรือกำหนดการ"
            onChange={e => onUpdate(index, { taskDetails: e.target.value })}
          />
          <div className="field-row" style={{ marginTop: '0.625rem' }}>
            <div>
              <label>ป้ายระดับความสำคัญ</label>
              <VisualSelect<'urgent' | 'important' | 'normal'>
                mode="dropdown"
                compact
                value={priorityVal}
                onChange={val => onUpdate(index, { priority: val })}
                options={[
                  { value: 'urgent', label: 'งานด่วน', dotColor: '#dc2626' },
                  { value: 'important', label: 'สำคัญ', dotColor: '#d97706' },
                  { value: 'normal', label: 'ทั่วไป', dotColor: '#133e87' }
                ]}
              />
            </div>
            <div>
              <label>ลิงก์เพิ่มเติม</label>
              <input
                type="text"
                value={activity.actionUrl || ''}
                placeholder="https://..."
                onChange={e => onUpdate(index, { actionUrl: e.target.value })}
              />
            </div>
          </div>
        </div>
      );
    }

    if (currentType === 'form') {
      return (
        <FormBuilder
          activity={activity}
          activityIndex={index}
          onChange={patch => onUpdate(index, patch)}
          onToast={onToast}
          onOpenImageModal={onOpenImageModal}
        />
      );
    }

    if (currentType === 'link') {
      return (
        <div className="type-options-box">
          <label style={{ color: 'var(--ui-text-accent)', fontSize: '0.875rem' }}>
            URL ปลายทาง
          </label>
          <input
            type="text"
            value={activity.targetUrl || ''}
            placeholder="https://..."
            onChange={e => onUpdate(index, { targetUrl: e.target.value })}
          />
          <div style={{ marginTop: '0.25rem' }}>
            <Switch
              checked={activity.openNewTab !== false}
              label="เปิดในแท็บใหม่"
              onChange={checked => onUpdate(index, { openNewTab: checked })}
            />
          </div>
        </div>
      );
    }

    if (currentType === 'booking') {
      return (
        <div
          className="type-options-box"
          style={{ background: '#f0fdf4', borderColor: '#bbf7d0' }}
        >
          <div style={{ color: '#065f46', fontSize: '0.875rem', fontWeight: 400 }}>
            กิจกรรมขายเสื้อช็อป DE 06 · ใช้ข้อมูลสั่งซื้อและประวัติเดิมร่วมกัน
          </div>
        </div>
      );
    }

    if (currentType === 'inquiry') {
      const topicsText = Array.isArray(activity.inquiryTopics)
        ? activity.inquiryTopics.join('\n')
        : String(activity.inquiryTopics || '');
      return (
        <div className="type-options-box">
          <label style={{ color: 'var(--main-blue)', fontSize: '0.875rem' }}>
            หัวข้อสำหรับเลือกสอบถาม
          </label>
          <textarea
            value={topicsText}
            style={{ fontFamily: 'inherit', minHeight: '6rem' }}
            placeholder="พิมพ์หัวข้อบรรทัดละ 1 รายการ"
            onChange={e => {
              const list = e.target.value
                .split(/\r?\n/)
                .map(s => s.trim())
                .filter(Boolean);
              onUpdate(index, { inquiryTopics: list });
            }}
          />
        </div>
      );
    }

    if (currentType === 'html') {
      return (
        <div className="type-options-box">
          <label style={{ color: 'var(--main-blue)', fontSize: '0.875rem' }}>โค้ด HTML</label>
          <textarea
            value={activity.htmlCode || ''}
            style={{ fontFamily: 'inherit', minHeight: '7.5rem' }}
            placeholder="โค้ด HTML หรือ <iframe>"
            onChange={e => onUpdate(index, { htmlCode: e.target.value })}
          />
        </div>
      );
    }

    return null;
  };

  const typeSelectOptions =
    currentType === 'booking'
      ? [
          ...ACTIVITY_TYPE_OPTIONS.slice(0, 6),
          {
            value: 'booking' as ActivityType,
            label: 'ขายเสื้อช็อป DE 06',
            preview: <ShoppingBag size={16} strokeWidth={1.75} aria-hidden="true" />
          },
          ...ACTIVITY_TYPE_OPTIONS.slice(6)
        ]
      : ACTIVITY_TYPE_OPTIONS;

  return (
    <div
      ref={cardRef}
      id={`activity-card-${index}`}
      className={`task-card-admin${isHidden ? ' is-hidden-activity' : ''}`}
    >
      <div className="task-card-header">
        <div className="task-card-title-group">
          <span>
            กิจกรรมที่ {index + 1}: {activity.title || 'ไม่มีชื่อ'}
          </span>
          <span className="task-type-badge">{TYPE_LABELS[currentType] || currentType}</span>
          <span
            className={`admin-badge ${!isHidden && !isExpired ? 'is-green' : 'is-neutral'}`}
          >
            {isExpired ? 'หมดเวลาแล้ว' : !isHidden ? 'เปิดดำเนินการ' : 'ซ่อนอยู่'}
          </span>
        </div>

        <div className="task-card-actions">
          <ActionMenu
            iconOnly
            ariaLabel="จัดการกิจกรรม"
            items={[
              ...(canShare
                ? [
                    {
                      id: 'share',
                      label: 'คัดลอกลิงก์',
                      icon: <Link2 size={16} strokeWidth={1.75} aria-hidden="true" />,
                      onClick: () => onCopyShareLink(activity.id)
                    }
                  ]
                : []),
              {
                id: 'toggle',
                label: isHidden ? 'แสดงกิจกรรม' : 'ซ่อนกิจกรรม',
                icon: isHidden ? (
                  <Eye size={16} strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" />
                ),
                onClick: () => onToggleHide(index)
              },
              {
                id: 'duplicate',
                label: 'คัดลอกกิจกรรม',
                icon: <Copy size={16} strokeWidth={1.75} aria-hidden="true" />,
                onClick: () => onDuplicate(index)
              },
              {
                id: 'move-up',
                label: 'เลื่อนขึ้น',
                icon: <ArrowUp size={16} strokeWidth={1.75} aria-hidden="true" />,
                disabled: !canMoveUp,
                onClick: () => onMove(index, -1)
              },
              {
                id: 'move-down',
                label: 'เลื่อนลง',
                icon: <ArrowDown size={16} strokeWidth={1.75} aria-hidden="true" />,
                disabled: !canMoveDown,
                onClick: () => onMove(index, 1)
              },
              {
                id: 'remove',
                label: 'ลบกิจกรรม',
                icon: <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />,
                danger: true,
                dividerBefore: true,
                onClick: () => onRemove(index)
              }
            ]}
          />
        </div>
      </div>

      <details
        className="activity-editor"
        open={isEditing}
        onToggle={e => {
          if ((e.currentTarget as HTMLDetailsElement).open) {
            onStartEditing(activity.id);
          }
        }}
      >
        <summary className="ui-disclosure-btn">
          <span>แก้ไขรายละเอียด</span>
          <ChevronDown size={16} strokeWidth={1.75} className="ui-chevron" aria-hidden="true" />
        </summary>

        <div className="activity-editor-body">
          <div className={`activity-status-banner${!isHidden ? ' is-active' : ''}`}>
            <div>
              <span
                style={{
                  fontWeight: 600,
                  fontSize: '0.875rem',
                  color: !isHidden ? 'var(--ui-text-success)' : 'var(--ui-text-secondary)'
                }}
              >
                สถานะ: {!isHidden ? 'แสดงที่หน้าหลัก' : 'ซ่อนจากหน้าหลัก'}
              </span>
            </div>
            <Switch
              variant="success"
              checked={!isHidden}
              label={!isHidden ? 'เปิดให้เข้าร่วม' : 'ซ่อนอยู่'}
              onChange={() => onToggleHide(index)}
            />
          </div>

          <div className="field-row">
            <div>
              <label>ชื่อกิจกรรม</label>
              <input
                ref={titleInputRef}
                className="activity-title-input"
                type="text"
                value={activity.title || ''}
                placeholder="ชื่อกิจกรรม"
                required
                onChange={e => onUpdate(index, { title: e.target.value })}
              />
            </div>
          </div>

          <label>คำอธิบายโดยย่อ</label>
          <input
            type="text"
            value={activity.desc || ''}
            placeholder="รายละเอียดกิจกรรม"
            onChange={e => onUpdate(index, { desc: e.target.value })}
          />

          <label>รูปภาพกิจกรรม</label>
          <div className="admin-upload-row">
            <label className="upload-btn-label">
              <Upload size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>อัปโหลดรูปภาพ</span>
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleCoverUpload}
              />
            </label>
            {safeCoverImg ? (
              <div className="admin-thumb-group">
                <img
                  src={safeCoverImg}
                  className="img-preview-thumb"
                  loading="lazy"
                  alt="ภาพประกอบ DE 06"
                  role="button"
                  tabIndex={0}
                  onClick={() => onOpenImageModal(safeCoverImg, activity.title || 'รูปภาพกิจกรรม')}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenImageModal(safeCoverImg, activity.title || 'รูปภาพกิจกรรม');
                    }
                  }}
                />
                <IconButton
                  variant="danger-soft"
                  aria-label="ลบรูปภาพกิจกรรม"
                  title="ลบรูป"
                  onClick={() => onUpdate(index, { imageUrl: '' })}
                >
                  <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                </IconButton>
              </div>
            ) : (
              <span className="admin-muted-text">ไม่มีรูปภาพ</span>
            )}
          </div>

          <div className="field-row">
            <div>
              <label>ID กิจกรรม</label>
              <input
                type="text"
                value={activity.id || ''}
                readOnly
                aria-label="รหัสกิจกรรม"
              />
            </div>
            <div>
              <label>วันหมดเวลากิจกรรม</label>
              <input
                type="datetime-local"
                value={activity.endDate || ''}
                onChange={e => onUpdate(index, { endDate: e.target.value })}
              />
            </div>
          </div>

          <label style={{ color: 'var(--main-blue)', marginTop: '0.375rem', fontWeight: 600 }}>
            รูปแบบกิจกรรม
          </label>
          <VisualSelect<ActivityType>
            mode="dropdown"
            value={currentType}
            options={typeSelectOptions}
            onChange={nextType => onChangeType(index, nextType)}
          />

          <div id={`type-config-${index}`}>{renderTypeControls()}</div>
        </div>
      </details>
    </div>
  );
};
