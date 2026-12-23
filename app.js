// Yuki Yen — UI, state and localStorage. Pure maths lives in calc.js.
import {
  DEFAULT_RATE, REFUND_MIN_YEN,
  totalYen, preTaxYen, toSGD, parseRate,
  shopSummary, totalRefundYen, formatYen, formatSGD,
  CATEGORIES, categoryLabel, summarizeExpenses, expensesToCSV,
} from './calc.js';

const KEY = 'yuki-yen/v1';
const MAX_DIGITS = 8;
const MAX_RATE_LEN = 7;

const state = {
  rate: DEFAULT_RATE,
  taxMode: 'included',
  shops: [],
  activeShopId: null,
  tab: 'convert',
  checks: {},
  expenses: [],        // { id, ts, cat, yen, sgd, rate, shopId?, shop?, pre? }
  digits: '',          // price being typed, as text
  rateText: '',        // rate being typed, as text
  editingRate: false,
  justAdded: null,     // { text } after a successful add
  switchedTo: null,    // shop name just picked on the Receipts tab
  expanded: new Set(),  // shop ids whose item list is open
};

/* ---------- storage ---------- */

function load() {
  let saved = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw);
  } catch { saved = null; }
  if (!saved || typeof saved !== 'object') return;
  const rate = parseRate(String(saved.rate ?? ''));
  if (rate !== null) state.rate = rate;
  if (saved.taxMode === 'included' || saved.taxMode === 'add10') state.taxMode = saved.taxMode;
  if (Array.isArray(saved.shops)) {
    state.shops = saved.shops
      .filter((s) => s && typeof s === 'object')
      .map((s, i) => ({
        id: String(s.id ?? `s${i}`),
        name: String(s.name ?? `Shop ${i + 1}`),
        date: String(s.date ?? todayKey()),
        items: Array.isArray(s.items)
          ? s.items.filter((n) => Number.isFinite(Number(n))).map((n) => Number(n))
          : [],
      }));
  }
  state.activeShopId = state.shops.some((s) => s.id === saved.activeShopId)
    ? saved.activeShopId
    : (state.shops.length ? state.shops[state.shops.length - 1].id : null);
  if (['convert', 'receipts', 'expenses', 'airport'].includes(saved.tab)) state.tab = saved.tab;
  if (Array.isArray(saved.expenses)) {
    const cats = CATEGORIES.map((c) => c.id);
    state.expenses = saved.expenses
      .filter((e) => e && Number.isFinite(Number(e.ts)) && Number.isFinite(Number(e.yen)) && Number(e.yen) > 0)
      .map((e, i) => ({
        id: String(e.id ?? `e${i}`),
        ts: Number(e.ts),
        cat: cats.includes(e.cat) ? e.cat : 'other',
        yen: Math.round(Number(e.yen)),
        sgd: Number.isFinite(Number(e.sgd)) ? Number(e.sgd) : 0,
        rate: Number.isFinite(Number(e.rate)) ? Number(e.rate) : state.rate,
        ...(e.shopId ? { shopId: String(e.shopId), shop: String(e.shop ?? ''), pre: Number(e.pre) } : {}),
      }));
  }
  if (saved.checks && typeof saved.checks === 'object') state.checks = { ...saved.checks };
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify({
      rate: state.rate,
      taxMode: state.taxMode,
      shops: state.shops,
      activeShopId: state.activeShopId,
      tab: state.tab,
      checks: state.checks,
      expenses: state.expenses,
    }));
  } catch { /* storage full or blocked: the app still works for this visit */ }
}

/* ---------- small helpers ---------- */

