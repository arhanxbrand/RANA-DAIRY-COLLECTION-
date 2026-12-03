// Reports: daily / weekly / monthly, customer-wise or date-wise, with sharing,
// downloads and week closing (finalise) / re-opening.
import { store, ensureLoaded, isClosed, closeWeek, reopenWeek, verifyPassword } from '../api.js';
import { buildReport } from '../calc.js';
import { exportExcel, exportPDF, exportReportCSV, reportText, shareWhatsApp } from '../export.js';
import { $, addDays, confirmDialog, esc, fmtDate, fmtMonth, fmtRange, monthRange, openModal, parseISO, todayISO, toast, weekRange } from '../utils.js';
import { badge, bindEntryActions, errMsg, reportHTML } from '../ui.js';

const state = { period: 'week', anchor: todayISO(), view: 'customer' };
const TITLE = { day: 'Daily Milk Report', week: 'Weekly Milk Report', month: 'Monthly Milk Report' };

const rangeOf = () => {
  if (state.period === 'day') return { from: state.anchor, to: state.anchor };
  if (state.period === 'week') return weekRange(state.anchor, store.settings.week_start);
  const d = parseISO(state.anchor);
  return monthRange(d.getFullYear(), d.getMonth());
};

export async function renderReports(root, params) {
  if (['day', 'week', 'month'].includes(params.period)) state.period = params.period;
  if (params.date) state.anchor = params.date;

  root.innerHTML = `
    <header class="page-head"><div><h1>Reports</h1><p class="muted">Open any past day, week or month.</p></div></header>
    <section class="card">
      <div class="toolbar">
        <div class="seg" role="radiogroup">${[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(([v, l]) => `<label><input type="radio" name="period" value="${v}"><span>${l}</span></label>`).join('')}</div>
        <div class="period-nav">
          <button class="btn" data-nav="-1" aria-label="Previous">‹</button>
          <div class="period-label" id="period-label"></div>
          <button class="btn" data-nav="1" aria-label="Next">›</button>
        </div>
        <label class="field field-inline"><span>Jump to date</span><input type="date" id="r-date"></label>
      </div>
      <div class="toolbar">
        <div class="seg seg-sm" role="radiogroup">${[['customer', 'Customer-wise'], ['date', 'Date-wise']].map(([v, l]) => `<label><input type="radio" name="view" value="${v}"><span>${l}</span></label>`).join('')}</div>
        <div class="btn-row">
          <button class="btn btn-wa" data-do="wa">WhatsApp</button>
          <button class="btn" data-do="pdf">PDF</button>
          <button class="btn" data-do="xlsx">Excel</button>
          <button class="btn" data-do="csv">CSV</button>
        </div>
      </div>
      <div id="closing"></div>
    </section>
    <div id="report-body" class="mt"></div>`;

  const body = $('#report-body', root);
  let report;

  const draw = async () => {
    const { from, to } = rangeOf();
    root.querySelector(`[name=period][value=${state.period}]`).checked = true;
    root.querySelector(`[name=view][value=${state.view}]`).checked = true;
    $('#r-date', root).value = state.anchor;
    $('#period-label', root).textContent = state.period === 'month' ? fmtMonth(parseISO(from).getFullYear(), parseISO(from).getMonth()) : fmtRange(from, to);
    try {
      await ensureLoaded(from);
    } catch (err) {
      body.innerHTML = `<div class="banner banner-warn">${esc(errMsg(err))}</div>`;
      return;
    }
    report = buildReport(store, from, to);
    body.innerHTML = reportHTML(report, state.view);
    drawClosing(from, to);
  };

  const drawClosing = (from, to) => {
    const box = $('#closing', root);
    if (state.period !== 'week') {
      box.innerHTML = '';
      return;
    }
    const closing = store.closings.find((c) => c.week_start === from);
    const pastWeeks = store.closings;
    box.innerHTML = `<div class="closing ${closing ? 'closing-on' : ''}">
      <div>${closing ? `${badge('Finalised', 'ok')} <span class="muted">closed on ${new Date(closing.closed_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} — editing is locked</span>` : `${badge('Open', 'warn')} <span class="muted">Finalise this week when it is complete to lock the records.</span>`}</div>
      <div class="btn-row">
        ${closing ? '<button class="btn btn-sm" data-do="reopen">Re-open for editing</button>' : '<button class="btn btn-sm btn-primary" data-do="close">Finalise week</button>'}
        ${pastWeeks.length ? `<select id="closed-weeks" aria-label="Open a finalised week"><option value="">Finalised weeks…</option>${pastWeeks.map((c) => `<option value="${c.week_start}">${fmtRange(c.week_start, c.week_end)}</option>`).join('')}</select>` : ''}
      </div></div>`;
    $('#closed-weeks', box)?.addEventListener('change', (e) => {
      if (e.target.value) { state.anchor = e.target.value; draw(); }
    });
  };

  root.addEventListener('change', (e) => {
    if (e.target.name === 'period') { state.period = e.target.value; draw(); }
    else if (e.target.name === 'view') { state.view = e.target.value; draw(); }
    else if (e.target.id === 'r-date' && e.target.value) { state.anchor = e.target.value; draw(); }
  });

  root.addEventListener('click', async (e) => {
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      const { from, to } = rangeOf();
      state.anchor = +nav.dataset.nav < 0 ? addDays(from, -1) : addDays(to, 1);
      return draw();
    }
    const act = e.target.closest('[data-do]')?.dataset.do;
    if (!act || !report) return;
    const title = TITLE[state.period];
    const btn = e.target.closest('button');
    try {
      if (act === 'wa') shareWhatsApp(reportText(report, title));
      else if (act === 'csv') exportReportCSV(report, title);
      else if (act === 'pdf' || act === 'xlsx') {
        btn.disabled = true;
        toast('Preparing file…');
        await (act === 'pdf' ? exportPDF(report, title) : exportExcel(report, title));
        btn.disabled = false;
      } else if (act === 'close') await finalise(report);
      else if (act === 'reopen') await unlock(report.from);
      if (act === 'close' || act === 'reopen') draw();
    } catch (err) {
      if (btn) btn.disabled = false;
      toast(errMsg(err), 'error');
    }
  });
  bindEntryActions(body, draw);
  await draw();
}

