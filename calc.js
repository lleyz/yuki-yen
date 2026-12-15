// calc.js — pure maths for Yuki Yen. No DOM code in this file.

export const DEFAULT_RATE = 124.47; // yen per S$1
export const REFUND_MIN_YEN = 5000; // before tax, per shop, per day
export const TAX = 0.10;

// The amount actually paid in yen, after any tax is added on.
// taxMode is 'included' (price tag already includes tax) or 'add10'.
export function totalYen(yen, taxMode) {
  const n = Number(yen);
  if (!Number.isFinite(n)) return 0;
  return taxMode === 'add10' ? Math.round(n * (1 + TAX)) : Math.round(n);
}

// The before-tax amount, which is what the ¥5,000 refund minimum counts.
export function preTaxYen(yen, taxMode) {
  const n = Number(yen);
  if (!Number.isFinite(n)) return 0;
  return taxMode === 'add10' ? Math.round(n) : Math.round(n / (1 + TAX));
}

// Yen to Singapore dollars, rounded to the cent. null for a unusable rate.
export function toSGD(yen, rate) {
  const n = Number(yen);
  if (!Number.isFinite(n)) return null;
  if (!(Number(rate) > 0)) return null;
  return Math.round((n / Number(rate)) * 100) / 100;
}

// "124.47" -> 124.47, anything else that is not a positive number -> null.
export function parseRate(text) {
  if (typeof text !== 'string') return null;
  const s = text.trim();
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

// items: array of pre-tax yen numbers for one shop.
export function shopSummary(items) {
  const list = Array.isArray(items) ? items : [];
  let preTotal = 0;
  for (const item of list) {
    const n = Number(item);
    if (Number.isFinite(n)) preTotal += n;
  }
  return {
    preTotal,
    qualifies: preTotal >= REFUND_MIN_YEN,
    refundYen: Math.round(preTotal * TAX),
    shortByYen: Math.max(0, REFUND_MIN_YEN - preTotal),
  };
}

// shops: array of item arrays. Only shops that reached the minimum count.
export function totalRefundYen(shops) {
  const list = Array.isArray(shops) ? shops : [];
  let total = 0;
  for (const items of list) {
    const s = shopSummary(items);
    if (s.qualifies) total += s.refundYen;
  }
  return total;
}

// 1234567 -> "¥1,234,567"
export function formatYen(n) {
  const value = Math.round(Number(n));
  if (!Number.isFinite(value)) return '¥0';
  const sign = value < 0 ? '-' : '';
  const digits = String(Math.abs(value));
  return `${sign}¥${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
}

// 48.04 -> "S$48.04", null -> "S$ –"
export function formatSGD(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return 'S$ –';
  const value = Number(n);
  const sign = value < 0 ? '-' : '';
  return `${sign}S$${Math.abs(value).toFixed(2)}`;
}
