export interface HistoryAttachment {
  label: string;
  transferTimeText: string;
  imageUrl: string;
  fileUrl: string;
}

export interface HistoryAnswerItem {
  question: string;
  textAnswer: string;
  imageUrls: string[];
}

export interface HistoryRow {
  type: 'booking' | 'vote' | 'comment' | 'inquiry' | 'form' | 'product_order' | 'registration' | string;
  title: string;
  time: number;
  timeLabel: string;
  source?: string;
  // Booking fields
  bookingSummary?: string;
  totalPrice?: number | null;
  paid?: boolean;
  paidAmount?: number | null;
  updatedAtText?: string;
  slips?: HistoryAttachment[];
  canManageSlips?: boolean;
  // Vote fields
  optionText?: string;
  // Comment / Inquiry fields
  message?: string;
  imageUrl?: string;
  // Registration fields
  regCode?: string;
  regGroup?: { name?: string; shape?: string; color?: string } | null;
  regGroupDisplay?: string;
  checkedIn?: boolean;
  checkedInAt?: string;
  // Form / Product Order fields
  answers?: HistoryAnswerItem[];
  topImageUrl?: string;
  productSlips?: HistoryAttachment[];
}

export interface InquiryRecord {
  id: string;
  sourceColl?: 'inquiries' | 'dynamic_submissions';
  studentId: string;
  studentName?: string;
  topic: string;
  message: string;
  contact: string;
  status: 'pending' | 'resolved';
  createdAt?: unknown;
  createdAtStr?: string;
  createdAtMs?: number;
  activityId?: string;
  formType?: 'inquiry';
}

export interface AdminLogEntry {
  id?: string;
  ip: string;
  device: string;
  userAgent?: string;
  status: 'success' | 'failed' | string;
  formattedTime: string;
  timestampMs: number;
  timestamp?: unknown;
}

export interface AuditLogEntry {
  id?: string;
  action: string;
  details: string;
  adminId: string;
  adminName: string;
  role: 'master' | 'subadmin' | string;
  timestampMs: number;
  formattedTime: string;
  timestamp?: unknown;
}