const $ = (sel) => document.querySelector(sel);

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function shortDate(iso) {
  const parts = String(iso).split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function nextShopName() {
  return `Shop ${state.shops.length + 1}`;
}

function activeShop() {
  return state.shops.find((s) => s.id === state.activeShopId) || null;
}

/* ---------- tabs ---------- */

const TAB_IDS = ['convert', 'receipts', 'expenses', 'airport'];

function showTab(name) {
  if (!TAB_IDS.includes(name)) name = 'convert';
  state.tab = name;
  for (const id of TAB_IDS) {
    const panel = document.getElementById(`panel-${id}`);
    const tab = document.getElementById(`tab-${id}`);
    const on = id === name;
    if (panel) panel.hidden = !on;
    if (panel) panel.classList.toggle('is-active', on);
    if (tab) {
      tab.classList.toggle('is-on', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }
  save();
  render();
}

/* ---------- convert screen ---------- */

function priceValue() {
  return state.digits === '' ? 0 : Number(state.digits);
}

function renderConvert() {
  const price = priceValue();

  // Big slots
  const yenDisplay = $('#yenDisplay');
  const sgdDisplay = $('#sgdDisplay');
  const priceLabel = $('#priceLabel');
  const taxNote = $('#taxNote');
  const hint = $('#hintLine');

  if (state.editingRate) {
    if (priceLabel) priceLabel.textContent = 'My rate: yen per S$1';
    if (yenDisplay) yenDisplay.textContent = state.rateText === '' ? '¥0' : state.rateText;
    if (sgdDisplay) sgdDisplay.textContent = formatSGD(toSGD(1, Number(state.rateText || 0)));
    if (taxNote) taxNote.textContent = 'Tap the rate button again to save.';
  } else {
    const total = totalYen(price, state.taxMode);
    if (priceLabel) priceLabel.textContent = 'Price tag (yen)';
    if (yenDisplay) yenDisplay.textContent = formatYen(price);
    if (sgdDisplay) sgdDisplay.textContent = formatSGD(toSGD(total, state.rate));
    if (taxNote) taxNote.textContent = `${formatYen(total)} with tax`;
  }

  if (hint) {
    hint.textContent = hintText();
    hint.classList.toggle('is-good', !state.editingRate && price >= REFUND_MIN_YEN);
  }

  // Tax buttons
  for (const btn of document.querySelectorAll('[data-tax-mode]')) {
    const on = btn.dataset.taxMode === state.taxMode;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // Rate pill
  const pill = $('#ratePill');
  const pillText = $('#ratePillText');
  if (pill) {
    pill.classList.toggle('is-editing', state.editingRate);
    pill.setAttribute('aria-pressed', state.editingRate ? 'true' : 'false');
  }
  if (pillText) {
    pillText.textContent = state.editingRate
      ? 'Save rate ✓'
      : `S$1 = ¥${state.rate}`;
  }

  // Keypad: the 00 key (tagged by its class) becomes a dot while typing a rate
  const specialKey = document.querySelector('.key--alt');
  if (specialKey) {
    specialKey.dataset.key = state.editingRate ? '.' : '00';
    specialKey.textContent = state.editingRate ? '.' : '00';
    specialKey.classList.toggle('key--dot', state.editingRate);
  }
}

function hintText() {
  if (state.editingRate) {
    return 'Type the yen you got for S$1, then tap the rate button to save.';
  }
  if (state.justAdded) return state.justAdded.text;
  const price = priceValue();
  if (price === 0 && state.switchedTo) {
    return `Now adding to ${state.switchedTo}. Type a price, tap + Add, then Tax-free shopping.`;
  }
  if (price > 0) {
    const pre = preTaxYen(price, state.taxMode);
    if (pre >= REFUND_MIN_YEN) {
      const back = toSGD(shopSummary([pre]).refundYen, state.rate);
      return `At a tax-free shop: about ${formatSGD(back)} back at departure, before any fees.`;
    }
    return 'Tap + Add to log it as an expense or tax-free buy.';
  }
  return 'Type the number on the price tag.';
}

/* ---------- receipts screen ---------- */

function renderReceipts() {
  const shops = state.shops;

  // Refund total card
  const totalYenBack = shops.reduce((sum, s) => {
    const info = shopSummary(s.items);
    return sum + (info.qualifies ? info.refundYen : 0);
  }, 0);
  const sgd = toSGD(totalYenBack, state.rate);
  const amountEl = $('#refundAmount');
  const yenEl = $('#refundYen');
  if (amountEl) amountEl.textContent = formatSGD(sgd);
  if (yenEl) yenEl.textContent = `${formatYen(totalRefundYen(shops.map((s) => s.items)))} from shops that reached ${formatYen(REFUND_MIN_YEN)}`;

  // Shop cards
  const list = $('#shopList');
  if (!list) return;
  list.textContent = '';

  if (!shops.length) {
    const empty = document.createElement('p');
    empty.className = 'note';
    empty.textContent = 'No shops yet. Add one below, or tap + Add › Tax-free shopping on the Convert tab.';
    list.appendChild(empty);
    return;
  }

  for (const shop of shops) {
    const info = shopSummary(shop.items);
    const card = document.createElement('article');
    card.className = 'shop';
    if (shop.id === state.activeShopId) card.classList.add('is-active');

    const head = document.createElement('div');
    head.className = 'shop__head';

    const titles = document.createElement('div');
    const nameEl = document.createElement('div');
    nameEl.className = 'shop__name';
    nameEl.textContent = shop.name;
    const dateEl = document.createElement('div');
    dateEl.className = 'shop__date';
    dateEl.textContent = shortDate(shop.date);
    titles.append(nameEl, dateEl);

    const actions = document.createElement('div');
    actions.className = 'shop__actions';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'shop__btn';
    const isActive = shop.id === state.activeShopId;
    addBtn.textContent = isActive ? 'Adding here' : 'Add here';
    addBtn.classList.toggle('is-on', isActive);
    addBtn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    addBtn.setAttribute('aria-label', `Add prices to ${shop.name}`);
    addBtn.addEventListener('click', () => {
      // Pick this shop, then go straight to the keypad to add a price.
      state.activeShopId = shop.id;
      state.justAdded = null;
      state.switchedTo = shop.name;
      showTab('convert');
    });
    actions.appendChild(addBtn);

    head.append(titles, actions);

    const meta = document.createElement('div');
    meta.className = 'shop__meta';
    meta.textContent = `${shop.items.length} item${shop.items.length === 1 ? '' : 's'} · ${formatYen(info.preTotal)} before tax`;

    const bar = document.createElement('div');
    bar.className = 'bar';
    const fill = document.createElement('div');
    fill.className = 'bar__fill';
    if (info.qualifies) fill.classList.add('is-done');
    fill.style.width = `${Math.min(100, (info.preTotal / REFUND_MIN_YEN) * 100)}%`;
    bar.appendChild(fill);

    const status = document.createElement('div');
    status.className = 'status';
    if (info.qualifies) {
      status.classList.add('is-ok');
      status.textContent = `Qualifies · about ${formatYen(info.refundYen)} back`;
    } else {
      status.classList.add('is-short');
      status.textContent = `${formatYen(info.shortByYen)} more to qualify`;
    }

    card.append(head, meta, bar, status);

    // Tap anywhere on the card body (other than its buttons) to expand
    card.addEventListener('click', (event) => {
      if (event.target.closest('button')) return;
      if (state.expanded.has(shop.id)) state.expanded.delete(shop.id);
      else state.expanded.add(shop.id);
      render();
    });

    // Expandable item list
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'shop__toggle';
    toggle.textContent = state.expanded.has(shop.id) ? 'Hide items' : 'Show items';
    toggle.addEventListener('click', () => {
      if (state.expanded.has(shop.id)) state.expanded.delete(shop.id);
      else state.expanded.add(shop.id);
      render();
    });
    card.appendChild(toggle);

    if (state.expanded.has(shop.id)) {
      const wrap = document.createElement('div');
      wrap.className = 'shop__items';
      const ul = document.createElement('ul');
      shop.items.forEach((yen, index) => {
        const li = document.createElement('li');
        li.className = 'item';
        const span = document.createElement('span');
        span.className = 'item__name';
        span.textContent = formatYen(yen);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'item__del';
        del.textContent = 'Remove';
        del.setAttribute('aria-label', `Remove ${formatYen(yen)} from ${shop.name}`);
        del.addEventListener('click', () => {
          shop.items.splice(index, 1);
          const linked = state.expenses.findIndex((e) => e.shopId === shop.id && e.pre === yen);
          if (linked >= 0) state.expenses.splice(linked, 1);
          save();
          render();
        });
        li.append(span, del);
        ul.appendChild(li);
      });
      wrap.appendChild(ul);
      card.appendChild(wrap);
    }

    list.appendChild(card);
  }
}

/* ---------- airport screen ---------- */

function renderAirport() {
  const boxes = document.querySelectorAll('.check[data-key]');
  let done = 0;
  for (const box of boxes) {
    const on = state.checks[box.dataset.key] === true;
    if (on) done += 1;
    box.setAttribute('aria-pressed', on ? 'true' : 'false');
    box.classList.toggle('is-on', on);
  }
  const count = $('#airportCount');
  if (count) count.textContent = `${done} of ${boxes.length} done`;
  const bar = $('#airportBar');
  if (bar) bar.style.width = boxes.length ? `${(done / boxes.length) * 100}%` : '0%';
}

/* ---------- events ---------- */

function wireConvert() {
  const keypad = $('#keypad');
  if (keypad) {
    keypad.addEventListener('click', (event) => {
      const btn = event.target.closest('button[data-key]');
      if (!btn) return;
      pressKey(btn.dataset.key);
    });
  }

  const clearBtn = $('#clearPriceBtn');
  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (state.editingRate) state.rateText = '';
      else state.digits = '';
      state.justAdded = null;
      render();
    });
  }

  const addBtn = $('#addBtn');
  if (addBtn) addBtn.addEventListener('click', openSheet);

  for (const btn of document.querySelectorAll('[data-tax-mode]')) {
    btn.addEventListener('click', () => {
      state.taxMode = btn.dataset.taxMode === 'add10' ? 'add10' : 'included';
      state.justAdded = null;
      save();
      render();
    });
  }

  const pill = $('#ratePill');
  if (pill) {
    pill.addEventListener('click', () => {
      if (state.editingRate) saveRate();
      else startRateEdit();
    });
  }
}

function pressKey(key) {
  if (state.editingRate) {
    if (key === 'back') state.rateText = state.rateText.slice(0, -1);
    else if (key === '.') {
      if (!state.rateText.includes('.')) state.rateText = `${state.rateText}.`;
    } else if (state.rateText.length < MAX_RATE_LEN) {
      state.rateText += key;
    }
    render();
    return;
  }
  if (key === 'back') {
    state.digits = state.digits.slice(0, -1);
  } else if (key === '00') {
    // "00" only appends when there is already something typed
    if (state.digits) state.digits = `${state.digits}00`.slice(0, MAX_DIGITS);
  } else if (/^\d$/.test(key)) {
    state.digits = `${state.digits}${key}`.replace(/^0+(?=\d)/, '').slice(0, MAX_DIGITS);
  }
  state.justAdded = null;
  render();
}

function startRateEdit() {
  state.editingRate = true;
  state.rateText = String(state.rate);
  state.justAdded = null;
  render();
}

function saveRate() {
  const rate = parseRate(state.rateText);
  if (rate !== null) state.rate = rate;
  state.rateText = '';
  state.editingRate = false;
  state.justAdded = null;
  save();
  render();
}

/* ---------- + Add: log an expense or a tax-free buy ---------- */

let lastFocus = null;

function openSheet() {
  if (state.editingRate) return;
  const price = priceValue();
  if (price <= 0) {
    state.justAdded = { text: 'Type a price first, then tap + Add.' };
    render();
    return;
  }
  const paid = totalYen(price, state.taxMode);
  const title = $('#sheetTitle');
  if (title) title.textContent = `Add ${formatYen(paid)} · ${formatSGD(toSGD(paid, state.rate))}`;
  const sub = $('#sheetTaxFreeSub');
  const shop = activeShop();
  if (sub) sub.textContent = `Counts toward the refund at ${shop ? shop.name : nextShopName()}`;
  const sheet = $('#addSheet');
  if (!sheet) return;
  lastFocus = document.activeElement;
  sheet.hidden = false;
  const first = $('#sheetTaxFree');
  if (first) first.focus();
}

function closeSheet() {
  const sheet = $('#addSheet');
  if (sheet) sheet.hidden = true;
  if (lastFocus && lastFocus.focus) lastFocus.focus();
}

function logExpense(cat, extra = {}) {
  const price = priceValue();
  const paid = totalYen(price, state.taxMode);
  const entry = {
    id: `e${Date.now()}${Math.floor(Math.random() * 1000)}`,
    ts: Date.now(),
    cat,
    yen: paid,
    sgd: toSGD(paid, state.rate) ?? 0,
    rate: state.rate,
    ...extra,
  };
  state.expenses.push(entry);
  return entry;
}

function addExpense(cat) {
  if (priceValue() <= 0) { closeSheet(); return; }
  const e = logExpense(cat);
  state.digits = '';
  state.justAdded = { text: `Logged ${formatYen(e.yen)} as ${categoryLabel(cat)} ✓` };
  state.switchedTo = null;
  save();
  closeSheet();
  render();
}

function addTaxFree() {
  const price = priceValue();
  if (price <= 0) { closeSheet(); return; }
  const pre = preTaxYen(price, state.taxMode);
  let shop = activeShop();
  if (!shop) {
    shop = { id: `s${Date.now()}`, name: nextShopName(), date: todayKey(), items: [] };
    state.shops.push(shop);
    state.activeShopId = shop.id;
  }
  shop.items.push(pre);
  logExpense('shopping', { shopId: shop.id, shop: shop.name, pre });
  state.digits = '';
  state.justAdded = { text: `Added ${formatYen(pre)} (before tax) to ${shop.name} ✓` };
  state.switchedTo = null;
  save();
  closeSheet();
  render();
}

function wireSheet() {
  const sheet = $('#addSheet');
  if (!sheet) return;
  sheet.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-sheet]')) { closeSheet(); return; }
    const cat = event.target.closest('button[data-cat]');
    if (cat) { addExpense(cat.dataset.cat); return; }
    if (event.target.closest('#sheetTaxFree')) addTaxFree();
  });
  sheet.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSheet();
  });
}

