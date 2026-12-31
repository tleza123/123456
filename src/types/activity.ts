import type { FormQuestion } from './form';

export type ActivityType =
  | 'booking'
  | 'product'
  | 'poll'
  | 'form'
  | 'comment'
  | 'checkin'
  | 'registration'
  | 'announcement'
  | 'link'
  | 'html'
  | 'shop'
  | 'inquiry';

export type RegistrationGroupMode = 'random' | 'sequential' | 'locked';
export type RegistrationGroupDisplay = 'both' | 'icon' | 'text' | 'hidden';
export type RegistrationShape = 'heart' | 'star' | 'circle' | 'square' | 'triangle' | 'diamond';

export interface RegistrationGroupConfig {
  name: string;
  shape: RegistrationShape;
  color: string;
  lockedIds?: string[] | string;
}

export interface ActivityBase {
  id: string;
  shortCode?: string;
  icon?: string;
  title: string;
  desc?: string;
  imageUrl?: string;
  imageWidth?: number;
  imageHeight?: number;
  endDate?: string;
  active?: boolean;
  type: ActivityType;
  action?: string;
  order?: number;
  sheetTabName?: string;
  sheetGid?: number | null;
  sheetUrl?: string;
  updatedAt?: unknown;
  // Product fields
  price?: number | string;
  salePrice?: number | string | '';
  designs?: string[] | string;
  colors?: string[] | string;
  sizes?: string[] | string;
  hasCustomSize?: boolean;
  customSizePrice?: number | string;
  maxQuantity?: number | string;
  productDetails?: string;
  // Poll fields
  pollOptions?: string[];
  pollOptionImages?: string[];
  allowChangeVote?: boolean;
  showResults?: boolean;
  // Comment fields
  commentGuidelines?: string;
  allowDeleteOwn?: boolean;
  allowImageInComment?: boolean;
  // Announcement fields
  taskDetails?: string;
  priority?: 'urgent' | 'important' | 'normal';
  actionUrl?: string;
  openNewTab?: boolean;
  // Form fields
  formQuestions?: FormQuestion[];
  questions?: FormQuestion[];
  formMaxResponsesPerStudent?: number | string;
  formAllowEditResponse?: boolean;
  formConfirmationMsg?: string;
  // Checkin fields
  checkinLat?: number | string;
  checkinLng?: number | string;
  checkinRadius?: number | string;
  checkinMaxAccuracy?: number | string;
  checkinStart?: string;
  checkinLateAfter?: string;
  checkinPlaceName?: string;
  // Registration fields
  regPrefix?: string;
  regStartNum?: number | string;
  regEndNum?: number | string;
  regPadDigits?: number | string;
  regStart?: string;
  regEnd?: string;
  regGroupEnabled?: boolean;
  regGroupMode?: RegistrationGroupMode;
  regGroupDisplay?: RegistrationGroupDisplay;
  regGroups?: RegistrationGroupConfig[];
  regCheckinEnabled?: boolean;
  regCheckinStart?: string;
  regCheckinEnd?: string;
  regCheckinRequireGeo?: boolean;
  // Link / HTML / Inquiry fields
  targetUrl?: string;
  htmlCode?: string;
  inquiryTopics?: string[] | string;
  [key: string]: unknown;
}

export type Activity = ActivityBase;

export interface PollVoteRecord {
  activityId: string;
  taskId?: string;
  studentId: string;
  studentName: string;
  activityTitle?: string;
  optionIndex: number;
  optionText: string;
  votedAt?: string;
  timestamp?: unknown;
  formType?: 'vote';
}

export interface CommentRecord {
  id: string;
  activityId: string;
  taskId?: string;
  studentId: string;
  studentName: string;
  activityTitle?: string;
  message: string;
  imageUrl?: string;
  createdAt?: unknown;
  formattedTime?: string;
  formType?: 'comment';
}

export interface CheckinRecord {
  activityId: string;
  activityTitle?: string;
  studentId: string;
  studentName: string;
  status: 'ontime' | 'late';
  lat?: number | null;
  lng?: number | null;
  accuracy?: number | null;
  distance?: number | null;
  deviceId?: string;
  isManual?: boolean;
  manualBy?: string;
  checkedAt?: string;
  timestamp?: unknown;
  formType?: 'checkin';
}

export interface RegistrationRecord {
  activityId: string;
  activityTitle?: string;
  studentId: string;
  studentName: string;
  formType: 'registration';
  regNumber: number;
  regCode: string;
  regGroup: {
    name: string;
    shape: RegistrationShape;
    color: string;
  } | null;
  registeredAt: string;
  timestamp?: unknown;
  checkedIn: boolean;
  checkedInAt: string;
  checkedInBy: string;
  checkinLat?: number | null;
  checkinLng?: number | null;
  checkinDistance?: number | null;
}
