// Dashboard: today's numbers, this week's numbers, charts and quick actions.
import { store, ensureLoaded } from '../api.js';
import { buildReport } from '../calc.js';
import { reportText, shareWhatsApp } from '../export.js';
import { $, addDays, esc, fmtDate, kg, money, num, todayISO, weekRange, parseISO } from '../utils.js';
import { mountQuickEntry } from '../quick.js';
import { emptyState, statCard, warnBanner } from '../ui.js';

const EPS = 0.0001;

function barChart(days) {
  const W = 640, H = 230, L = 38, R = 8, T = 16, B = 34;
  const max = Math.max(1, ...days.flatMap((d) => [d.collected, d.sold]));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / step) * step;
  const iw = W - L - R, ih = H - T - B, gw = iw / days.length, bw = Math.min(26, gw / 3);
  const y = (v) => T + ih - (v / top) * ih;
  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(top * f)}" y2="${y(top * f)}" class="grid"/><text x="${L - 6}" y="${y(top * f) + 4}" text-anchor="end" class="axis">${num(top * f)}</text>`)
    .join('');
  const bars = days
    .map((d, i) => {
      const cx = L + gw * i + gw / 2;
      const lab = parseISO(d.date).toLocaleDateString('en-GB', { weekday: 'short' });
      const bar = (v, dx, cls) => (v > 0 ? `<rect x="${cx + dx}" y="${y(v)}" width="${bw}" height="${T + ih - y(v)}" rx="3" class="${cls}"><title>${fmtDate(d.date)}: ${num(v)} KG</title></rect>` : '');
      return `${bar(d.collected, -bw - 1, 'bar-a')}${bar(d.sold, 1, 'bar-b')}<text x="${cx}" y="${H - 12}" text-anchor="middle" class="axis">${lab}</text>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Collected and sold milk for the last 7 days">${grid}${bars}</svg>
    <div class="legend"><span><i class="dot dot-a"></i>Collected</span><span><i class="dot dot-b"></i>Sold</span></div>`;
}

function topList(items, unit = 'KG') {
  if (!items.length) return '<p class="muted">No entries this week yet.</p>';
  const max = Math.max(...items.map((i) => i.total), 1);
  return `<ol class="toplist">${items
    .map((i) => `<li><div class="toplist-row"><span>${esc(i.name)}</span><strong>${num(i.total)} ${unit}</strong></div><div class="meter"><i style="width:${(i.total / max) * 100}%"></i></div></li>`)
    .join('')}</ol>`;
}

export async function renderDashboard(root) {
  root.innerHTML = `
    <header class="page-head">
      <div><h1>${esc(store.settings.business_name)}</h1><p class="muted">${fmtDate(todayISO())}</p></div>
      <div class="btn-row">
        <a class="btn" href="#/collection">Collection page</a>
        <a class="btn" href="#/sales">Selling page</a>
        <button class="btn" id="share-today">Share today</button>
      </div>
    </header>
    <section class="card" id="quick-card"></section>
    <div id="dash-stats"></div>`;

  const drawStats = async () => {
    const today = todayISO();
    const wk = weekRange(today, store.settings.week_start);
    await ensureLoaded(addDays(today, -6) < wk.from ? addDays(today, -6) : wk.from);
    const day = buildReport(store, today, today).totals;
    const week = buildReport(store, wk.from, wk.to);
    const w = week.totals;
    const trend = buildReport(store, addDays(today, -6), today);
    const suppliers = store.customers.filter((c) => c.is_supplier).length;
    const buyers = store.customers.filter((c) => c.is_buyer).length;
    const hasData = store.collections.length + store.sales.length > 0;

    const profit =
      w.profit == null
        ? statCard({ label: 'Weekly profit / loss', value: '—', sub: 'Set customer rates to see it' })
        : statCard({ label: w.profit >= 0 ? 'Weekly profit' : 'Weekly loss', value: money(Math.abs(w.profit)), tone: w.profit >= 0 ? 'ok' : 'bad', sub: `Selling ${money(w.saleAmt)} − Purchase ${money(w.purchaseAmt)}` });

    $('#dash-stats', root).innerHTML = `
      ${warnBanner(trend.oversoldDays)}
      ${store.customers.length ? '' : `<div class="banner banner-info"><strong>Welcome!</strong><span>Start by adding your suppliers and buyers in <a href="#/customers">Customers</a> (set each person’s rate there), then enter milk above.</span></div>`}

      <h2 class="section-title">Today</h2>
      <div class="stats">
        ${statCard({ label: 'Collected today', value: kg(day.collected), sub: `${store.collections.filter((r) => r.entry_date === today).length} entries` })}
        ${statCard({ label: 'Sold / delivered today', value: kg(day.sold), sub: `${store.sales.filter((r) => r.entry_date === today).length} deliveries` })}
        ${statCard({ label: 'Remaining milk', value: kg(day.remaining), tone: day.remaining < -EPS ? 'bad' : 'ok', sub: day.remaining < -EPS ? 'Sold more than collected!' : 'Collected − Sold' })}
        ${statCard({ label: 'Morning total', value: kg(day.collMorning), sub: `Sold in morning: ${kg(day.soldMorning)}` })}
        ${statCard({ label: 'Evening total', value: kg(day.collEvening), sub: `Sold in evening: ${kg(day.soldEvening)}` })}
      </div>

      <h2 class="section-title">This week <small class="muted">${fmtDate(wk.from)} – ${fmtDate(wk.to)}</small></h2>
      <div class="stats">
        ${statCard({ label: 'Week collection', value: kg(w.collected), sub: `Morning ${num(w.collMorning)} · Evening ${num(w.collEvening)}` })}
        ${statCard({ label: 'Week selling', value: kg(w.sold), sub: `Morning ${num(w.soldMorning)} · Evening ${num(w.soldEvening)}` })}
        ${statCard({ label: 'Week remaining', value: kg(w.remaining), tone: w.remaining < -EPS ? 'bad' : '' })}
        ${profit}
        ${statCard({ label: 'Total customers', value: String(store.customers.length), sub: `${suppliers} suppliers · ${buyers} buyers` })}
      </div>

      <div class="grid-2">
        <section class="card"><h2>Last 7 days</h2>${hasData ? barChart(trend.days) : emptyState('No data yet', 'The chart fills in as you add entries.')}</section>
        <section class="card">
          <h2>Top suppliers this week</h2>${topList([...week.suppliers].sort((a, b) => b.total - a.total).slice(0, 5))}
          <h2 class="mt">Top buyers this week</h2>${topList([...week.buyers].sort((a, b) => b.total - a.total).slice(0, 5))}
        </section>
      </div>`;
  };

  root.querySelector('#share-today').addEventListener('click', () => shareWhatsApp(reportText(buildReport(store, todayISO(), todayISO()), 'Daily Milk Report')));
  await mountQuickEntry($('#quick-card', root), { title: 'Enter milk', resetDate: true, onSaved: drawStats });
  await drawStats();
}
