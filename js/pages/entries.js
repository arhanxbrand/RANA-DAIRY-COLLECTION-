// Daily Collection page, Milk Selling page and the Quick Entry (batch) page.
import { store, TABLE, addEntries, updateEntry, ensureLoaded, isClosed } from '../api.js';
import { dayMatrix, defaultRate, sumQty, qty, amt } from '../calc.js';
import { $, $$, choose, confirmDialog, currentShift, esc, fmtDate, fmtDay, kg, money, num, shiftLabel, todayISO, toast, weekRange } from '../utils.js';
import { bindEntryActions, customersFor, emptyState, entryFormHTML, entryTableHTML, errMsg, kindLabel, mountEntryForm, partyLabel, customerName } from '../ui.js';

const EPS = 0.0001;
const lastShift = () => {
  try { return sessionStorage.getItem('shift') || currentShift(); } catch { return currentShift(); }
};
const rememberShift = (s) => {
  try { sessionStorage.setItem('shift', s); } catch { /* ignore */ }
};

export const renderCollection = (root, params) => renderEntryPage(root, params, 'collection');
export const renderSales = (root, params) => renderEntryPage(root, params, 'sale');

async function renderEntryPage(root, params, kind) {
  const state = { date: params.date || todayISO(), shift: params.shift || lastShift() };
  await ensureLoaded(weekRange(state.date, store.settings.week_start).from);
  const noParty = !customersFor(kind).length;

  root.innerHTML = `
    <header class="page-head"><div><h1>${kind === 'collection' ? 'Daily Milk Collection' : 'Milk Selling / Delivery'}</h1>
      <p class="muted">${kind === 'collection' ? 'Record milk collected from suppliers.' : 'Record milk delivered to buyers.'}</p></div></header>
    ${noParty ? `<div class="banner banner-info"><strong>No ${partyLabel(kind).toLowerCase()}s yet.</strong><span>Add one in <a href="#/customers">Customers</a> (choose type “${partyLabel(kind)}”).</span></div>` : ''}
    <div class="grid-2 grid-form">
      <section class="card"><h2>New entry</h2><div id="form-host">${entryFormHTML(kind, { date: state.date, shift: state.shift })}</div></section>
      <section class="card" id="side"></section>
    </div>`;

  const side = $('#side', root);
  const renderSide = () => {
    const week = weekRange(state.date, store.settings.week_start);
    const rows = store[TABLE[kind]];
    const dayRows = rows.filter((r) => r.entry_date === state.date).sort((a, b) => a.shift.localeCompare(b.shift) || (a.created_at || '').localeCompare(b.created_at || ''));
    const mat = dayMatrix(rows, store.customers, state.date, week);
    const m = sumQty(dayRows.filter((r) => r.shift === 'morning'));
    const e = sumQty(dayRows.filter((r) => r.shift === 'evening'));
    const closed = isClosed(state.date);
    let status = '';
    if (kind === 'sale') {
      const collected = sumQty(store.collections.filter((r) => r.entry_date === state.date));
      const left = collected - (m + e);
      status = `<div class="mini-status ${left < -EPS ? 'bad' : ''}">Collected ${kg(collected)} · Sold ${kg(m + e)} · <strong>Remaining ${kg(left)}</strong>${left < -EPS ? ' ⚠ sold more than collected' : ''}</div>`;
    }
    side.innerHTML = `
      <h2>${fmtDate(state.date)} ${closed ? '<span class="badge badge-warn">Week finalised</span>' : ''}</h2>
      <div class="shift-sums"><div><span>Morning</span><strong>${kg(m)}</strong></div><div><span>Evening</span><strong>${kg(e)}</strong></div><div><span>Day total</span><strong>${kg(m + e)}</strong></div></div>
      ${status}
      <h3>${partyLabel(kind)}-wise <small class="muted">week ${fmtDay(week.from)} – ${fmtDay(week.to)}</small></h3>
      ${mat.length
        ? `<div class="table-wrap"><table class="table"><thead><tr><th>${partyLabel(kind)}</th><th class="num">Morning</th><th class="num">Evening</th><th class="num">Daily</th><th class="num">Week</th></tr></thead><tbody>
          ${mat.map((r) => `<tr><td class="td-name">${esc(r.name)}</td><td class="num">${r.morning ? num(r.morning) : '·'}</td><td class="num">${r.evening ? num(r.evening) : '·'}</td><td class="num strong">${r.day ? num(r.day) : '·'}</td><td class="num">${num(r.week)}</td></tr>`).join('')}
          </tbody><tfoot><tr><td>Total</td><td class="num">${num(m)}</td><td class="num">${num(e)}</td><td class="num">${num(m + e)}</td><td class="num">${num(mat.reduce((a, r) => a + r.week, 0))}</td></tr></tfoot></table></div>`
        : emptyState('No entries this week yet')}
      <h3>Entries on ${fmtDay(state.date)}</h3>${entryTableHTML(kind, dayRows, { showDate: false })}`;
  };

  const form = mountEntryForm($('#form-host', root), kind, {
    onChange: ({ date, shift }) => {
      state.date = date || state.date;
      state.shift = shift || state.shift;
      rememberShift(state.shift);
      renderSide();
    },
    onSaved: () => {
      renderSide();
      // Jump straight to the next supplier/buyer who has no entry for this shift: fewest taps.
      const next = form.nextMissing();
      form.selectCustomer(next?.id || '');
      next ? form.focusQty() : form.focusCustomer();
    },
  });
  bindEntryActions(side, () => {
    renderSide();
    form.refresh();
  });
  renderSide();
}