async function finalise(report) {
  const future = report.to > todayISO();
  const ok = await confirmDialog({
    title: 'Finalise this week?',
    message: `${fmtRange(report.from, report.to)}<br>Collected <b>${report.totals.collected} KG</b>, sold <b>${report.totals.sold} KG</b>.<br><br>Entries in this week will be <b>locked</b>. You can re-open it later with your password.${future ? '<br><br><b>Note:</b> this week has not ended yet.' : ''}`,
    confirmText: 'Finalise week',
  });
  if (!ok) return;
  const snapshot = { totals: report.totals, suppliers: report.suppliers, buyers: report.buyers, closed_for: store.settings.business_name };
  await closeWeek(report.from, report.to, snapshot);
  toast('Week finalised and locked');
}

function unlock(weekStart) {
  return new Promise((resolve) => {
    const closing = store.closings.find((c) => c.week_start === weekStart);
    if (!closing) return resolve();
    const m = openModal({
      title: 'Re-open finalised week',
      body: `<form class="stack" id="unlock-form"><p>Enter your password to allow editing of <b>${fmtRange(closing.week_start, closing.week_end)}</b>.</p>
        <label class="field"><span>Password</span><input type="password" name="pw" autocomplete="current-password" required></label>
        <div class="btn-row"><button class="btn btn-primary" type="submit">Re-open week</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div></form>`,
      onClose: () => resolve(),
    });
    $('#unlock-form', m.el).addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', m.el);
      btn.disabled = true;
      try {
        await verifyPassword(e.target.pw.value);
        await reopenWeek(closing.id);
        toast('Week re-opened. You can edit it now.');
        m.close();
      } catch (err) {
        toast(err.code === 'auth' ? 'Wrong password.' : errMsg(err), 'error');
        btn.disabled = false;
      }
    });
  });
}