/* ---------- expenses screen ---------- */

function renderExpenses() {
  const sum = summarizeExpenses(state.expenses);
  const has = sum.count > 0;
  const total = $('#spendTotal');
  const sub = $('#spendSub');
  if (total) total.textContent = formatSGD(sum.totalSgd);
  if (sub) sub.textContent = has
    ? `${formatYen(sum.totalYen)} · ${sum.count} ${sum.count === 1 ? 'expense' : 'expenses'} · ${sum.byDay.length} ${sum.byDay.length === 1 ? 'day' : 'days'}`
    : '¥0 · no expenses yet';
  const empty = $('#expEmpty');
  if (empty) empty.hidden = has;
  for (const id of ['#expDaysCard', '#expCatsCard', '#expActions']) {
    const el = $(id);
    if (el) el.hidden = !has;
  }

  // Day-by-day bars
  const chart = $('#dayChart');
  if (chart) {
    chart.textContent = '';
    const max = Math.max(1, ...sum.byDay.map((d) => d.totalYen));
    for (const d of sum.byDay) {
      const row = document.createElement('div');
      row.className = 'daybar';
      const label = document.createElement('span');
      label.className = 'daybar__label';
      label.textContent = shortDate(d.day);
      const track = document.createElement('span');
      track.className = 'daybar__track';
      const fill = document.createElement('span');
      fill.className = 'daybar__fill';
      fill.style.width = `${Math.max(4, (d.totalYen / max) * 100)}%`;
      track.appendChild(fill);
      const val = document.createElement('span');
      val.className = 'daybar__val';
      val.textContent = formatSGD(d.totalSgd);
      row.append(label, track, val);
      row.setAttribute('aria-label', `${shortDate(d.day)}: ${formatSGD(d.totalSgd)}, ${formatYen(d.totalYen)}`);
      chart.appendChild(row);
    }
  }

  // Category breakdown
  const cats = $('#catList');
  if (cats) {
    cats.textContent = '';
    for (const c of sum.byCategory) {
      const row = document.createElement('div');
      row.className = 'catrow';
      const dot = document.createElement('span');
      dot.className = `cat-dot cat-dot--${c.id}`;
      dot.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'catrow__name';
      name.textContent = c.label;
      const pct = document.createElement('span');
      pct.className = 'catrow__pct';
      pct.textContent = `${Math.round(c.share * 100)}%`;
      const val = document.createElement('span');
      val.className = 'catrow__val';
      val.textContent = formatSGD(c.totalSgd);
      row.append(dot, name, pct, val);
      cats.appendChild(row);
    }
  }

  // List, newest day first
  const list = $('#expList');
  if (list) {
    list.textContent = '';
    for (const d of sum.byDay.slice().reverse()) {
      const card = document.createElement('div');
      card.className = 'card card--exp';
      const head = document.createElement('div');
      head.className = 'expday__head';
      const h = document.createElement('h3');
      h.className = 'exp__h';
      h.textContent = shortDate(d.day);
      const t = document.createElement('span');
      t.className = 'expday__total';
      t.textContent = `${formatSGD(d.totalSgd)} · ${formatYen(d.totalYen)}`;
      head.append(h, t);
      card.appendChild(head);
      const ul = document.createElement('ul');
      ul.className = 'explist';
      for (const e of d.items.slice().reverse()) {
        const li = document.createElement('li');
        li.className = 'exp';
        const dot = document.createElement('span');
        dot.className = `cat-dot cat-dot--${e.cat}`;
        dot.setAttribute('aria-hidden', 'true');
        const main = document.createElement('span');
        main.className = 'exp__main';
        const name = document.createElement('span');
        name.className = 'exp__cat';
        name.textContent = e.shop ? `${categoryLabel(e.cat)} · ${e.shop}` : categoryLabel(e.cat);
        const time = document.createElement('span');
        time.className = 'exp__time';
        const dt = new Date(e.ts);
        time.textContent = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}${e.shop ? ' · tax-free' : ''}`;
        main.append(name, time);
        const amt = document.createElement('span');
        amt.className = 'exp__amt';
        const y = document.createElement('span');
        y.className = 'exp__big';
        y.textContent = formatSGD(e.sgd);
        const s2 = document.createElement('span');
        s2.className = 'exp__small';
        s2.textContent = formatYen(e.yen);
        amt.append(y, s2);
        const del = document.createElement('button');
        del.type = 'button';
        del.className = 'item__del';
        del.textContent = 'Remove';
        del.setAttribute('aria-label', `Remove ${formatYen(e.yen)} ${categoryLabel(e.cat)}${e.shop ? `, also from ${e.shop}` : ''}`);
        del.addEventListener('click', () => removeExpense(e.id));
        li.append(dot, main, amt, del);
        ul.appendChild(li);
      }
      card.appendChild(ul);
      list.appendChild(card);
    }
  }
}

function removeExpense(id) {
  const i = state.expenses.findIndex((e) => e.id === id);
  if (i < 0) return;
  const [e] = state.expenses.splice(i, 1);
  if (e.shopId) {
    // A tax-free buy also leaves its shop's refund total.
    const shop = state.shops.find((s) => s.id === e.shopId);
    if (shop) {
      const k = shop.items.indexOf(e.pre);
      if (k >= 0) shop.items.splice(k, 1);
    }
  }
  save();
  render();
}

async function exportExpenses() {
  const csv = `\uFEFF${expensesToCSV(state.expenses)}`;
  const d = new Date();
  const name = `yuki-yen-expenses-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.csv`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  // Phones: the share sheet lets you save to Files, Drive or email it.
  try {
    const file = new File([blob], name, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Yuki Yen expenses' });
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wireExpenses() {
  const btn = $('#exportBtn');
  if (btn) btn.addEventListener('click', exportExpenses);
}

/* ---------- receipts screen: new shop flow ---------- */

function wireReceipts() {
  const btn = $('#newShopBtn');
  const form = $('#newShopForm');
  const input = $('#shopNameInput');
  const saveBtn = $('#saveShopBtn');

  if (btn && form) {
    btn.addEventListener('click', () => {
      const open = form.hidden;
      form.hidden = !open;
      btn.textContent = open ? 'Close' : '+ New shop';
      if (open) {
        if (!input.value.trim()) input.value = nextShopName();
        input.focus();
      }
    });
  }

  const create = () => {
    const name = input.value.trim() || nextShopName();
    const shop = { id: `s${Date.now()}`, name, date: todayKey(), items: [] };
    state.shops.push(shop);
    state.activeShopId = shop.id;
    save();
    if (form) {
      form.hidden = true;
      btn.textContent = '+ New shop';
      input.value = '';
    }
    render();
  };

  if (saveBtn) saveBtn.addEventListener('click', create);
  if (input) input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') create();
  });
}

/* ---------- airport screen: checklist ---------- */

function wireAirport() {
  document.querySelectorAll('.check[data-key]').forEach((box) => {
    box.addEventListener('click', () => {
      const key = box.dataset.key;
      if (state.checks[key]) delete state.checks[key];
      else state.checks[key] = true;
      save();
      render();
    });
  });

  const reset = $('#resetChecklist');
  if (reset) {
    reset.addEventListener('click', () => {
      state.checks = {};
      save();
      render();
    });
  }
}

/* ---------- tabs, render, boot ---------- */

function wireTabs() {
  for (const id of TAB_IDS) {
    const tab = document.getElementById(`tab-${id}`);
    if (tab) tab.addEventListener('click', () => showTab(id));
  }
}

function render() {
  renderConvert();
  renderReceipts();
  renderExpenses();
  renderAirport();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => { /* offline mode simply stays off */ });
  });
}

function init() {
  load();
  wireConvert();
  wireReceipts();
  wireSheet();
  wireExpenses();
  wireAirport();
  wireTabs();
  render();
  registerServiceWorker();
}

init();


// ---------- Install tip ----------
// Android Chrome: one-tap Install when the browser allows it, otherwise menu steps.
// iPhone: Safari has no install button, so show Share > Add to Home Screen.
(function installTip() {
  const tip = document.getElementById('installTip');
  if (!tip) return;
  const text = document.getElementById('installText');
  const btn = document.getElementById('installBtn');
  const close = document.getElementById('installClose');
  const KEY = 'yuki-yen/install-dismissed';
  const installed = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let dismissed = false;
  try { dismissed = localStorage.getItem(KEY) === '1'; } catch (e) { /* storage blocked */ }
  if (installed || dismissed) return;

  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferred = null;
  const show = (msg, withButton) => {
    text.textContent = msg;
    btn.hidden = !withButton;
    tip.hidden = false;
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    show('Install Yuki Yen on your home screen so it works offline.', true);
  });
  window.addEventListener('appinstalled', () => { tip.hidden = true; });

  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    try { await deferred.userChoice; } catch (e) { /* ignore */ }
    deferred = null;
    tip.hidden = true;
  });
  close.addEventListener('click', () => {
    tip.hidden = true;
    try { localStorage.setItem(KEY, '1'); } catch (e) { /* storage blocked */ }
  });

  if (isIOS) {
    const inSafari = /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|GSA/.test(ua);
    show(inSafari
      ? 'To install: tap Share, then Add to Home Screen.'
      : 'To install: open this page in Safari, then tap Share › Add to Home Screen.', false);
  } else {
    setTimeout(() => {
      if (!deferred && tip.hidden) show('To install: tap ⋮ in Chrome, then Add to Home screen › Install.', false);
    }, 4000);
  }
})();