// ---------------------------------------------------------------------------
// Quick Entry: enter a whole shift for every supplier/buyer on one screen.
// ---------------------------------------------------------------------------
export async function renderQuick(root, params) {
  const state = { kind: params.kind === 'sale' ? 'sale' : 'collection', date: params.date || todayISO(), shift: params.shift || lastShift() };

  const draw = async () => {
    await ensureLoaded(state.date).catch(() => {});
    const { kind } = state;
    const rows = store[TABLE[kind]];
    const list = customersFor(kind);
    const existing = (id) => rows.filter((r) => r.customer_id === id && r.entry_date === state.date && r.shift === state.shift);
    root.innerHTML = `
      <header class="page-head"><div><h1>Quick Entry</h1><p class="muted">Enter a full shift for everyone in one go. Customers who already have an entry are pre-filled.</p></div></header>
      <section class="card">
        <div class="quick-controls">
          <div class="seg" role="radiogroup">${[['collection', 'Collection'], ['sale', 'Selling']].map(([v, l]) => `<label><input type="radio" name="kind" value="${v}" ${v === kind ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
          <label class="field"><span>Date</span><input type="date" id="q-date" value="${state.date}"></label>
          <div class="seg" role="radiogroup">${[['morning', '☀ Morning'], ['evening', '🌙 Evening']].map(([v, l]) => `<label><input type="radio" name="qshift" value="${v}" ${v === state.shift ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        </div>
        ${list.length ? `
        <div class="quick-list">
          <div class="quick-head"><span>${partyLabel(kind)}</span><span>KG</span><span>Rate</span></div>
          ${list.map((c) => {
            const ex = existing(c.id)[0];
            const rate = ex ? ex.rate : defaultRate(kind, c, store.settings);
            return `<div class="quick-row" data-id="${c.id}" ${ex ? `data-ex="${ex.id}"` : ''}>
              <label for="q-${c.id}" class="quick-name">${esc(c.name)} ${ex ? '<span class="badge badge-ok">saved</span>' : ''}</label>
              <input id="q-${c.id}" class="q-qty" type="number" inputmode="decimal" step="0.01" min="0" placeholder="0" value="${ex ? ex.quantity_kg : ''}">
              <input class="q-rate" type="number" inputmode="decimal" step="0.01" min="0" placeholder="rate" value="${rate ?? ''}" aria-label="Rate for ${esc(c.name)}">
            </div>`;
          }).join('')}
        </div>
        ${kind === 'sale' ? '<label class="check"><input type="checkbox" id="q-paid"> Mark new deliveries as <b>Paid</b></label>' : ''}
        <div class="quick-foot"><div>Total: <strong id="q-total">0 KG</strong></div><button class="btn btn-primary btn-lg" id="q-save">Save all</button></div>`
          : emptyState(`No ${partyLabel(kind).toLowerCase()}s yet`, 'Add customers first.')}
      </section>`;

    updateTotal();
  };
  const updateTotal = () => {
    const t = $$('.q-qty', root).reduce((a, i) => a + (parseFloat(i.value) || 0), 0);
    const el = $('#q-total', root);
    if (el) el.textContent = kg(t);
  };
  root.addEventListener('input', (e) => e.target.classList?.contains('q-qty') && updateTotal());

  // Delegated listeners are attached once; draw() only rewrites innerHTML.
  root.addEventListener('change', (e) => {
    if (e.target.name === 'kind') { state.kind = e.target.value; draw(); }
    else if (e.target.name === 'qshift') { state.shift = e.target.value; rememberShift(state.shift); draw(); }
    else if (e.target.id === 'q-date' && e.target.value) { state.date = e.target.value; draw(); }
  });
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('#q-save');
    if (!btn) return;
    btn.disabled = true;
    try { await saveAll(); await draw(); } catch (err) { toast(errMsg(err), 'error'); } finally { btn.disabled = false; }
  });

  async function saveAll() {
    const { kind, date, shift } = state;
    const closed = isClosed(date);
    if (closed) throw new Error(`The week ${fmtDay(closed.week_start)} – ${fmtDay(closed.week_end)} is finalised. Re-open it from Reports first.`);
    const rows = store[TABLE[kind]];
    const inserts = [], updates = [];
    let sold = 0;
    for (const el of $$('.quick-row', root)) {
      const id = el.dataset.id, ex = el.dataset.ex ? rows.find((r) => r.id === el.dataset.ex) : null;
      const q = parseFloat($('.q-qty', el).value);
      const rateRaw = $('.q-rate', el).value;
      const rate = rateRaw === '' ? null : parseFloat(rateRaw);
      const raw = $('.q-qty', el).value;
      // Blank or 0 = no milk for this person: skip the row. Only negative / unreadable numbers are errors.
      if (raw !== '' && (Number.isNaN(q) || q < 0 || (rate != null && !(rate >= 0)))) throw new Error(`${customerName(id)}: quantity "${raw}" / rate "${rateRaw}" is not valid. Use plain numbers like 2 or 2.5 (no minus sign).`);
      if (!(q > 0)) { sold += ex ? qty(ex) : 0; continue; }
      sold += q;
      if (ex) { if (qty(ex) !== q || (ex.rate ?? null) !== rate) updates.push([ex.id, { quantity_kg: q, rate }]); }
      else inserts.push({ customer_id: id, entry_date: date, shift, quantity_kg: q, rate, ...(kind === 'sale' ? { paid: $('#q-paid', root).checked } : {}) });
    }
    if (!inserts.length && !updates.length) throw new Error('Nothing to save. Enter at least one quantity.');
    if (kind === 'sale') {
      const listed = new Set($$('.quick-row', root).map((r) => r.dataset.id));
      const others = sumQty(store.sales.filter((r) => r.entry_date === date && !(r.shift === shift && listed.has(r.customer_id))));
      const collected = sumQty(store.collections.filter((r) => r.entry_date === date));
      if (others + sold - collected > EPS) {
        const ok = await confirmDialog({ title: 'Selling is more than collection', message: `On <b>${fmtDate(date)}</b> collection is <b>${kg(collected)}</b> but selling would be <b>${kg(others + sold)}</b>.`, confirmText: 'Save anyway', danger: true });
        if (!ok) return;
      }
    }
    if (inserts.length) await addEntries(kind, inserts);
    for (const [id, patch] of updates) await updateEntry(kind, id, patch);
    toast(`Saved ${inserts.length + updates.length} ${kindLabel(kind).toLowerCase()} ${inserts.length + updates.length === 1 ? 'entry' : 'entries'} for ${shiftLabel(shift)}`);
  }

  await draw();
}
