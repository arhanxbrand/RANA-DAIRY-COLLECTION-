// Settings: business info, rates, theme, backup/export, account. Plus the mobile "More" menu.
import { store, saveSettings, updateCustomer, loadEverything, signOut, updatePassword } from '../api.js';
import { backupCSV, backupExcel, backupJSON } from '../export.js';
import { $, $$, parseNum, esc, openModal, sortByName, toast } from '../utils.js';
import { badge, errMsg } from '../ui.js';

// ---------- theme ---------------------------------------------------------------
export const getTheme = () => {
  try { return localStorage.getItem('theme') || 'auto'; } catch { return 'auto'; }
};
export function applyTheme(mode = getTheme()) {
  const root = document.documentElement;
  if (mode === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
  const dark = mode === 'dark' || (mode === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0e1614' : '#1c6b58');
}
export function setTheme(mode) {
  try { localStorage.setItem('theme', mode); } catch { /* storage unavailable */ }
  applyTheme(mode);
}

// ---------- More menu (mobile) ----------------------------------------------------
export function renderMore(root) {
  const items = [
    ['#/quick', '⚡', 'Quick Entry', 'Enter a whole shift at once'],
    ['#/customers', '👥', 'Customers', 'Suppliers & buyers'],
    ['#/records', '📋', 'Records', 'Search, edit, delete'],
    ['#/calendar', '📅', 'Calendar', 'Any day’s account'],
    ['#/payments', '💰', 'Payments', 'To receive / to pay'],
    ['#/settings', '⚙️', 'Settings & Backup', 'Rates, export, account'],
  ];
  root.innerHTML = `<header class="page-head"><h1>More</h1></header>
    <div class="more-grid">${items.map(([h, i, t, s]) => `<a class="more-item" href="${h}"><span class="more-ico">${i}</span><strong>${t}</strong><small>${s}</small></a>`).join('')}</div>`;
}

// ---------- Settings page ------------------------------------------------------------
export function renderSettings(root) {
  const s = store.settings;
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const theme = getTheme();
  root.innerHTML = `
    <header class="page-head"><div><h1>Settings & Backup</h1></div></header>
    <div class="grid-2">
      <section class="card"><h2>Business & default rates</h2>
        <form class="stack" id="biz-form" novalidate>
          <label class="field"><span>Business name</span><input name="name" value="${esc(s.business_name)}" maxlength="80" required></label>
          <label class="field"><span>Week starts on</span><select name="ws">${days.map((d, i) => `<option value="${i}" ${i === s.week_start ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
          <div class="row-2">
            <label class="field"><span>Default purchase rate / KG</span><input name="pr" type="text" inputmode="decimal" value="${s.default_purchase_rate ?? ''}"></label>
            <label class="field"><span>Default selling rate / KG</span><input name="sr" type="text" inputmode="decimal" value="${s.default_sale_rate ?? ''}"></label>
          </div>
          <p class="muted">Default rates pre-fill entry forms. A customer’s own rate (below) overrides the default.</p>
          <button class="btn btn-primary" type="submit">Save settings</button>
        </form>
      </section>

      <section class="card"><h2>Appearance</h2>
        <div class="seg" role="radiogroup">${[['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<label><input type="radio" name="theme" value="${v}" ${theme === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <h2 class="mt">Account</h2>
        <p class="muted">Signed in as <b>${esc(store.user?.email || '')}</b></p>
        <div class="btn-row"><button class="btn" id="chg-pw">Change password</button><button class="btn btn-danger-ghost" id="logout">Log out</button></div>
      </section>
    </div>

    <section class="card"><h2>Rate management <small class="muted">per customer</small></h2>
      <p class="muted">Leave blank to use the default rate above.</p>
      <div id="rates"></div>
    </section>

    <section class="card"><h2>Backup & export</h2>
      <p class="muted">Your data lives permanently in your Supabase database. Download a copy any time. History is never deleted automatically.</p>
      <div class="btn-row">
        <button class="btn btn-primary" data-bk="json">Full backup (JSON)</button>
        <button class="btn" data-bk="xlsx">Everything to Excel</button>
        <button class="btn" data-bk="collections">Collections CSV</button>
        <button class="btn" data-bk="sales">Sales CSV</button>
        <button class="btn" data-bk="customers">Customers CSV</button>
        <button class="btn" data-bk="payments">Payments CSV</button>
      </div>
    </section>`;

  // business + default rates
  $('#biz-form', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const n = (el) => parseNum(el.value);
    if (!f.name.value.trim()) return toast('Business name cannot be empty.', 'error');
    if (Number.isNaN(n(f.pr)) || Number.isNaN(n(f.sr))) return toast('Rates must be numbers like 135 or 120.5.', 'error');
    try {
      await saveSettings({ business_name: f.name.value.trim(), week_start: +f.ws.value, default_purchase_rate: n(f.pr), default_sale_rate: n(f.sr) });
      toast('Settings saved');
    } catch (err) { toast(errMsg(err), 'error'); }
  });

  root.addEventListener('change', (e) => {
    if (e.target.name === 'theme') setTheme(e.target.value);
  });
  $('#logout', root).addEventListener('click', () => signOut().then(() => location.reload()));
  $('#chg-pw', root).addEventListener('click', changePassword);

  // per-customer rates
  const ratesBox = $('#rates', root);
  const list = sortByName(store.customers.filter((c) => c.active));
  ratesBox.innerHTML = list.length
    ? `<div class="table-wrap"><table class="table"><thead><tr><th>Customer</th><th>Purchase rate</th><th>Selling rate</th></tr></thead><tbody>
      ${list.map((c) => `<tr data-id="${c.id}"><td class="td-name">${esc(c.name)} ${c.is_supplier ? badge('S', 'ok') : ''}${c.is_buyer ? badge('B', 'info') : ''}</td>
        <td>${c.is_supplier ? `<input class="rate-in" data-f="purchase_rate" type="text" inputmode="decimal" value="${c.purchase_rate ?? ''}" placeholder="${s.default_purchase_rate ?? '—'}" aria-label="Purchase rate for ${esc(c.name)}">` : '—'}</td>
        <td>${c.is_buyer ? `<input class="rate-in" data-f="sale_rate" type="text" inputmode="decimal" value="${c.sale_rate ?? ''}" placeholder="${s.default_sale_rate ?? '—'}" aria-label="Selling rate for ${esc(c.name)}">` : '—'}</td></tr>`).join('')}
      </tbody></table></div><div class="btn-row mt"><button class="btn btn-primary" id="save-rates">Save rates</button></div>`
    : '<p class="muted">Add customers first.</p>';
  $('#save-rates', root)?.addEventListener('click', async (e) => {
    e.target.disabled = true;
    let changed = 0;
    try {
      for (const tr of $$('tr[data-id]', ratesBox)) {
        const c = store.customers.find((x) => x.id === tr.dataset.id);
        const patch = {};
        for (const inp of $$('.rate-in', tr)) {
          const v = parseNum(inp.value);
          if (Number.isNaN(v)) throw new Error('Rates must be numbers like 135 or 120.5.');
          if ((c[inp.dataset.f] ?? null) !== v) patch[inp.dataset.f] = v;
        }
        if (Object.keys(patch).length) { await updateCustomer(c.id, patch); changed++; }
      }
      toast(changed ? `Rates updated for ${changed} customer${changed > 1 ? 's' : ''}` : 'No rate changes');
    } catch (err) { toast(errMsg(err), 'error'); }
    e.target.disabled = false;
  });

  // backup
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-bk]');
    if (!b) return;
    b.disabled = true;
    const label = b.textContent;
    b.textContent = 'Preparing…';
    try {
      await loadEverything(); // make sure old history is included
      const k = b.dataset.bk;
      if (k === 'json') backupJSON();
      else if (k === 'xlsx') await backupExcel();
      else backupCSV(k);
    } catch (err) { toast(errMsg(err), 'error'); }
    b.disabled = false;
    b.textContent = label;
  });
}

function changePassword() {
  const m = openModal({
    title: 'Change password',
    body: `<form class="stack" id="pw-form"><label class="field"><span>New password (min 6 characters)</span><input type="password" name="p1" autocomplete="new-password" minlength="6" required></label>
      <label class="field"><span>Repeat new password</span><input type="password" name="p2" autocomplete="new-password" required></label>
      <div class="btn-row"><button class="btn btn-primary" type="submit">Update password</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div></form>`,
  });
  $('#pw-form', m.el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const { p1, p2 } = e.target.elements;
    if (p1.value.length < 6) return toast('Password must be at least 6 characters.', 'error');
    if (p1.value !== p2.value) return toast('Passwords do not match.', 'error');
    try { await updatePassword(p1.value); toast('Password updated'); m.close(); } catch (err) { toast(errMsg(err), 'error'); }
  });
}
