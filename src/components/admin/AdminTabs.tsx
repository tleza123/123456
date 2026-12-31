import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BarChart3, Bell, Clock, LayoutGrid, Settings, Users } from 'lucide-react';
import type { AdminRole } from '../../types/config';

export type AdminTabId =
  | 'tab-activities'
  | 'tab-announcement'
  | 'tab-responses'
  | 'tab-admins'
  | 'tab-settings'
  | 'tab-logs';

export interface AdminTabDefinition {
  id: AdminTabId;
  queryKey: string;
  label: string;
  masterOnly?: boolean;
  icon: React.ReactNode;
}

export const ADMIN_TABS: AdminTabDefinition[] = [
  {
    id: 'tab-activities',
    queryKey: 'activities',
    label: 'จัดการกิจกรรม',
    icon: <LayoutGrid size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 'tab-announcement',
    queryKey: 'announcement',
    label: 'ประกาศด่วนหน้าหลัก',
    icon: <Bell size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 'tab-responses',
    queryKey: 'responses',
    label: 'ดูผลตอบรับและส่งออกชีต',
    icon: <BarChart3 size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 'tab-admins',
    queryKey: 'admins',
    label: 'จัดการแอดมิน',
    masterOnly: true,
    icon: <Users size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 'tab-settings',
    queryKey: 'settings',
    label: 'ตั้งค่าระบบและรหัสผ่าน',
    icon: <Settings size={16} strokeWidth={1.75} aria-hidden="true" />
  },
  {
    id: 'tab-logs',
    queryKey: 'logs',
    label: 'ประวัติการทำงาน',
    masterOnly: true,
    icon: <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
  }
];

export interface AdminTabsProps {
  activeTab: AdminTabId;
  role: AdminRole;
  onSelectTab: (tabId: AdminTabId) => void;
}

export const AdminTabs: React.FC<AdminTabsProps> = ({ activeTab, role, onSelectTab }) => {
  const barRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false
  });
  const [noTransition, setNoTransition] = useState(true);

  const visibleTabs = ADMIN_TABS.filter(tab => !tab.masterOnly || role === 'master');

  const syncIndicator = useCallback(
    (animate: boolean) => {
      const btn = btnRefs.current[activeTab];
      if (!btn || !btn.offsetWidth) return;
      const reduced =
        typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
      const skip = !animate || !indicator.ready || reduced;
      setNoTransition(skip);
      setIndicator({ left: btn.offsetLeft, width: btn.offsetWidth, ready: true });
    },
    [activeTab, indicator.ready]
  );

  useLayoutEffect(() => {
    syncIndicator(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, role]);

  useEffect(() => {
    if (!noTransition) return;
    const raf = requestAnimationFrame(() => setNoTransition(false));
    return () => cancelAnimationFrame(raf);
  }, [noTransition]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onResize = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => syncIndicator(false), 80);
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => {
      window.removeEventListener('resize', onResize);
      if (timer) clearTimeout(timer);
    };
  }, [syncIndicator]);

  return (
    <div
      ref={barRef}
      className={`nav-tabs${indicator.ready ? ' has-indicator' : ''}`}
      role="tablist"
      aria-label="เมนูจัดการระบบ"
    >
      <span
        className={`nav-tab-indicator${indicator.ready ? ' is-ready' : ''}${noTransition ? ' no-transition' : ''}`}
        aria-hidden="true"
        style={{
          width: `${indicator.width}px`,
          transform: `translateX(${indicator.left}px)`
        }}
      />
      {visibleTabs.map(tab => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={el => {
              btnRefs.current[tab.id] = el;
            }}
            type="button"
            id={
              tab.id === 'tab-admins'
                ? 'nav-tab-admins'
                : tab.id === 'tab-settings'
                  ? 'nav-tab-settings'
                  : tab.id === 'tab-logs'
                    ? 'nav-tab-logs'
                    : undefined
            }
            role="tab"
            aria-selected={isActive}
            aria-controls={tab.id}
            className={`nav-tab${isActive ? ' active' : ''}`}
            onClick={() => onSelectTab(tab.id)}
          >
            {tab.icon}
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>
  );
};
