import React, { useMemo, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ActivityIcon } from '../components/common/ActivityIcon';
import { CountdownTimer } from '../components/common/CountdownTimer';
import { SafeImage } from '../components/common/SafeImage';
import { PageContainer } from '../components/layout/PageContainer';
import { TopBar } from '../components/layout/TopBar';
import { Button } from '../components/ui/Button';
import { SkeletonList } from '../components/ui/Skeleton';
import { useConfig } from '../contexts/ConfigContext';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { geo } from '../lib/geo';
import { PRICE_PER_SHIRT } from '../lib/pricing';
import { openExternal, runtime } from '../lib/runtime';
import {
  activityIsOpen,
  DEFAULT_DE_SHOP_ACTIVITY,
  getActivityTypeLabel
} from '../services/configService';
import type { Activity } from '../types/activity';

type CategoryKey =
  | 'all'
  | 'commerce'
  | 'poll'
  | 'form'
  | 'checkin'
  | 'registration'
  | 'comment'
  | 'announcement'
  | 'other';

const CATEGORIES: Array<{ key: CategoryKey; label: string }> = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'commerce', label: 'สินค้าและสั่งจอง' },
  { key: 'poll', label: 'โหวต' },
  { key: 'form', label: 'แบบฟอร์ม' },
  { key: 'checkin', label: 'เช็คชื่อ' },
  { key: 'registration', label: 'ลงทะเบียน' },
  { key: 'comment', label: 'พูดคุย' },
  { key: 'announcement', label: 'ประกาศ' },
  { key: 'other', label: 'อื่นๆ' }
];

function mapParamToCategory(raw: string | null): CategoryKey {
  if (!raw) return 'all';
  const v = raw.trim().toLowerCase();
  if (v === 'product' || v === 'booking' || v === 'shop' || v === 'commerce') return 'commerce';
  if (v === 'poll' || v === 'form' || v === 'checkin' || v === 'registration' || v === 'comment' || v === 'announcement') {
    return v;
  }
  if (v === 'link' || v === 'html' || v === 'other') return 'other';
  return 'all';
}

function matchesCategory(task: Activity, cat: CategoryKey): boolean {
  if (cat === 'all') return true;
  if (cat === 'commerce') return task.type === 'booking' || task.type === 'product' || task.type === 'shop';
  if (cat === 'other') return task.type === 'link' || task.type === 'html' || task.type === 'inquiry';
  return task.type === cat;
}

function getPriceTag(task: Activity): string {
  if (task.type === 'booking') {
    return `ตัวละ ${PRICE_PER_SHIRT} บาท`;
  }
  if (task.type === 'product') {
    const hasSale =
      task.salePrice !== '' && task.salePrice != null && Number(task.salePrice) < Number(task.price);
    const val = hasSale ? Number(task.salePrice) : Number(task.price || 0);
    return Number.isFinite(val) && val > 0 ? `${val.toLocaleString('th-TH')} บาท` : '';
  }
  return '';
}

function getCtaText(type: string): string {
  switch (type) {
    case 'booking':
      return 'จองเสื้อช็อป';
    case 'product':
      return 'สั่งซื้อสินค้า';
    case 'poll':
      return 'ร่วมโหวต';
    case 'comment':
      return 'เปิดพูดคุย';
    case 'form':
      return 'ทำแบบฟอร์ม';
    case 'checkin':
      return 'เช็คชื่อ';
    case 'registration':
      return 'ลงทะเบียน';
    default:
      return 'เปิดกิจกรรม';
  }
}

