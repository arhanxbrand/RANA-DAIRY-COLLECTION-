// Daily Collection page and Milk Selling page (single-entry form + day/week tables).
import { store, TABLE, ensureLoaded, isClosed } from '../api.js';
import { lastShift, rememberShift } from '../quick.js';
import { dayMatrix, sumQty } from '../calc.js';
import { $, esc, fmtDate, fmtDay, kg, num, todayISO, weekRange } from '../utils.js';
import { bindEntryActions, customersFor, emptyState, entryFormHTML, entryTableHTML, mountEntryForm, partyLabel } from '../ui.js';

const EPS = 0.0001;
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
