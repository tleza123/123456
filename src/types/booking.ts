export interface SlipEntry {
  imageUrl: string;
  fileUrl: string;
  fileName?: string;
  transferDate?: string;
  transferHour?: string;
  transferMinute?: string;
  transferDateTime?: string;
  transferTime?: string;
  url?: string;
  name?: string;
  width?: number;
  height?: number;
}

export interface BookingDetailsLegacy {
  xs?: number;
  s?: number;
  m?: number;
  l?: number;
  xl?: number;
  xxl?: number;
  custom?: number;
  customText?: string;
}

export interface BookingRecord {
  studentId: string;
  studentName: string;
  xs: number;
  s: number;
  m: number;
  l: number;
  xl: number;
  xxl: number;
  other: string;
  otherNum: number;
  summary: string;
  totalPrice: number;
  paidAmount?: number | null;
  status: 'paid' | 'pending';
  paymentStatus?: 'paid' | 'pending';
  slips?: SlipEntry[];
  slipUrls?: string[];
  slipImageUrl?: string;
  slipFileUrl?: string;
  slipUrl?: string;
  slipCount?: number;
  transferDateTime?: string;
  transferTime?: string;
  phone?: string;
  email?: string;
  bookedAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  details?: BookingDetailsLegacy;
}

export interface ExtractedBookingSizes {
  xs: number;
  s: number;
  m: number;
  l: number;
  xl: number;
  xxl: number;
  otherNum: number;
  otherText: string;
  totalQty: number;
}

export interface AggregatedSizeCategory {
  xs: number;
  s: number;
  m: number;
  l: number;
  xl: number;
  xxl: number;
  other: number;
  totalShirts: number;
  totalIncome: number;
  orders: number;
  customMap: Record<string, number>;
  paidAmount?: number;
}

export interface SizeBreakdownStats {
  all: AggregatedSizeCategory;
  paid: AggregatedSizeCategory;
  pending: AggregatedSizeCategory;
}

export interface AdminBookingItem {
  studentId: string;
  name: string;
  summary: string;
  totalPrice: number;
  paidAmount: number | null;
  status: 'paid' | 'pending';
  transferDateTime: string;
  slipUrl: string;
  slipUrls: string[];
  slips: SlipEntry[];
  phone: string;
  email: string;
  sizes: ExtractedBookingSizes;
}

export interface ProductQuote {
  unitPrice: number;
  totalPrice: number;
  quantity: number;
}

export interface ProductOrderRecord {
  id?: string;
  activityId: string;
  activityTitle: string;
  studentId: string;
  studentName: string;
  formType: 'product_order';
  formData: Record<string, string | number>;
  productSnapshot: {
    title: string;
    selection: Record<string, string>;
    unitPrice: number;
    totalPrice: number;
    quantity: number;
  };
  status: 'pending' | 'paid';
  slips?: SlipEntry[];
  slipImageUrl?: string;
  slipFileUrl?: string;
  slipUrls?: string[];
  slipCount?: number;
  transferDateTime?: string;
  contactPhone?: string;
  paidAt?: string;
  submittedAt: string;
  timestamp?: unknown;
  updatedAt?: unknown;
}
