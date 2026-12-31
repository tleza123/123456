import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Share2 } from 'lucide-react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AnnouncementView } from '../components/activities/AnnouncementView';
import { CheckinEngine } from '../components/activities/CheckinEngine';
import { CommentEngine } from '../components/activities/CommentEngine';
import { DeShopBookingEngine } from '../components/activities/DeShopBookingEngine';
import { FormEngine } from '../components/activities/FormEngine';
import { HtmlSandboxView } from '../components/activities/HtmlSandboxView';
import { InquiryEngine } from '../components/activities/InquiryEngine';
import { LinkView } from '../components/activities/LinkView';
import { PollEngine } from '../components/activities/PollEngine';
import { ProductOrderEngine } from '../components/activities/ProductOrderEngine';
import { RegistrationEngine } from '../components/activities/RegistrationEngine';
import { SafeImage } from '../components/common/SafeImage';
import { PageContainer } from '../components/layout/PageContainer';
import { TopBar } from '../components/layout/TopBar';
import { Button } from '../components/ui/Button';
import { SkeletonList } from '../components/ui/Skeleton';
import { useConfig } from '../contexts/ConfigContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { useServerTime } from '../hooks/useServerTime';
import { buildActivityPath } from '../lib/activityRoutes';
import { copyTextWithFallback, runtime } from '../lib/runtime';
import { shortLink } from '../lib/shortLink';
import { isActivityOpenNow, isTimeGatedActivity } from '../services/configService';

