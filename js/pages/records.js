// Records (filter / edit / delete any entry) and the Calendar with per-day accounts.
import { store, ensureLoaded } from '../api.js';
import { buildReport, sumQty } from '../calc.js';
import { exportPDF, reportText, shareWhatsApp } from '../export.js';
import { $, addDays, esc, fmtDate, fmtMonth, kg, monthRange, num, openModal, parseISO, sortByName, todayISO, toast, weekRange } from '../utils.js';
import { bindEntryActions, emptyState, entryTableHTML, errMsg, reportHTML } from '../ui.js';

const PAGE = 200;
const recFilter = { kind: 'all', customer: '', shift: '', ...monthRange(new Date().getFullYear(), new Date().getMonth()), limit: PAGE };

export async function renderRecords(root) {
  root.innerHTML = `
    <header class="page-head"><div><h1>Records</h1><p class="muted">Search, edit or delete any past entry.</p></div></header>
    <section class="card">
      <div class="filters">
        <label class="field"><span>Type</span><select id="f-kind">${[['all', 'Collection + Selling'], ['collection', 'Collection only'], ['sale', 'Selling only']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
        <label class="field"><span>Customer</span><select id="f-customer"><option value="">All customers</option>${sortByName(store.customers).map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></label>
        <label class="field"><span>Shift</span><select id="f-shift"><option value="">Morning + Evening</option><option value="morning">Morning</option><option value="evening">Evening</option></select></label>
        <label class="field"><span>From</span><input type="date" id="f-from"></label>
        <label class="field"><span>To</span><input type="date" id="f-to"></label>
      </div>
      <div class="btn-row">
        <button class="btn btn-sm btn-ghost" data-range="month">This month</button>
        <button class="btn btn-sm btn-ghost" data-range="week">This week</button>
        <button class="btn btn-sm btn-ghost" data-range="today">Today</button>
        <button class="btn btn-sm btn-ghost" data-range="all">All time</button>
      </div>
      <div id="rec-out" class="mt"></div>
    </section>`;

  const set = (id, v) => { $(id, root).value = v; };
  set('#f-kind', recFilter.kind); set('#f-customer', recFilter.customer); set('#f-shift', recFilter.shift); set('#f-from', recFilter.from); set('#f-to', recFilter.to);
  const out = $('#rec-out', root);

  const draw = async () => {
    try {
      if (recFilter.from) await ensureLoaded(recFilter.from);
      else await ensureLoaded('0001-01-01');
    } catch (err) {
      out.innerHTML = `<div class="banner banner-warn">${esc(errMsg(err))}</div>`;
      return;
    }
    const f = recFilter;
    const ok = (r) => (!f.customer || r.customer_id === f.customer) && (!f.shift || r.shift === f.shift) && (!f.from || r.entry_date >= f.from) && (!f.to || r.entry_date <= f.to);
    const rows = [
      ...(f.kind !== 'sale' ? store.collections.filter(ok).map((r) => ({ ...r, kind: 'collection' })) : []),
      ...(f.kind !== 'collection' ? store.sales.filter(ok).map((r) => ({ ...r, kind: 'sale' })) : []),
    ].sort((a, b) => b.entry_date.localeCompare(a.entry_date) || a.shift.localeCompare(b.shift));
    const shown = rows.slice(0, f.limit);
    const inKg = sumQty(rows.filter((r) => r.kind === 'collection'));
    const outKg = sumQty(rows.filter((r) => r.kind === 'sale'));
    out.innerHTML = rows.length
      ? `<p class="muted">${rows.length} entries · collected <b>${kg(inKg)}</b> · sold <b>${kg(outKg)}</b></p>${entryTableHTML('mixed', shown)}
         ${rows.length > shown.length ? `<div class="btn-row center"><button class="btn" id="more">Show more (${rows.length - shown.length} left)</button></div>` : ''}`
      : emptyState('No records match these filters');
    $('#more', out)?.addEventListener('click', () => { recFilter.limit += PAGE; draw(); });
  };

  root.addEventListener('change', (e) => {
    const map = { 'f-kind': 'kind', 'f-customer': 'customer', 'f-shift': 'shift', 'f-from': 'from', 'f-to': 'to' };
    if (map[e.target.id]) { recFilter[map[e.target.id]] = e.target.value; recFilter.limit = PAGE; draw(); }
  });
  root.addEventListener('click', (e) => {
    const r = e.target.closest('[data-range]')?.dataset.range;
    if (!r) return;
    const today = todayISO(), d = parseISO(today);
    const range = r === 'today' ? { from: today, to: today } : r === 'week' ? weekRange(today, store.settings.week_start) : r === 'month' ? monthRange(d.getFullYear(), d.getMonth()) : { from: '', to: '' };
    Object.assign(recFilter, range, { limit: PAGE });
    set('#f-from', recFilter.from); set('#f-to', recFilter.to);
    draw();
  });
  bindEntryActions(out, draw);
  await draw();
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------
const cal = { y: new Date().getFullYear(), m: new Date().getMonth() };

export async function renderCalendar(root) {
  const draw = async () => {
    const { from, to } = monthRange(cal.y, cal.m);
    try { await ensureLoaded(from); } catch (err) { toast(errMsg(err), 'error'); }
    const report = buildReport(store, from, to);
    const byDate = Object.fromEntries(report.days.map((d) => [d.date, d]));
    const lead = (parseISO(from).getDay() - store.settings.week_start + 7) % 7;
    const heads = [...Array(7)].map((_, i) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][(i + store.settings.week_start) % 7]);
    const today = todayISO();
    const cells = [...Array(lead).fill('<div class="cal-cell cal-empty"></div>')];
    for (const d of report.days) {
      const has = d.collected || d.sold;
      cells.push(`<button class="cal-cell ${d.date === today ? 'cal-today' : ''} ${d.diff < -0.0001 ? 'cal-bad' : ''}" data-date="${d.date}" aria-label="${fmtDate(d.date)}">
        <span class="cal-day">${parseISO(d.date).getDate()}</span>
        ${has ? `<span class="cal-num cal-in">${num(d.collected)}</span><span class="cal-num cal-out">${num(d.sold)}</span>` : ''}</button>`);
    }
    const t = report.totals;
    root.innerHTML = `
      <header class="page-head"><div><h1>Calendar</h1><p class="muted">Tap any date to see that day’s full account.</p></div></header>
      <section class="card">
        <div class="cal-nav"><button class="btn" data-nav="-1" aria-label="Previous month">‹</button><h2>${fmtMonth(cal.y, cal.m)}</h2><button class="btn" data-nav="1" aria-label="Next month">›</button><button class="btn btn-ghost" data-nav="0">Today</button></div>
        <div class="cal-grid">${heads.map((h) => `<div class="cal-head">${h}</div>`).join('')}${cells.join('')}</div>
        <div class="legend"><span><i class="dot dot-a"></i>Collected KG</span><span><i class="dot dot-b"></i>Sold KG</span></div>
        <p class="muted">Month total: collected <b>${kg(t.collected)}</b> · sold <b>${kg(t.sold)}</b> · remaining <b>${kg(t.remaining)}</b>. <a href="#/reports?period=month&date=${from}">Open monthly report →</a></p>
      </section>`;
  };
  root.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      const n = +nav.dataset.nav;
      if (n === 0) { cal.y = new Date().getFullYear(); cal.m = new Date().getMonth(); }
      else { const d = new Date(cal.y, cal.m + n, 1); cal.y = d.getFullYear(); cal.m = d.getMonth(); }
      draw();
    }
    const day = e.target.closest('[data-date]');
    if (day) openDay(day.dataset.date);
  });
  await draw();
}

export function openDay(date) {
  const m = openModal({ title: fmtDate(date), wide: true, body: '<div id="day-body"></div>' });
  const body = $('#day-body', m.el);
  const draw = () => {
    const report = buildReport(store, date, date);
    body.innerHTML = `
      <div class="btn-row">
        <button class="btn btn-sm" data-do="wa">Share on WhatsApp</button>
        <button class="btn btn-sm" data-do="pdf">PDF</button>
        <a class="btn btn-sm" href="#/collection?date=${date}" data-close>+ Collection</a>
        <a class="btn btn-sm" href="#/sales?date=${date}" data-close>+ Sale</a>
      </div>${reportHTML(report, 'date')}`;
    body.onclick = async (e) => {
      const act = e.target.closest('[data-do]')?.dataset.do;
      if (act === 'wa') shareWhatsApp(reportText(report, 'Daily Milk Report'));
      if (act === 'pdf') { try { await exportPDF(report, 'Daily Report'); } catch (err) { toast(errMsg(err), 'error'); } }
    };
  };
  bindEntryActions(body, draw);
  draw();
}
