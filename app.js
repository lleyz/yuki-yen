// Yuki Yen — UI, state and localStorage. Pure maths lives in calc.js.
import {
  DEFAULT_RATE, REFUND_MIN_YEN,
  totalYen, preTaxYen, toSGD, parseRate,
  shopSummary, totalRefundYen, formatYen, formatSGD,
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
  digits: '',          // price being typed, as text
  rateText: '',        // rate being typed, as text
  editingRate: false,
  justAdded: null,     // { yen, shopName } after a successful add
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
  if (['convert', 'receipts', 'airport'].includes(saved.tab)) state.tab = saved.tab;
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

const TAB_IDS = ['convert', 'receipts', 'airport'];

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
  if (state.justAdded) {
    return `Added ${formatYen(state.justAdded.yen)} (before tax) to ${state.justAdded.shopName} ✓`;
  }
  const price = priceValue();
  if (price === 0 && state.switchedTo) {
    return `Now adding to ${state.switchedTo}. Type a price, then tap + Receipt.`;
  }
  if (price > 0) {
    const pre = preTaxYen(price, state.taxMode);
    if (pre >= REFUND_MIN_YEN) {
      const back = toSGD(shopSummary([pre]).refundYen, state.rate);
      return `At a tax-free shop: about ${formatSGD(back)} back at departure, before any fees.`;
    }
    return `Tap + Receipt to add this to ${activeShop() ? activeShop().name : nextShopName()}.`;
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
    empty.textContent = 'No shops yet. Add one below, or use + Receipt on the Convert tab.';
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

  const addBtn = $('#addReceiptBtn');
  if (addBtn) addBtn.addEventListener('click', addReceipt);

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

function addReceipt() {
  if (state.editingRate) return;
  const price = priceValue();
  if (price <= 0) return;
  const yen = preTaxYen(price, state.taxMode);
  let shop = activeShop();
  if (!shop) {
    shop = { id: `s${Date.now()}`, name: nextShopName(), date: todayKey(), items: [] };
    state.shops.push(shop);
    state.activeShopId = shop.id;
  }
  shop.items.push(yen);
  state.digits = '';
  state.justAdded = { yen, shopName: shop.name };
  state.switchedTo = null;
  save();
  render();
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