export const ActivitiesPage: React.FC = () => {
  const { allTasks, loading } = useConfig();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  useDocumentTitle('กิจกรรมและสินค้า');

  const category = mapParamToCategory(searchParams.get('type'));
  const [query, setQuery] = useState('');

  const handleCategoryChange = (next: CategoryKey) => {
    if (next === 'all') {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('type');
      setSearchParams(nextParams, { replace: true });
    } else if (next === 'commerce') {
      setSearchParams({ type: 'product' }, { replace: true });
    } else {
      setSearchParams({ type: next }, { replace: true });
    }
  };

  const catalogTasks = useMemo(() => {
    const open = allTasks.filter(t => activityIsOpen(t));
    const hasBooking = allTasks.some(t => t && t.type === 'booking');
    const combined = hasBooking ? open : [...open, DEFAULT_DE_SHOP_ACTIVITY];
    combined.sort((a, b) => {
      const oA = Number(a.order) || 9999;
      const oB = Number(b.order) || 9999;
      if (oA !== oB) return oA - oB;
      const tA = a.endDate ? (geo.parseTime(a.endDate) ?? Infinity) : Infinity;
      const tB = b.endDate ? (geo.parseTime(b.endDate) ?? Infinity) : Infinity;
      return tA - tB;
    });
    return combined;
  }, [allTasks]);

  const filteredTasks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogTasks.filter(task => {
      if (!matchesCategory(task, category)) return false;
      if (!q) return true;
      const title = runtime.stripEmojis(task.title || '').toLowerCase();
      const desc = runtime.stripEmojis(task.desc || '').toLowerCase();
      const tag = getActivityTypeLabel(task.type).toLowerCase();
      return title.includes(q) || desc.includes(q) || tag.includes(q);
    });
  }, [catalogTasks, category, query]);

  const handleOpenTask = (task: Activity) => {
    if (task.type === 'link' && task.targetUrl) {
      openExternal(task.targetUrl, task.openNewTab !== false);
      return;
    }
    if (task.type === 'inquiry') {
      navigate('/forms');
      return;
    }
    navigate(`/activities/${encodeURIComponent(task.id)}`);
  };

  return (
    <PageContainer>
      <TopBar showBack backTo="/" />

      <div className="page-header">
        <h1>กิจกรรมและสินค้า DE 06</h1>
        <p className="page-subtitle">รวมกิจกรรม โหวต แบบฟอร์ม เช็คชื่อ ลงทะเบียน และสั่งจองสินค้าในรุ่น</p>
      </div>

      <div className="activities-filter-bar">
        <div className="activities-search-wrap">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input
            type="search"
            className="activities-search-input"
            placeholder="ค้นหากิจกรรมหรือสินค้า..."
            aria-label="ค้นหากิจกรรมหรือสินค้า"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
        </div>

        <div className="activities-category-tabs" role="tablist" aria-label="หมวดหมู่กิจกรรม">
          {CATEGORIES.map(cat => (
            <button
              key={cat.key}
              type="button"
              role="tab"
              aria-selected={category === cat.key}
              className={`activities-category-tab${category === cat.key ? ' active' : ''}`}
              onClick={() => handleCategoryChange(cat.key)}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {loading && allTasks.length === 0 ? (
        <SkeletonList variant="tasks" count={4} label="กำลังโหลดกิจกรรมและสินค้า" />
      ) : filteredTasks.length === 0 ? (
        <div className="empty-state-dashed">
          <div className="empty-state-dashed-title">ไม่พบกิจกรรมในหมวดหมู่นี้</div>
        </div>
      ) : (
        <div id="active-tasks-container" className="ui-stagger">
          {filteredTasks.map(task => {
            const priceTag = getPriceTag(task);
            return (
              <div key={task.id} className="task-card">
                <div>
                  {task.imageUrl && (
                    <SafeImage
                      src={task.imageUrl}
                      width={task.imageWidth}
                      height={task.imageHeight}
                      alt={runtime.stripEmojis(task.title)}
                      lightbox
                      lightboxTitle={runtime.stripEmojis(task.title)}
                      className="product-thumb"
                    />
                  )}
                  <div className="task-title">
                    <span className="task-card-title-group">
                      <ActivityIcon type={task.type} icon={task.icon} size={18} />
                      <span>{runtime.stripEmojis(task.title)}</span>
                    </span>
                    <span className="task-type-tag">{getActivityTypeLabel(task.type)}</span>
                  </div>
                  {task.desc && (
                    <div className="task-desc">{runtime.stripEmojis(task.desc)}</div>
                  )}
                </div>

                <div>
                  {priceTag && (
                    <div className="product-tag-row">
                      <span className="product-price-tag">{priceTag}</span>
                      <span className="product-status-open">เปิดสั่งจอง</span>
                    </div>
                  )}
                  <CountdownTimer endDate={task.endDate} />
                  <Button
                    variant="primary"
                    block
                    className="task-btn"
                    trailingIcon={<ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />}
                    onClick={() => handleOpenTask(task)}
                  >
                    {getCtaText(task.type)}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageContainer>
  );
};

export default ActivitiesPage;
