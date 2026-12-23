// Tests for the expense tracker maths in calc.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CATEGORIES, categoryLabel, dayKey, summarizeExpenses, expensesToCSV, toSGD,
} from '../calc.js';

const at = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi).getTime();
const exp = (ts, cat, yen, rate = 124.47, shop) => ({ ts, cat, yen, sgd: toSGD(yen, rate), rate, ...(shop ? { shop } : {}) });

test('six categories with labels', () => {
  assert.deepEqual(CATEGORIES.map((c) => c.id), ['food', 'transport', 'shopping', 'stay', 'fun', 'other']);
  assert.equal(categoryLabel('food'), 'Food');
  assert.equal(categoryLabel('nonsense'), 'Other');
});

test('day key is the local calendar day, zero-padded', () => {
  assert.equal(dayKey(at(2026, 12, 3, 23, 59)), '2026-12-03');
  assert.equal(dayKey(at(2026, 12, 4, 0, 1)), '2026-12-04');
});

test('empty list', () => {
  assert.deepEqual(summarizeExpenses([]), { count: 0, totalYen: 0, totalSgd: 0, byDay: [], byCategory: [] });
});

test('totals, days and categories', () => {
  const list = [
    exp(at(2026, 12, 21, 19), 'food', 1200),        // S$9.64
    exp(at(2026, 12, 21, 9), 'transport', 500),     // S$4.02
    exp(at(2026, 12, 22, 15), 'shopping', 5980, 124.47, 'Don Quijote'), // S$48.04
    exp(at(2026, 12, 22, 20), 'food', 3300),        // S$26.51
  ];
  const s = summarizeExpenses(list);
  assert.equal(s.count, 4);
  assert.equal(s.totalYen, 10980);
  assert.equal(s.totalSgd, 88.21);
  assert.deepEqual(s.byDay.map((d) => [d.day, d.totalYen, d.totalSgd]), [
    ['2026-12-21', 1700, 13.66],
    ['2026-12-22', 9280, 74.55],
  ]);
  assert.deepEqual(s.byDay[0].items.map((e) => e.cat), ['transport', 'food']); // oldest first within a day
  assert.deepEqual(s.byCategory.map((c) => [c.id, c.totalYen, c.totalSgd]), [
    ['shopping', 5980, 48.04],
    ['food', 4500, 36.15],
    ['transport', 500, 4.02],
  ]);
  assert.equal(Math.round(s.byCategory[0].share * 1000), 545);
});

test('S$ keeps the rate used when each expense was logged', () => {
  const s = summarizeExpenses([exp(at(2026, 12, 21), 'food', 1200, 124.47), exp(at(2026, 12, 22), 'food', 1200, 120)]);
  assert.equal(s.totalSgd, 9.64 + 10);
});

test('CSV export, oldest first, with quoting', () => {
  const csv = expensesToCSV([
    exp(at(2026, 12, 22, 15, 5), 'shopping', 5980, 124.47, 'Don "Donki", Shibuya'),
    exp(at(2026, 12, 21, 9, 30), 'transport', 500),
  ]);
  assert.equal(csv,
    'Date,Time,Category,Yen,SGD,Rate (yen per S$1),Tax-free shop\r\n' +
    '2026-12-21,09:30,Transport,500,4.02,124.47,\r\n' +
    '2026-12-22,15:05,Shopping,5980,48.04,124.47,"Don ""Donki"", Shibuya"\r\n');
});
