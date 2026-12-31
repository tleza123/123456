import React from 'react';
import { ExternalLink } from 'lucide-react';
import { runtime } from '../../lib/runtime';
import type { AdminRole, AppConfig } from '../../types/config';

export interface SettingsTabProps {
  config: AppConfig;
  role: AdminRole;
  adminPassDraft: string;
  onChangeAdminPassDraft: (val: string) => void;
  onUpdateConfig: (patch: Partial<AppConfig>) => void;
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  config,
  role,
  adminPassDraft,
  onChangeAdminPassDraft,
  onUpdateConfig
}) => {
  const safeMasterSheet = runtime.safeUrl(String(config.MASTER_SHEET_URL || '').trim());

  return (
    <>
      {role === 'master' && (
        <div className="box" id="masterPasswordConfigCard">
          <div className="box-title">
            <span>รหัสผ่าน Admin Dashboard</span>
          </div>
          <label htmlFor="cfg_adminPass">รหัสผ่านแอดมินหลัก</label>
          <input
            type="password"
            id="cfg_adminPass"
            value={adminPassDraft}
            placeholder="รหัสผ่านแอดมิน"
            autoComplete="new-password"
            onChange={e => onChangeAdminPassDraft(e.target.value)}
          />
        </div>
      )}

      <div className="box">
        <div className="box-title">
          <span>ตั้งค่าการรับชำระเงิน</span>
        </div>
        <label htmlFor="cfg_promptpay">เบอร์พร้อมเพย์รับเงินโอนค่าเสื้อ</label>
        <input
          type="text"
          id="cfg_promptpay"
          value={config.PROMPTPAY_NUMBER || ''}
          placeholder="เบอร์พร้อมเพย์"
          onChange={e => onUpdateConfig({ PROMPTPAY_NUMBER: e.target.value })}
        />

        <label htmlFor="cfg_accountName">ชื่อบัญชีผู้รับเงิน</label>
        <input
          type="text"
          id="cfg_accountName"
          value={config.ACCOUNT_NAME || ''}
          placeholder="ชื่อบัญชีผู้รับเงิน"
          onChange={e => onUpdateConfig({ ACCOUNT_NAME: e.target.value })}
        />

        <label htmlFor="cfg_folder">Google Drive Folder ID สำหรับเก็บสลิป</label>
        <input
          type="text"
          id="cfg_folder"
          value={config.FOLDER_ID || ''}
          placeholder="Folder ID"
          onChange={e => onUpdateConfig({ FOLDER_ID: e.target.value })}
        />
      </div>

      <div className="box">
        <div className="box-title">
          <span>เชื่อมโยง Google Sheets หลักของสาขา</span>
        </div>
        <label htmlFor="cfg_masterSheetUrl">ลิงก์ Google Sheet หลักของสาขา</label>
        <input
          type="text"
          id="cfg_masterSheetUrl"
          value={config.MASTER_SHEET_URL || ''}
          placeholder="https://docs.google.com/spreadsheets/d/..."
          onChange={e => onUpdateConfig({ MASTER_SHEET_URL: e.target.value })}
        />
        {safeMasterSheet && (
          <a
            id="btnOpenMasterSheet"
            className="ui-btn ui-btn-secondary ui-btn-sm checkin-map-link"
            href={safeMasterSheet}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={16} strokeWidth={1.75} aria-hidden="true" />
            <span>เปิดชีตหลัก</span>
          </a>
        )}
      </div>

      <div className="box">
        <div className="box-title">
          <span>ตั้งค่าการแจ้งเตือนเข้าโทรศัพท์</span>
        </div>
        <label htmlFor="cfg_vapidPublicKey">VAPID Public Key</label>
        <input
          type="text"
          id="cfg_vapidPublicKey"
          value={config.VAPID_PUBLIC_KEY || ''}
          placeholder="Public Key สำหรับ Web Push"
          onChange={e => onUpdateConfig({ VAPID_PUBLIC_KEY: e.target.value })}
        />

        <label htmlFor="cfg_pushWorkerUrl">Push Worker URL</label>
        <input
          type="text"
          id="cfg_pushWorkerUrl"
          value={config.PUSH_WORKER_URL || ''}
          placeholder="https://de06-push.example.workers.dev"
          onChange={e => onUpdateConfig({ PUSH_WORKER_URL: e.target.value })}
        />
      </div>
    </>
  );
};
