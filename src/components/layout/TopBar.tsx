import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  FileText,
  Home,
  LayoutGrid,
  LogOut,
  User
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../ui/Button';
import '../ui/ui-components.css';

export interface TopBarProps {
  showBack?: boolean;
  backTo?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  hideNavLinks?: boolean;
  className?: string;
}

const NAV_ITEMS = [
  { to: '/', label: 'หน้าหลัก', icon: Home, match: (p: string) => p === '/' },
  {
    to: '/activities',
    label: 'กิจกรรม',
    icon: LayoutGrid,
    match: (p: string) => p === '/activities' || p.startsWith('/activities/')
  },
  { to: '/forms', label: 'แบบฟอร์ม', icon: FileText, match: (p: string) => p === '/forms' },
  { to: '/history', label: 'ประวัติ', icon: Clock, match: (p: string) => p === '/history' }
] as const;

export const TopBar: React.FC<TopBarProps> = ({
  showBack = false,
  backTo = '/',
  backLabel = 'กลับหน้าหลัก',
  actions,
  hideNavLinks = false,
  className = ''
}) => {
  const { studentId, studentName, logoutStudent } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleBack = () => {
    if (backTo) {
      navigate(backTo);
    } else {
      navigate(-1);
    }
  };

  const handleLogout = () => {
    logoutStudent();
    navigate('/', { replace: true });
  };

  return (
    <header className={`spa-topbar${className ? ` ${className}` : ''}`}>
      <div className="spa-topbar-main">
        <div className="spa-topbar-brand-group">
          {showBack && (
            <Button
              variant="secondary"
              size="sm"
              className="page-back-btn"
              icon={<ArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={handleBack}
            >
              {backLabel}
            </Button>
          )}
          <Link to="/" className="spa-topbar-brand" aria-label="หน้าหลัก DE 06">
            <span className="spa-topbar-brand-mark">DE 06</span>
            <span>DIGITAL ENTREPRENEUR</span>
          </Link>
        </div>

        <div className="spa-topbar-user">
          {actions}
          {studentId && (
            <>
              <div className="spa-student-pill" title={`${studentName} ${studentId}`}>
                <User size={16} strokeWidth={1.75} aria-hidden="true" />
                <span className="spa-student-name">{studentName || studentId}</span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="btn-logout home-header-btn"
                icon={<LogOut size={16} strokeWidth={1.75} aria-hidden="true" />}
                onClick={handleLogout}
              >
                ออกจากระบบ
              </Button>
            </>
          )}
        </div>
      </div>

      {!hideNavLinks && studentId && (
        <nav className="spa-topbar-nav" aria-label="เมนูหลัก">
          {NAV_ITEMS.map(item => {
            const IconComp = item.icon;
            const active = item.match(location.pathname);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`spa-nav-link${active ? ' is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <IconComp size={16} strokeWidth={1.75} aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
};
