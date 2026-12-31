import React from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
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

  const isHistoryPage = location.pathname === '/history';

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
          <Link to="/" className="spa-topbar-brand" aria-label="หน้าหลัก Digital Entrepreneur 06">
            <span>Digital Entrepreneur 06</span>
          </Link>
        </div>

        <div className="spa-topbar-user">
          {actions && <div className="spa-topbar-extra-actions">{actions}</div>}
          {studentId && (
            <div className="spa-user-row">
              <div className="spa-student-pill" title={`${studentName} ${studentId}`}>
                <User size={16} strokeWidth={1.75} aria-hidden="true" />
                <span id="homeStudentName" className="spa-student-name">
                  {studentName || studentId}
                </span>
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
            </div>
          )}
        </div>
      </div>

      {!hideNavLinks && studentId && !isHistoryPage && (
        <nav className="spa-topbar-history-wrap" aria-label="ประวัติการใช้งาน">
          <Link to="/history" className="spa-history-bar">
            <span className="spa-history-bar-label">
              <Clock size={16} strokeWidth={1.75} aria-hidden="true" />
              <span>ประวัติการใช้งาน</span>
            </span>
            <ChevronRight size={16} strokeWidth={1.75} className="spa-history-bar-arrow" aria-hidden="true" />
          </Link>
        </nav>
      )}
    </header>
  );
};
