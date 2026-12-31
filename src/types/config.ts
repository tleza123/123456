export type AnnouncementType = 'urgent' | 'important' | 'info' | 'success';

export interface HomeAnnouncement {
  enabled: boolean;
  icon?: string;
  title: string;
  desc?: string;
  type?: AnnouncementType;
  target?: string;
}

export interface AdminStudent {
  studentId: string;
  name: string;
  pin?: string;
  addedAt?: string;
  addedBy?: string;
}

export interface SheetTabMeta {
  tabName: string;
  gid: number | null;
  sheetUrl: string;
}

export interface AppConfig {
  PROMPTPAY_NUMBER?: string;
  ACCOUNT_NAME?: string;
  BANK_NAME?: string;
  FOLDER_ID?: string;
  MASTER_SHEET_URL?: string;
  VAPID_PUBLIC_KEY?: string;
  PUSH_WORKER_URL?: string;
  ADMIN_PASSWORD?: string;
  ADMIN_STUDENTS?: AdminStudent[];
  HOME_ANNOUNCEMENT?: HomeAnnouncement;
  SHEET_TABS?: Record<string, SheetTabMeta>;
  PRICE_PER_SHIRT?: number;
  EXTRA_PRICE?: number;
  [key: string]: unknown;
}

export interface PublicCachedConfig {
  PROMPTPAY_NUMBER: string;
  ACCOUNT_NAME: string;
  HOME_ANNOUNCEMENT: HomeAnnouncement | Record<string, never>;
  MASTER_SHEET_URL: string;
  VAPID_PUBLIC_KEY: string;
}

export interface StudentSession {
  studentId: string;
  name: string;
  activeSection?: string;
}

export type AdminRole = 'master' | 'subadmin';

export interface AdminAuthState {
  isAuthenticated: boolean;
  role: AdminRole;
  adminId: string;
  adminName: string;
}
