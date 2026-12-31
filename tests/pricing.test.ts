import { describe, expect, it } from 'vitest';
import {
  EXTRA_PRICE,
  MULTI_SHIRT_DISCOUNT,
  PRICE_PER_SHIRT,
  calculateShirtBooking,
  clampShirtQty,
  extractBookingSizes,
  productOptions,
  productQuote
} from '../src/lib/pricing';

describe('pricing.ts', () => {
  describe('clampShirtQty', () => {
    it('clamps negative, non-numeric, and overflow quantities safely', () => {
      expect(clampShirtQty(0)).toBe(0);
      expect(clampShirtQty(-1)).toBe(0);
      expect(clampShirtQty(-5)).toBe(0);
      expect(clampShirtQty(1)).toBe(1);
      expect(clampShirtQty(999)).toBe(999);
      expect(clampShirtQty(9999999)).toBe(999);
      expect(clampShirtQty(2.9)).toBe(2);
      expect(clampShirtQty('3')).toBe(3);
      expect(clampShirtQty('abc')).toBe(0);
      expect(clampShirtQty('NaN')).toBe(0);
      expect(clampShirtQty(undefined)).toBe(0);
      expect(clampShirtQty(null)).toBe(0);
      expect(clampShirtQty(NaN)).toBe(0);
      expect(clampShirtQty(Infinity)).toBe(0);
      expect(clampShirtQty('<script>alert(1)</script>')).toBe(0);
      expect(clampShirtQty("'; DROP TABLE bookings;--")).toBe(0);
    });
  });

  describe('calculateShirtBooking (ported from stress_and_resilience_test.js + edge cases)', () => {
    it('computes [0, 0 -> 0] for empty booking', () => {
      const res = calculateShirtBooking({ xs: 0, s: 0, m: 0, l: 0, xl: 0, xxl: 0, otherNum: 0 });
      expect(res.totalQty).toBe(0);
      expect(res.totalPrice).toBe(0);
      expect(res.normalQty).toBe(0);
      expect(res.summary).toBe('');
      expect(res.summaryParts).toEqual([]);
    });

    it('computes [1, 0 -> 379] for 1 normal shirt (M)', () => {
      const res = calculateShirtBooking({ m: 1 });
      expect(res.totalQty).toBe(1);
      expect(res.totalPrice).toBe(PRICE_PER_SHIRT);
      expect(res.totalPrice).toBe(379);
      expect(res.summary).toBe('M (1)');
    });

    it('computes [2, 0 -> 748] for 2 normal shirts with 10 THB multi-shirt discount', () => {
      const res = calculateShirtBooking({ s: 1, m: 1 });
      expect(res.totalQty).toBe(2);
      expect(res.totalPrice).toBe(2 * PRICE_PER_SHIRT - MULTI_SHIRT_DISCOUNT);
      expect(res.totalPrice).toBe(748);
      expect(res.summary).toBe('S (1), M (1)');
    });

    it('computes [0, 2 -> 808] for 2 custom-size shirts (+30 THB each, -10 THB discount)', () => {
      const res = calculateShirtBooking({ otherNum: 2, otherText: '3XL' });
      expect(res.totalQty).toBe(2);
      expect(res.normalQty).toBe(0);
      expect(res.totalPrice).toBe(2 * (PRICE_PER_SHIRT + EXTRA_PRICE) - MULTI_SHIRT_DISCOUNT);
      expect(res.totalPrice).toBe(808);
      expect(res.otherText).toBe('3XL (2 ตัว)');
      expect(res.summary).toBe('3XL (2 ตัว)');
    });

    it('computes [-1, 0 -> 0] and sanitizes negative values', () => {
      const res1 = calculateShirtBooking({ xs: -1 });
      expect(res1.totalQty).toBe(0);
      expect(res1.totalPrice).toBe(0);

      const res2 = calculateShirtBooking({ m: -5, xl: -10 });
      expect(res2.totalQty).toBe(0);
      expect(res2.totalPrice).toBe(0);
    });

    it('handles string garbage, XSS, and SQL injection payloads safely', () => {
      const garbage = calculateShirtBooking({
        xs: 'abc' as unknown as number,
        s: 'NaN' as unknown as number,
        m: undefined,
        l: null as unknown as number,
        xl: 'one' as unknown as number,
        xxl: 0,
        otherNum: 0
      });
      expect(garbage.totalQty).toBe(0);
      expect(garbage.totalPrice).toBe(0);

      const xss = calculateShirtBooking({ xs: '<script>alert(1)</script>' as unknown as number });
      expect(xss.totalQty).toBe(0);
      expect(xss.totalPrice).toBe(0);

      const sqli = calculateShirtBooking({ xs: "'; DROP TABLE bookings;--" as unknown as number });
      expect(sqli.totalQty).toBe(0);
      expect(sqli.totalPrice).toBe(0);
    });

    it('clamps overflow quantity 9999999 to 999', () => {
      const res = calculateShirtBooking({ xs: 9999999 });
      expect(res.totalQty).toBe(999);
      expect(res.totalPrice).toBe(999 * PRICE_PER_SHIRT - MULTI_SHIRT_DISCOUNT);
    });

    it('combines normal and custom sizes with fallback custom label', () => {
      const res = calculateShirtBooking({ xs: 1, xxl: 1, otherNum: 1 });
      expect(res.normalQty).toBe(2);
      expect(res.totalQty).toBe(3);
      expect(res.totalPrice).toBe(2 * 379 + 409 - 10);
      expect(res.summary).toBe('XS (1), 2XL (1), ไซส์อื่นๆ (1 ตัว)');
    });
  });

  describe('extractBookingSizes', () => {
    it('extracts direct numeric fields and legacy details object', () => {
      expect(extractBookingSizes(null)).toEqual({
        xs: 0,
        s: 0,
        m: 0,
        l: 0,
        xl: 0,
        xxl: 0,
        otherNum: 0,
        otherText: '',
        totalQty: 0
      });

      expect(
        extractBookingSizes({
          details: { xs: 1, m: 2, custom: 1, customText: '4XL' }
        })
      ).toEqual({
        xs: 1,
        s: 0,
        m: 2,
        l: 0,
        xl: 0,
        xxl: 0,
        otherNum: 1,
        otherText: '4XL',
        totalQty: 4
      });
    });

    it('falls back to regex parsing of summary when numeric fields sum to 0', () => {
      const parsed = extractBookingSizes({
        xs: 0,
        s: 0,
        m: 0,
        l: 0,
        xl: 0,
        xxl: 0,
        otherNum: 0,
        summary: 'XS (1), S (2), M (3), L (1), XL (2), 2XL (4), 3XL (2 ตัว)'
      });
      expect(parsed.xs).toBe(1);
      expect(parsed.s).toBe(2);
      expect(parsed.m).toBe(3);
      expect(parsed.l).toBe(1);
      expect(parsed.xl).toBe(2);
      expect(parsed.xxl).toBe(4);
      expect(parsed.otherNum).toBe(2);
      expect(parsed.otherText).toBe('3XL (2 ตัว)');
      expect(parsed.totalQty).toBe(15);
    });

    it('does not misread XS/XL/2XL as S or L in summary regex fallback', () => {
      const parsed = extractBookingSizes({
        summary: 'XS (2), XL (3), XXL (1)'
      });
      expect(parsed.xs).toBe(2);
      expect(parsed.s).toBe(0);
      expect(parsed.l).toBe(0);
      expect(parsed.xl).toBe(3);
      expect(parsed.xxl).toBe(1);
      expect(parsed.otherNum).toBe(0);
      expect(parsed.totalQty).toBe(6);
    });
  });

  describe('productOptions & productQuote', () => {
    it('normalizes comma-separated and array product options with deduplication and 50-item cap', () => {
      expect(productOptions(' S, M , S , , L ')).toEqual(['S', 'M', 'L']);
      expect(productOptions(['Red', ' Red ', 'Blue', ''])).toEqual(['Red', 'Blue']);
      const sixty = Array.from({ length: 60 }, (_, i) => `Opt${i}`);
      expect(productOptions(sixty)).toHaveLength(50);
    });

    it('validates product pricing, salePrice, maxQuantity, quantity, and selections', () => {
      expect(() => productQuote({ price: -1 }, {}, 1, false)).toThrow(
        'กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า'
      );
      expect(() => productQuote({ price: 100, customSizePrice: -5 }, {}, 1, false)).toThrow(
        'กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า'
      );
      expect(() => productQuote({ price: 100, salePrice: 120 }, {}, 1, false)).toThrow(
        'กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า'
      );
      expect(() => productQuote({ price: 100, salePrice: -1 }, {}, 1, false)).toThrow(
        'กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า'
      );
      expect(() => productQuote({ price: 100, maxQuantity: 1000 }, {}, 1, false)).toThrow(
        'กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า'
      );
      expect(() => productQuote({ price: 100, maxQuantity: 1.5 }, {}, 1, false)).toThrow(
        'กรุณาตรวจสอบราคาและจำนวนสูงสุดของสินค้า'
      );

      expect(() => productQuote({ price: 100, maxQuantity: 5 }, {}, 0, false)).toThrow(
        'จำนวนสินค้าไม่ถูกต้อง'
      );
      expect(() => productQuote({ price: 100, maxQuantity: 5 }, {}, 6, false)).toThrow(
        'จำนวนสินค้าไม่ถูกต้อง'
      );
      expect(() => productQuote({ price: 100, maxQuantity: 5 }, {}, 1.5, false)).toThrow(
        'จำนวนสินค้าไม่ถูกต้อง'
      );

      expect(() =>
        productQuote(
          { price: 250, designs: ['A', 'B'], colors: ['Black'], sizes: ['M', 'L'] },
          { designs: 'A', colors: 'Black', sizes: '' },
          1,
          true
        )
      ).toThrow('กรุณาเลือกแบบ สี และไซส์ให้ครบ');
    });

    it('calculates unitPrice and totalPrice with salePrice rounding and custom size surcharge', () => {
      const regular = productQuote(
        { price: 299.99, salePrice: '', designs: ['Classic'], sizes: ['M'] },
        { designs: 'Classic', sizes: 'M' },
        2,
        true
      );
      expect(regular).toEqual({ unitPrice: 299.99, totalPrice: 599.98, quantity: 2 });

      const discountedWithRounding = productQuote(
        {
          price: 300,
          salePrice: 199.335,
          hasCustomSize: true,
          customSizePrice: 30.111,
          sizes: ['M', 'L']
        },
        { sizes: 'ไซส์พิเศษ' },
        3,
        true
      );
      expect(discountedWithRounding.unitPrice).toBe(229.45);
      expect(discountedWithRounding.totalPrice).toBe(688.35);
      expect(discountedWithRounding.quantity).toBe(3);

      const freeSale = productQuote({ price: 100, salePrice: 0 }, {}, 2, false);
      expect(freeSale).toEqual({ unitPrice: 0, totalPrice: 0, quantity: 2 });
    });
  });
});
