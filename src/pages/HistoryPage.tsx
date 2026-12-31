import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { RegistrationShapeSvg } from '../components/activities/RegistrationEngine';
import { SafeImage } from '../components/common/SafeImage';
import { PageContainer } from '../components/layout/PageContainer';
import { TopBar } from '../components/layout/TopBar';
import { Button } from '../components/ui/Button';
import { Disclosure } from '../components/ui/Disclosure';
import { SkeletonList } from '../components/ui/Skeleton';
import { useAuth } from '../contexts/AuthContext';
import { useConfig } from '../contexts/ConfigContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { historyTime } from '../lib/historyParser';
import { runtime } from '../lib/runtime';
import { loadStudentUsageHistory } from '../services/activityService';
import { isActivityOpenNow } from '../services/configService';
import type { HistoryAttachment, HistoryRow } from '../types/history';

const PAGE_SIZE = 20;

function formatMoney(value: number | null | undefined): string {
  return value !== null && value !== undefined && Number.isFinite(Number(value))
    ? `${Number(value).toLocaleString('th-TH')} บาท`
    : 'ไม่ระบุยอด';
}

const AttachmentList: React.FC<{ slips: HistoryAttachment[] }> = ({ slips }) => (
  <>
    {slips.map((slip, idx) => (
      <div key={idx} className="history-attachment">
        <p>
          {slip.label} · โอน {slip.transferTimeText}
        </p>
        {slip.imageUrl && (
          <SafeImage
            src={slip.imageUrl}
            alt={slip.label}
            lightbox
            lightboxTitle={slip.label}
          />
        )}
        {slip.fileUrl && (
          <a href={slip.fileUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={14} strokeWidth={1.75} aria-hidden="true" />
            <span>เปิดไฟล์สลิป</span>
          </a>
        )}
      </div>
    ))}
  </>
);

export const HistoryPage: React.FC = () => {
  const { studentId, studentName } = useAuth();
  const { allTasks, configFreshLoaded, deShopActivityId } = useConfig();
  const navigate = useNavigate();

  useDocumentTitle('ประวัติการใช้งาน');

  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [statusText, setStatusText] = useState('กำลังโหลด...');
  const [hadPartialFailure, setHadPartialFailure] = useState(false);

  const studentIdRef = useRef(studentId);
  studentIdRef.current = studentId;
  const reqGenRef = useRef(0);

  const fetchHistory = useCallback(
    async (force = false) => {
      const identity = studentId;
      if (!identity) return;
      const gen = ++reqGenRef.current;
      setLoading(true);
      setStatusText('กำลังโหลด...');
      setHadPartialFailure(false);
      setVisibleCount(PAGE_SIZE);

      try {
        const readyToCache = allTasks.length > 0 || configFreshLoaded;
        const res = await runtime.request(
          `student:history:${identity}:${allTasks.length}`,
          () => loadStudentUsageHistory(identity, allTasks),
          force || !readyToCache ? 0 : 15000,
          force
        );
        if (studentIdRef.current !== identity || reqGenRef.current !== gen) return;
        setRows(res.rows);
        setHadPartialFailure(res.failures.length > 0);
        if (res.failures.length > 0) {
          setStatusText('โหลดประวัติบางส่วนไม่สำเร็จ กรุณาลองใหม่');
        } else if (res.cachedOnly) {
          setStatusText('แสดงข้อมูลที่บันทึกไว้ อาจยังไม่อัปเดต');
        } else {
          setStatusText(`ประวัติ ${res.rows.length} รายการ`);
        }
      } catch {
        if (studentIdRef.current === identity && reqGenRef.current === gen) {
          setHadPartialFailure(true);
          setStatusText('โหลดประวัติบางส่วนไม่สำเร็จ กรุณาลองใหม่');
        }
      } finally {
        if (studentIdRef.current === identity && reqGenRef.current === gen) {
          setLoading(false);
        }
      }
    },
    [allTasks, configFreshLoaded, studentId]
  );

  useEffect(() => {
    void fetchHistory(false);
  }, [fetchHistory]);

  const handleGoToReupload = () => {
    navigate(`/activity/shop/${encodeURIComponent(deShopActivityId)}?mode=reupload`);
  };

  const bookingActivity = allTasks.find(t => t && t.type === 'booking') || null;
  const canReuploadDeShopSlip = bookingActivity ? isActivityOpenNow(bookingActivity) : true;

  const visibleRows = rows.slice(0, visibleCount);

  return (
    <PageContainer reading>
      <TopBar
        showBack
        backTo="/"
        actions={
          <Button
            id="btnRefreshHistory"
            variant="secondary"
            size="sm"
            className="history-refresh"
            loading={loading}
            loadingLabel="กำลังโหลด..."
            icon={<RefreshCw size={14} strokeWidth={1.75} aria-hidden="true" />}
            onClick={() => void fetchHistory(true)}
          >
            รีเฟรช
          </Button>
        }
      />

      <div className="page-header">
        <h1>ประวัติการใช้งาน</h1>
        <p className="page-subtitle">
          {studentName || studentId} · {studentId}
        </p>
      </div>

      <p id="history-status" className="data-status" role="status" aria-live="polite">
        {statusText}
      </p>

      <div id="booking-details-content" aria-busy={loading ? 'true' : 'false'}>
        {loading ? (
          <SkeletonList count={3} label="กำลังโหลดประวัติการใช้งาน" />
        ) : hadPartialFailure && rows.length === 0 ? null : rows.length === 0 ? (
          <div className="empty-state-box">ยังไม่มีประวัติการใช้งาน</div>
        ) : (
          <>
            <ol className="history-list ui-stagger">
              {visibleRows.map((row, index) => (
                <li key={`${row.type}-${row.time}-${index}`} className="history-card">
                  <h3>{row.title}</h3>
                  <p className="history-time">
                    {row.timeLabel} {historyTime(row.time)}
                  </p>

                  {row.type === 'booking' && (
                    <>
                      <p>ไซส์ที่จอง: {row.bookingSummary || 'ไม่ระบุไซส์'}</p>
                      <p>ยอดสั่งซื้อ: {formatMoney(row.totalPrice)}</p>
                      <p>สถานะ: {row.paid ? 'ชำระเงินแล้ว' : 'รอชำระเงิน'}</p>
                      <p>ยอดชำระที่บันทึก: {formatMoney(row.paidAmount)}</p>
                      {row.updatedAtText && <p>ปรับปรุงล่าสุด: {row.updatedAtText}</p>}
                      {row.slips && row.slips.length > 0 ? (
                        <Disclosure summary={`สลิปที่แนบ ${row.slips.length} ใบ`}>
                          <AttachmentList slips={row.slips} />
                        </Disclosure>
                      ) : (
                        <p>ยังไม่มีสลิปแนบ</p>
                      )}
                      {row.canManageSlips && canReuploadDeShopSlip && (
                        <div className="history-action-row">
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={handleGoToReupload}
                          >
                            {row.slips && row.slips.length > 0 ? 'จัดการสลิป' : 'แนบสลิป'}
                          </Button>
                        </div>
                      )}
                    </>
                  )}

                  {row.type === 'vote' && (
                    <p>ตัวเลือกที่โหวต: {row.optionText || 'ไม่ระบุตัวเลือก'}</p>
                  )}

                  {(row.type === 'comment' || row.type === 'inquiry') && (
                    <>
                      <p className="history-answer">{row.message || ''}</p>
                      {row.imageUrl && (
                        <Disclosure summary="รูปภาพที่แนบ">
                          <SafeImage
                            src={row.imageUrl}
                            alt="รูปภาพประกอบ"
                            lightbox
                          />
                        </Disclosure>
                      )}
                    </>
                  )}

                  {row.type === 'registration' && (
                    <>
                      <p>
                        หมายเลขลงทะเบียน:{' '}
                        <span className="history-em">{row.regCode || '-'}</span>
                      </p>
                      {row.regGroup &&
                        (row.regGroup.name || row.regGroup.shape) &&
                        row.regGroupDisplay !== 'hidden' && (
                          <p className="history-group-row">
                            {row.regGroupDisplay !== 'text' && (
                              <RegistrationShapeSvg
                                shape={row.regGroup.shape}
                                color={row.regGroup.color}
                                size={row.regGroupDisplay !== 'icon' && row.regGroup.name ? 16 : 22}
                              />
                            )}
                            {row.regGroupDisplay !== 'icon' && row.regGroup.name && (
                              <span className="history-em">
                                {runtime.stripEmojis(row.regGroup.name)}
                              </span>
                            )}
                          </p>
                        )}
                      <p>
                        สถานะเช็คอิน:{' '}
                        {row.checkedIn
                          ? `เช็คอินแล้ว${row.checkedInAt ? ` · ${row.checkedInAt}` : ''}`
                          : 'ยังไม่เช็คอิน'}
                      </p>
                    </>
                  )}

                  {row.type !== 'booking' &&
                    row.type !== 'vote' &&
                    row.type !== 'comment' &&
                    row.type !== 'inquiry' &&
                    row.type !== 'registration' && (
                      <>
                        {row.answers && row.answers.length > 0 ? (
                          row.answers.map((ans, aIdx) => (
                            <div key={aIdx} className="history-answer">
                              <p>{ans.question}</p>
                              {ans.textAnswer && <p>คำตอบ: {ans.textAnswer}</p>}
                              {ans.imageUrls.map((imgUrl, iIdx) => (
                                <SafeImage
                                  key={iIdx}
                                  src={imgUrl}
                                  alt={`รูปภาพประกอบ: ${ans.question || 'คำตอบ'}`}
                                  lightbox
                                />
                              ))}
                            </div>
                          ))
                        ) : (
                          <p>ไม่มีรายละเอียดคำตอบ</p>
                        )}

                        {row.topImageUrl && (
                          <div className="history-answer">
                            <p>รูปภาพที่แนบ</p>
                            <SafeImage
                              src={row.topImageUrl}
                              alt="รูปภาพที่แนบ"
                              lightbox
                            />
                          </div>
                        )}

                        {row.type === 'product_order' &&
                          row.productSlips &&
                          row.productSlips.length > 0 && (
                            <Disclosure summary={`สลิปที่แนบ ${row.productSlips.length} ใบ`}>
                              <AttachmentList slips={row.productSlips} />
                            </Disclosure>
                          )}
                      </>
                    )}
                </li>
              ))}
            </ol>

            {rows.length > visibleCount && (
              <Button
                variant="secondary"
                block
                className="history-more-btn"
                onClick={() => setVisibleCount(prev => prev + PAGE_SIZE)}
              >
                ดูเพิ่มเติม
              </Button>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
};

export default HistoryPage;
