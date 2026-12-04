// List-style entry: every customer with one KG box. Used on the Dashboard and the Quick Entry page.
// No rates are shown here: the rate comes from the customer (set in Customers) or the default rate.
// Blank or 0 = "no milk from/for this person" and is simply skipped. Decimals (2.5 / 2,5) are fine.
import { store, TABLE, addEntries, updateEntry, ensureLoaded, isClosed } from './api.js';
import { defaultRate, qty, sumQty } from './calc.js';
import { $, $$, confirmDialog, currentShift, esc, fmtDate, fmtDay, kg, parseNum, shiftLabel, sortByName, todayISO, toast } from './utils.js';
import { customersFor, emptyState, errMsg, kindLabel, partyLabel } from './ui.js';

const EPS = 0.0001;

export const lastShift = () => {
  try { return sessionStorage.getItem('shift') || currentShift(); } catch { return currentShift(); }
};
export const rememberShift = (s) => {
  try { sessionStorage.setItem('shift', s); } catch { /* storage unavailable */ }
};

// Remembered while the app stays open, so Dashboard and Quick Entry always agree.
const state = { kind: 'collection', date: todayISO(), shift: lastShift(), showAll: false };

/** Mounts the list entry into `root`. Returns a promise that resolves after the first draw. */
export function mountQuickEntry(root, { title = '', resetDate = false, params = {}, onSaved } = {}) {
  if (resetDate) state.date = todayISO();
  if (params.kind) state.kind = params.kind === 'sale' ? 'sale' : 'collection';
  if (params.date) state.date = params.date;
  if (params.shift) state.shift = params.shift;

  const draw = async () => {
    await ensureLoaded(state.date).catch(() => {});
    const { kind } = state;
    const rows = store[TABLE[kind]];
    const list = state.showAll ? sortByName(store.customers.filter((c) => c.active)) : customersFor(kind);
    const existing = (id) => rows.find((r) => r.customer_id === id && r.entry_date === state.date && r.shift === state.shift);
    const closed = isClosed(state.date);

    root.innerHTML = `
      ${title ? `<h2>${esc(title)}</h2>` : ''}
      <div class="quick-controls">
        <div class="seg" role="radiogroup" aria-label="Type">${[['collection', 'Collection'], ['sale', 'Selling']].map(([v, l]) => `<label><input type="radio" name="q-kind" value="${v}" ${v === kind ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <label class="field"><span>Date</span><input type="date" id="q-date" value="${state.date}"></label>
        <div class="seg" role="radiogroup" aria-label="Shift">${[['morning', '☀ Morning'], ['evening', '🌙 Evening']].map(([v, l]) => `<label><input type="radio" name="q-shift" value="${v}" ${v === state.shift ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      </div>
      ${closed ? `<div class="banner banner-warn"><strong>This week is finalised.</strong><span>Re-open it from Reports to add or change entries.</span></div>` : ''}
      ${list.length ? `
      <div class="quick-list">
        <div class="quick-head"><span>${partyLabel(kind)}</span><span>KG</span></div>
        ${list.map((c) => {
          const ex = existing(c.id);
          return `<div class="quick-row" data-id="${c.id}" ${ex ? `data-ex="${ex.id}"` : ''}>
            <label for="q-${c.id}" class="quick-name">${esc(c.name)} ${ex ? '<span class="badge badge-ok">saved</span>' : ''}</label>
            <input id="q-${c.id}" class="q-qty" type="text" inputmode="decimal" enterkeyhint="next" autocomplete="off" placeholder="0" value="${ex ? ex.quantity_kg : ''}" aria-label="KG for ${esc(c.name)}">
          </div>`;
        }).join('')}
      </div>
      <p class="muted quick-hint">Leave blank or write 0 for anyone with no milk. Decimals are fine (2.5).</p>
      <label class="check"><input type="checkbox" id="q-all" ${state.showAll ? 'checked' : ''}> Show all customers</label>
      ${kind === 'sale' ? '<label class="check"><input type="checkbox" id="q-paid"> New deliveries are <b>Paid</b></label>' : ''}
      <div class="quick-foot"><div>Total: <strong id="q-total">0 KG</strong></div><button class="btn btn-primary btn-lg" id="q-save">Save all</button></div>`
        : `${emptyState(`No ${partyLabel(kind).toLowerCase()}s yet`, 'Add customers first in <a href="#/customers">Customers</a>.')}<label class="check"><input type="checkbox" id="q-all" ${state.showAll ? 'checked' : ''}> Show all customers</label>`}`;
    updateTotal();
  };

  const updateTotal = () => {
    const t = $$('.q-qty', root).reduce((a, i) => {
      const v = parseNum(i.value);
      return a + (Number.isFinite(v) ? v : 0);
    }, 0);
    const el = $('#q-total', root);
    if (el) el.textContent = kg(t);
  };

  root.addEventListener('input', (e) => e.target.classList?.contains('q-qty') && updateTotal());
  root.addEventListener('keydown', (e) => {
    // Enter jumps to the next customer's box (fast entry on phone keyboards)
    if (e.key !== 'Enter' || !e.target.classList?.contains('q-qty')) return;
    e.preventDefault();
    const boxes = $$('.q-qty', root);
    const next = boxes[boxes.indexOf(e.target) + 1];
    next ? next.focus() : $('#q-save', root)?.focus();
  });
  root.addEventListener('change', (e) => {
    if (e.target.name === 'q-kind') { state.kind = e.target.value; draw(); }
    else if (e.target.name === 'q-shift') { state.shift = e.target.value; rememberShift(state.shift); draw(); }
    else if (e.target.id === 'q-date' && e.target.value) { state.date = e.target.value; draw(); }
    else if (e.target.id === 'q-all') { state.showAll = e.target.checked; draw(); }
  });
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('#q-save');
    if (!btn) return;
    btn.disabled = true;
    try {
      if (await saveAll()) {
        await draw();
        onSaved?.();
      }
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      btn.disabled = false;
    }
  });

  /** Returns true when something was saved. */
  async function saveAll() {
    const { kind, date, shift } = state;
    const closed = isClosed(date);
    if (closed) throw new Error(`The week ${fmtDay(closed.week_start)} – ${fmtDay(closed.week_end)} is finalised. Re-open it from Reports first.`);
    const all = store[TABLE[kind]];
    const inserts = [];
    const updates = [];
    let soldInList = 0; // total of this shift for the listed customers after saving
    for (const el of $$('.quick-row', root)) {
      const id = el.dataset.id;
      const ex = el.dataset.ex ? all.find((r) => r.id === el.dataset.ex) : null;
      const raw = $('.q-qty', el).value;
      const q = parseNum(raw);
      const c = store.customers.find((x) => x.id === id);
      if (Number.isNaN(q)) throw new Error(`${c?.name ?? 'Customer'}: "${raw}" is not a valid number. Use numbers like 2 or 2.5.`);
      if (q == null || q === 0) { soldInList += ex ? qty(ex) : 0; continue; } // blank / 0 → nothing to save
      soldInList += q;
      if (ex) {
        if (qty(ex) !== q) updates.push([ex.id, { quantity_kg: q }]);
      } else {
        inserts.push({ customer_id: id, entry_date: date, shift, quantity_kg: q, rate: defaultRate(kind, c, store.settings), ...(kind === 'sale' ? { paid: Boolean($('#q-paid', root)?.checked) } : {}) });
      }
    }
    if (!inserts.length && !updates.length) {
      toast('Nothing new to save. Enter KG for at least one customer.', 'error');
      return false;
    }
    if (kind === 'sale') {
      const listed = new Set($$('.quick-row', root).map((r) => r.dataset.id));
      const others = sumQty(store.sales.filter((r) => r.entry_date === date && !(r.shift === shift && listed.has(r.customer_id))));
      const collected = sumQty(store.collections.filter((r) => r.entry_date === date));
      if (others + soldInList - collected > EPS) {
        const ok = await confirmDialog({ title: 'Selling is more than collection', message: `On <b>${fmtDate(date)}</b> collection is <b>${kg(collected)}</b> but selling would be <b>${kg(others + soldInList)}</b>.`, confirmText: 'Save anyway', danger: true });
        if (!ok) return false;
      }
    }
    if (inserts.length) await addEntries(kind, inserts);
    for (const [id, patch] of updates) await updateEntry(kind, id, patch);
    const n = inserts.length + updates.length;
    toast(`Saved ${n} ${kindLabel(kind).toLowerCase()} ${n === 1 ? 'entry' : 'entries'} (${shiftLabel(shift)})`);
    return true;
  }

  return draw();
}

/** The standalone #/quick page. */
export async function renderQuick(root, params) {
  root.innerHTML = `<header class="page-head"><div><h1>Quick Entry</h1><p class="muted">One screen for a whole shift. Rates come from each customer’s settings.</p></div></header><section class="card" id="quick-card"></section>`;
  await mountQuickEntry($('#quick-card', root), { params });
}
