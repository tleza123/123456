import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, LogOut, Menu, RefreshCw, Shield } from 'lucide-react';
import type { AdminAuthState } from '../../types/config';
import { ActionMenu } from '../ui/ActionMenu';
import { Button } from '../ui/Button';

export interface AdminTopbarProps {
  adminAuth: AdminAuthState;
  refreshing?: boolean;
  onRefresh: () => void;
  onLogout: () => void;
}

export const AdminTopbar: React.FC<AdminTopbarProps> = ({
  adminAuth,
  refreshing = false,
  onRefresh,
  onLogout
}) => {
  const isAuth = adminAuth.isAuthenticated;
  const isMaster = adminAuth.role === 'master';

  return (
    <header className="admin-topbar">
      <div className="admin-topbar-brand">
        <div className="admin-brand-mark" aria-hidden="true">
          <Shield size={18} strokeWidth={1.75} />
        </div>
        <h1>DE 06 Admin</h1>
        {isAuth && (
          <span
            id="currentAdminBadge"
            className="admin-role-pill"
            style={
              isMaster
                ? {
                    display: 'inline-flex',
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    border: '1px solid #bfdbfe'
                  }
                : {
                    display: 'inline-flex',
                    background: '#f0fdf4',
                    color: '#15803d',
                    border: '1px solid #bbf7d0'
                  }
            }
          >
            {isMaster ? 'แอดมินหลัก' : `ผู้ดูแล: ${adminAuth.adminName}`}
          </span>
        )}
      </div>

      <div className="admin-topbar-actions">
        <Link to="/" className="ui-btn ui-btn-secondary ui-btn-sm btn-site-link">
          <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>หน้าเว็บนักศึกษา</span>
        </Link>

        {isAuth && (
          <>
            <Button
              type="button"
              id="headerLogoutBtn"
              variant="danger-soft"
              size="sm"
              className="btn-topbar-danger"
              icon={<LogOut size={16} strokeWidth={1.75} aria-hidden="true" />}
              onClick={onLogout}
            >
              ออกจากระบบ
            </Button>

            <div id="headerUtilityMenuWrap">
              <ActionMenu
                iconOnly
                ariaLabel="เมนูเพิ่มเติม"
                triggerIcon={<Menu size={18} strokeWidth={1.75} aria-hidden="true" />}
                disabled={refreshing}
                items={[
                  {
                    id: 'headerRefreshBtn',
                    label: 'โหลดข้อมูลใหม่',
                    icon: <RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />,
                    disabled: refreshing,
                    onClick: onRefresh
                  }
                ]}
              />
            </div>
          </>
        )}
      </div>
    </header>
  );
};