export const ActivityDetailPage: React.FC = () => {
  const { category, activityId } = useParams<{ category?: string; activityId?: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { configFreshLoaded, resolveActivity } = useConfig();
  const { synced: timeSynced, retrySync } = useServerTime(0);

  const [timeReadyDone, setTimeReadyDone] = useState(false);
  const [retryingTime, setRetryingTime] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<'success' | 'error' | null>(null);
  const shareTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
    };
  }, []);

  const lookupRef = useMemo(() => {
    return (
      activityId ||
      category ||
      searchParams.get('id') ||
      searchParams.get('activity') ||
      searchParams.get('form') ||
      searchParams.get('a') ||
      ''
    ).trim();
  }, [activityId, category, searchParams]);

  const task = useMemo(() => resolveActivity(lookupRef), [lookupRef, resolveActivity]);

  useDocumentTitle(task ? runtime.stripEmojis(task.title) : 'รายละเอียดกิจกรรม');

  // Normalize URL to canonical 3-part path /activity/<type>/<id> once task is resolved
  useEffect(() => {
    if (!task) return;
    const canonicalPath = buildActivityPath(task);
    if (location.pathname !== canonicalPath) {
      navigate(`${canonicalPath}${location.search || ''}${location.hash || ''}`, { replace: true });
    }
  }, [location.hash, location.pathname, location.search, navigate, task]);

  useEffect(() => {
    let active = true;
    void runtime.time.ready().finally(() => {
      if (active) setTimeReadyDone(true);
    });
    return () => {
      active = false;
    };
  }, [lookupRef]);

  const handleShare = async () => {
    if (!task) return;
    const base =
      typeof window !== 'undefined' && window.location.origin
        ? `${window.location.origin}/`
        : 'https://de06.space/';
    const url = shortLink.buildUrl(task, base);
    if (!url) return;
    const title = runtime.stripEmojis(task.title || '').trim() || 'DIGITAL ENTREPRENEUR';

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title, url });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    if (shareTimerRef.current) clearTimeout(shareTimerRef.current);
    const copied = await copyTextWithFallback(url);
    setShareFeedback(copied ? 'success' : 'error');
    shareTimerRef.current = setTimeout(() => setShareFeedback(null), 2200);
  };

  const handleRetryTime = async () => {
    setRetryingTime(true);
    try {
      await retrySync();
    } finally {
      setRetryingTime(false);
      setTimeReadyDone(true);
    }
  };

  const shareAction = task ? (
    <Button
      variant="secondary"
      size="sm"
      className="page-share-btn"
      feedback={shareFeedback}
      feedbackLabel={shareFeedback === 'success' ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกไม่สำเร็จ'}
      icon={<Share2 size={16} strokeWidth={1.75} aria-hidden="true" />}
      onClick={() => void handleShare()}
    >
      แชร์ลิงก์
    </Button>
  ) : undefined;

  if (!task) {
    if (!configFreshLoaded) {
      return (
        <PageContainer>
          <TopBar showBack backTo="/" />
          <SkeletonList count={2} label="กำลังโหลดกิจกรรม" />
        </PageContainer>
      );
    }

    return (
      <PageContainer>
        <TopBar showBack backTo="/" />
        <div className="section active activity-center-wrap">
          <div className="checkin-status error" role="alert">
            <strong>ไม่พบกิจกรรม</strong>
            <p>กิจกรรมนี้อาจถูกลบหรือปิดใช้งานแล้ว</p>
            <Button
              variant="secondary"
              block
              className="checkin-retry-btn"
              onClick={() => navigate('/activity')}
            >
              ดูกิจกรรมทั้งหมด
            </Button>
          </div>
        </div>
      </PageContainer>
    );
  }

  const timeGated = isTimeGatedActivity(task);
  if (timeGated && !timeReadyDone) {
    return (
      <PageContainer>
        <TopBar showBack backTo="/" actions={shareAction} />
        <SkeletonList count={2} label="กำลังตรวจสอบเวลา" />
      </PageContainer>
    );
  }

  const renderContent = () => {
    if (
      task.type !== 'checkin' &&
      task.type !== 'registration' &&
      timeGated &&
      !timeSynced
    ) {
      return (
        <div className="activity-center-wrap">
          {task.imageUrl && (
            <SafeImage
              src={task.imageUrl}
              width={task.imageWidth}
              height={task.imageHeight}
              alt={runtime.stripEmojis(task.title)}
              lightbox
              className="activity-cover-img"
            />
          )}
          <h2 className="checkin-title">{runtime.stripEmojis(task.title)}</h2>
          <div className="checkin-status error" role="alert">
            <strong>ตรวจสอบเวลาไม่สำเร็จ</strong>
            <p>ไม่สามารถยืนยันเวลากลางจากเซิร์ฟเวอร์ได้ กรุณาลองใหม่</p>
            <Button
              variant="secondary"
              block
              className="checkin-retry-btn"
              loading={retryingTime}
              loadingLabel="กำลังตรวจสอบ..."
              icon={<RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={() => void handleRetryTime()}
            >
              ลองใหม่
            </Button>
          </div>
        </div>
      );
    }

    if (
      task.type !== 'checkin' &&
      task.type !== 'registration' &&
      !isActivityOpenNow(task)
    ) {
      return (
        <div className="activity-center-wrap">
          {task.imageUrl && (
            <SafeImage
              src={task.imageUrl}
              width={task.imageWidth}
              height={task.imageHeight}
              alt={runtime.stripEmojis(task.title)}
              lightbox
              className="activity-cover-img"
            />
          )}
          <h2 className="checkin-title">{runtime.stripEmojis(task.title)}</h2>
          <div className="checkin-status error" role="alert">
            <strong>กิจกรรมนี้ปิดรับแล้ว</strong>
          </div>
        </div>
      );
    }

    switch (task.type) {
      case 'booking':
        return <DeShopBookingEngine key={task.id} task={task} />;
      case 'product':
        return <ProductOrderEngine key={task.id} task={task} />;
      case 'poll':
        return <PollEngine key={task.id} task={task} />;
      case 'comment':
        return <CommentEngine key={task.id} task={task} />;
      case 'form':
        return <FormEngine key={task.id} task={task} />;
      case 'inquiry':
        return <InquiryEngine key={task.id} task={task} />;
      case 'checkin':
        return <CheckinEngine key={task.id} task={task} />;
      case 'registration':
        return <RegistrationEngine key={task.id} task={task} />;
      case 'announcement':
        return <AnnouncementView key={task.id} task={task} />;
      case 'link':
        return <LinkView key={task.id} task={task} />;
      case 'html':
        return <HtmlSandboxView key={task.id} task={task} />;
      default:
        if (typeof task.htmlCode === 'string' && task.htmlCode.trim() !== '') {
          return <HtmlSandboxView key={task.id} task={task} />;
        }
        return <AnnouncementView key={task.id} task={task} />;
    }
  };

  return (
    <PageContainer>
      <TopBar showBack backTo="/" actions={shareAction} />
      <div id={`dynamic-${task.id}`} className="section dynamic-section active">
        {renderContent()}
      </div>
    </PageContainer>
  );
};

export default ActivityDetailPage;
