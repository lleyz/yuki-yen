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

// ---------- Expenses ----------
// An expense is { ts, cat, yen, sgd, rate, shop? }:
// ts = time logged (ms), yen = amount paid incl. tax, sgd = S$ at the rate used then.

export const CATEGORIES = [
  { id: 'food', label: 'Food' },
  { id: 'transport', label: 'Transport' },
  { id: 'shopping', label: 'Shopping' },
  { id: 'stay', label: 'Stay' },
  { id: 'fun', label: 'Fun' },
  { id: 'other', label: 'Other' },
];

export function categoryLabel(id) {
  const c = CATEGORIES.find((x) => x.id === id);
  return c ? c.label : 'Other';
}

// Local calendar day, zero-padded: "2026-12-23".
export function dayKey(ts) {
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const cents = (n) => Math.round(Number(n) * 100);
const fromCents = (c) => Math.round(c) / 100;

export function summarizeExpenses(list) {
  const items = Array.isArray(list) ? list : [];
  let yen = 0;
  let sgdCents = 0;
  const days = new Map();
  const cats = new Map();
  for (const e of items) {
    yen += e.yen;
    sgdCents += cents(e.sgd);
    const k = dayKey(e.ts);
    if (!days.has(k)) days.set(k, { day: k, totalYen: 0, sgdCents: 0, items: [] });
    const d = days.get(k);
    d.totalYen += e.yen;
    d.sgdCents += cents(e.sgd);
    d.items.push(e);
    const c = CATEGORIES.some((x) => x.id === e.cat) ? e.cat : 'other';
    if (!cats.has(c)) cats.set(c, { id: c, label: categoryLabel(c), totalYen: 0, sgdCents: 0 });
    const cc = cats.get(c);
    cc.totalYen += e.yen;
    cc.sgdCents += cents(e.sgd);
  }
  const byDay = [...days.values()]
    .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))
    .map((d) => ({
      day: d.day,
      totalYen: d.totalYen,
      totalSgd: fromCents(d.sgdCents),
      items: d.items.slice().sort((a, b) => a.ts - b.ts),
    }));
  const byCategory = [...cats.values()]
    .sort((a, b) => b.totalYen - a.totalYen)
    .map((c) => ({
      id: c.id,
      label: c.label,
      totalYen: c.totalYen,
      totalSgd: fromCents(c.sgdCents),
      share: yen > 0 ? c.totalYen / yen : 0,
    }));
  return { count: items.length, totalYen: yen, totalSgd: fromCents(sgdCents), byDay, byCategory };
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Spreadsheet export, oldest first. Opens in Excel, Numbers and Google Sheets.
export function expensesToCSV(list) {
  const rows = [['Date', 'Time', 'Category', 'Yen', 'SGD', 'Rate (yen per S$1)', 'Tax-free shop']];
  const items = (Array.isArray(list) ? list : []).slice().sort((a, b) => a.ts - b.ts);
  for (const e of items) {
    const d = new Date(e.ts);
    const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    rows.push([dayKey(e.ts), time, categoryLabel(e.cat), e.yen, Number(e.sgd).toFixed(2), e.rate, e.shop || '']);
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
