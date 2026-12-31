import type { ExtractedBookingSizes, ProductQuote } from '../types/booking';

export const PRICE_PER_SHIRT = 379;
export const EXTRA_PRICE = 30;
export const MULTI_SHIRT_DISCOUNT = 10;

export interface ShirtQuantitiesInput {
  xs?: number;
  s?: number;
  m?: number;
  l?: number;
  xl?: number;
  xxl?: number;
  otherNum?: number;
  otherText?: string;
}

export interface ShirtBookingCalculation {
  xs: number;
  s: number;
  m: number;
  l: number;
  xl: number;
  xxl: number;
  otherNum: number;
  otherText: string;
  normalQty: number;
  totalQty: number;
  totalPrice: number;
  summaryParts: string[];
  summary: string;
}

export function clampShirtQty(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : parseInt(String(raw ?? ''), 10);
  if (!Number.isFinite(n) || Number.isNaN(n) || n < 0) return 0;
  return Math.min(999, Math.trunc(n));
}

export function calculateShirtBooking(input: ShirtQuantitiesInput): ShirtBookingCalculation {
  const xs = clampShirtQty(input.xs);
  const s = clampShirtQty(input.s);
  const m = clampShirtQty(input.m);
  const l = clampShirtQty(input.l);
  const xl = clampShirtQty(input.xl);
  const xxl = clampShirtQty(input.xxl);
  const otherNum = clampShirtQty(input.otherNum);
  const cleanOtherName = String(input.otherText ?? '').trim() || 'ไซส์อื่นๆ';
  const otherText = otherNum > 0 ? `${cleanOtherName} (${otherNum} ตัว)` : '';

  const normalQty = xs + s + m + l + xl + xxl;
  const totalQty = normalQty + otherNum;
  let totalPrice = normalQty * PRICE_PER_SHIRT + otherNum * (PRICE_PER_SHIRT + EXTRA_PRICE);
  if (totalQty >= 2) totalPrice -= MULTI_SHIRT_DISCOUNT;

  const summaryParts: string[] = [];
  if (xs > 0) summaryParts.push(`XS (${xs})`);
  if (s > 0) summaryParts.push(`S (${s})`);
  if (m > 0) summaryParts.push(`M (${m})`);
  if (l > 0) summaryParts.push(`L (${l})`);
  if (xl > 0) summaryParts.push(`XL (${xl})`);
  if (xxl > 0) summaryParts.push(`2XL (${xxl})`);
  if (otherText) summaryParts.push(otherText);

  return {
    xs,
    s,
    m,
    l,
    xl,
    xxl,
    otherNum,
    otherText,
    normalQty,
    totalQty,
    totalPrice,
    summaryParts,
    summary: summaryParts.join(', ')
  };
}

export function extractBookingSizes(rawData: Record<string, unknown> | null | undefined): ExtractedBookingSizes {
  let data: Record<string, unknown> = rawData ? { ...rawData } : {};
  if (data.details && typeof data.details === 'object' && !Array.isArray(data.details)) {
    const details = data.details as Record<string, unknown>;
    data = {
      ...details,
      otherNum: details.custom || 0,
      other: details.customText || '',
      ...data
    };
  }

  let xs = clampShirtQty(data.xs);
  let s = clampShirtQty(data.s);
  let m = clampShirtQty(data.m);
  let l = clampShirtQty(data.l);
  let xl = clampShirtQty(data.xl);
  let xxl = clampShirtQty(data.xxl);
  let otherNum = clampShirtQty(data.otherNum);
  let otherText = String(data.other ?? '').trim();

  if (xs + s + m + l + xl + xxl + otherNum === 0 && data.summary) {
    const summary = String(data.summary);

    const xsMatch = summary.match(/\bXS\s*\((\d+)\)/i);
    if (xsMatch) xs = clampShirtQty(xsMatch[1]);

    const sMatch = summary.match(/(?:^|[^X\w])S\s*\((\d+)\)/i);
    if (sMatch) s = clampShirtQty(sMatch[1]);

    const mMatch = summary.match(/\bM\s*\((\d+)\)/i);
    if (mMatch) m = clampShirtQty(mMatch[1]);

    const lMatch = summary.match(/(?:^|[^X\w])L\s*\((\d+)\)/i);
    if (lMatch) l = clampShirtQty(lMatch[1]);

    const xlMatch = summary.match(/(?:^|[^2\w])XL\s*\((\d+)\)/i);
    if (xlMatch) xl = clampShirtQty(xlMatch[1]);

    const xxlMatch = summary.match(/\b(?:2XL|XXL)\s*\((\d+)\)/i);
    if (xxlMatch) xxl = clampShirtQty(xxlMatch[1]);

    const customRegex = /([0-9]+XL|[^\s,()]+)\s*\((\d+)(?:\s*ตัว)?\)/gi;
    let match: RegExpExecArray | null;
    while ((match = customRegex.exec(summary)) !== null) {
      const tag = match[1].toUpperCase().trim();
      if (!['XS', 'S', 'M', 'L', 'XL', '2XL', 'XXL'].includes(tag)) {
        const qty = clampShirtQty(match[2]);
        otherNum += qty;
        if (!otherText) otherText = `${match[1]} (${qty} ตัว)`;
        else if (!otherText.includes(match[1])) otherText += `, ${match[1]} (${qty} ตัว)`;
      }
    }
  }

  const totalQty = xs + s + m + l + xl + xxl + otherNum;
  return { xs, s, m, l, xl, xxl, otherNum, otherText, totalQty };
}

export function productOptions(value: unknown): string[] {
  const arr = Array.isArray(value) ? value : String(value || '').split(',');
  return [...new Set(arr.map(x => String(x).trim()).filter(Boolean))].slice(0, 50);
}

export interface ProductQuoteInput {
  price?: unknown;
  salePrice?: unknown;
  customSizePrice?: unknown;
  maxQuantity?: unknown;
  hasCustomSize?: unknown;
  designs?: unknown;
  colors?: unknown;
  sizes?: unknown;
}

export function productQuote(
  product: ProductQuoteInput,
  selection: Record<string, unknown>,
  quantity: number,
  requireSelection = true
): ProductQuote {
  const price = Number(product.price);
  const extra = Number(product.customSizePrice || 0);
  const sale = product.salePrice === '' || product.salePrice == null ? null : Number(product.salePrice);
  const maximum = Number(product.maxQuantity || 99);

  if (
    !Number.isFinite(price) ||
    price < 0 ||
    !Number.isFinite(extra) ||
    extra < 0 ||
    (sale !== null && (!Number.isFinite(sale) || sale < 0 || sale > price)) ||
    !Number.isInteger(maximum) ||
    maximum < 1 ||
    maximum > 999
  ) {
    throw new Error('กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า');
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > maximum) {
    throw new Error('จำนวนสินค้าไม่ถูกต้อง');
  }
  if (requireSelection) {
    (['designs', 'colors', 'sizes'] as const).forEach(key => {
      const options = productOptions(product[key]);
      if (key === 'sizes' && product.hasCustomSize) options.push('ไซส์พิเศษ');
      if (options.length && !options.includes(String(selection[key] ?? ''))) {
        throw new Error('กรุณาเลือกแบบ สี และไซส์ให้ครบ');
      }
    });
  }
  const unitPrice =
    Math.round(((sale ?? price) + (selection.sizes === 'ไซส์พิเศษ' && product.hasCustomSize ? extra : 0)) * 100) / 100;
  return {
    unitPrice,
    totalPrice: Math.round(unitPrice * quantity * 100) / 100,
    quantity
  };
}
