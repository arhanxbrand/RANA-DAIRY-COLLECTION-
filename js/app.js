// App entry: boot, login screens, app shell and hash router.
import { CONFIG } from './config.js';
import { store, isConfigured, initClient, getSession, onAuthChange, signIn, signUp, resetPassword, updatePassword, loadAll, refresh, signOut } from './api.js';
import { $, $$, esc, openModal, toast } from './utils.js';
import { errMsg } from './ui.js';
import { applyTheme, getTheme, setTheme } from './pages/settings.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderCollection, renderSales } from './pages/entries.js';
import { renderQuick } from './quick.js';
import { renderCustomers } from './pages/customers.js';
import { renderRecords, renderCalendar } from './pages/records.js';
import { renderReports } from './pages/reports.js';
import { renderPayments } from './pages/payments.js';
import { renderSettings, renderMore } from './pages/settings.js';

const app = $('#app');
applyTheme();

const ICONS = {
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  collect: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  sell: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  quick: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  list: '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="3.5" cy="6" r=".5"/><circle cx="3.5" cy="12" r=".5"/><circle cx="3.5" cy="18" r=".5"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  report: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  pay: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  more: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  sync: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
  theme: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
};
const icon = (n) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const LOGO = `<svg viewBox="0 0 32 32" class="logo" aria-hidden="true"><rect width="32" height="32" rx="9" fill="currentColor"/><path d="M16 6c4 5.2 7 8.6 7 12.2A7 7 0 0 1 9 18.2C9 14.600 12 11.200 16 6z" fill="#fff"/></svg>`;

const ROUTES = {
  dashboard: { label: 'Dashboard', icon: 'home', render: renderDashboard },
  collection: { label: 'Collection', icon: 'collect', render: renderCollection },
  sales: { label: 'Selling', icon: 'sell', render: renderSales },
  quick: { label: 'Quick Entry', icon: 'quick', render: renderQuick },
  customers: { label: 'Customers', icon: 'users', render: renderCustomers },
  records: { label: 'Records', icon: 'list', render: renderRecords },
  calendar: { label: 'Calendar', icon: 'calendar', render: renderCalendar },
  reports: { label: 'Reports', icon: 'report', render: renderReports },
  payments: { label: 'Payments', icon: 'pay', render: renderPayments },
  settings: { label: 'Settings & Backup', icon: 'settings', render: renderSettings },
  more: { label: 'More', icon: 'more', render: renderMore },
};
const SIDEBAR = ['dashboard', 'collection', 'sales', 'quick', 'customers', 'records', 'calendar', 'reports', 'payments', 'settings'];
const BOTTOM = ['dashboard', 'collection', 'sales', 'reports', 'more'];

// ---------------------------------------------------------------------------
// Pre-login screens
// ---------------------------------------------------------------------------
function authShell(inner) {
  app.innerHTML = `<main class="auth"><div class="auth-card">
    <div class="auth-brand">${LOGO}<div><h1>Rana Dairy Collection</h1><p>Milk collection, selling &amp; accounts</p></div></div>${inner}</div></main>`;
}

function showSetup() {
  authShell(`<div class="banner banner-warn"><strong>Supabase is not connected yet.</strong>
    <span>Open <code>js/config.js</code> and paste your <b>Project URL</b> and <b>anon public key</b>, then reload. Full steps are in <b>README.md</b>.</span></div>`);
}

function showFatal(err) {
  authShell(`<div class="banner banner-warn" role="alert"><strong>Could not start</strong><span>${esc(errMsg(err))}</span></div>
    <button class="btn btn-primary btn-block" onclick="location.reload()">Try again</button>`);
}

function showLogin(mode = 'login') {
  const signup = mode === 'signup';
  authShell(`
    <form id="auth-form" class="stack" novalidate>
      <h2>${signup ? 'Create your account' : 'Log in'}</h2>
      <label class="field"><span>Email</span><input type="email" name="email" autocomplete="email" required autofocus></label>
      <label class="field"><span>Password</span><input type="password" name="password" autocomplete="${signup ? 'new-password' : 'current-password'}" minlength="6" required></label>
      <button class="btn btn-primary btn-lg btn-block" type="submit">${signup ? 'Create account' : 'Log in'}</button>
      <div class="auth-links">
        ${signup ? '<a href="#" data-mode="login">I already have an account</a>' : `<a href="#" data-mode="forgot">Forgot password?</a>${CONFIG.ALLOW_SIGNUP ? '<a href="#" data-mode="signup">Create account</a>' : ''}`}
      </div>
      <p id="offline-note" class="muted" ${navigator.onLine ? 'hidden' : ''}>You are offline. Connect to the internet to log in.</p>
    </form>`);
  $$('[data-mode]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); a.dataset.mode === 'forgot' ? showForgot() : showLogin(a.dataset.mode); }));
  $('#auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { email, password } = e.target.elements;
    if (!email.value.trim() || !password.value) return toast('Enter your email and password.', 'error');
    if (signup && password.value.length < 6) return toast('Password must be at least 6 characters.', 'error');
    const btn = $('button[type=submit]', e.target);
    btn.disabled = true;
    try {
      if (signup) {
        const loggedIn = await signUp(email.value.trim(), password.value);
        if (!loggedIn) {
          toast('Account created. Check your email to confirm, then log in.', 'ok', 8000);
          return showLogin();
        }
      } else await signIn(email.value.trim(), password.value);
      const s = await getSession();
      await enter(s.user);
    } catch (err) {
      toast(errMsg(err), 'error');
      btn.disabled = false;
    }
  });
}

function showForgot() {
  authShell(`<form id="forgot-form" class="stack"><h2>Reset password</h2>
    <p class="muted">We will email you a link to choose a new password.</p>
    <label class="field"><span>Email</span><input type="email" name="email" required autofocus></label>
    <button class="btn btn-primary btn-lg btn-block" type="submit">Send reset link</button>
    <div class="auth-links"><a href="#" id="back">Back to log in</a></div></form>`);
  $('#back').addEventListener('click', (e) => { e.preventDefault(); showLogin(); });
  $('#forgot-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await resetPassword(e.target.email.value.trim());
      toast('If this email is registered, a reset link has been sent.', 'ok', 7000);
      showLogin();
    } catch (err) { toast(errMsg(err), 'error'); }
  });
}

function showRecovery() {
  const m = openModal({
    title: 'Choose a new password',
    body: `<form class="stack" id="rec-form"><label class="field"><span>New password (min 6 characters)</span><input type="password" name="p" minlength="6" autocomplete="new-password" required></label>
      <button class="btn btn-primary btn-lg" type="submit">Save password</button></form>`,
  });
  m.overlay.dataset.keep = '1';
  $('#rec-form', m.el).addEventListener('submit', async (e) => {
    e.preventDefault();
    if (e.target.p.value.length < 6) return toast('Password must be at least 6 characters.', 'error');
    try { await updatePassword(e.target.p.value); toast('Password updated'); m.close(); history.replaceState(null, '', location.pathname); } catch (err) { toast(errMsg(err), 'error'); }
  });
}

// ---------------------------------------------------------------------------
// App shell + router
// ---------------------------------------------------------------------------
async function enter(user) {
  app.innerHTML = '<div class="splash"><div class="spinner"></div><p>Loading your data…</p></div>';
  try {
    await loadAll(user);
  } catch (err) {
    app.innerHTML = `<main class="auth"><div class="auth-card"><div class="banner banner-warn" role="alert"><strong>Could not load your data</strong><span>${esc(errMsg(err))}</span></div>
      <div class="btn-row"><button class="btn btn-primary" id="retry">Retry</button><button class="btn" id="out">Log out</button></div></div></main>`;
    $('#retry').onclick = () => enter(user);
    $('#out').onclick = () => signOut().then(() => location.reload());
    return;
  }
  buildShell();
  window.removeEventListener('hashchange', route);
  window.addEventListener('hashchange', route);
  if (!location.hash || location.hash === '#') location.hash = '#/dashboard';
  route();
}

function buildShell() {
  const nav = (ids, cls) => ids.map((id) => `<a class="${cls}" href="#/${id}" data-route="${id}">${icon(ROUTES[id].icon)}<span>${ROUTES[id].label}</span></a>`).join('');
  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="side-brand">${LOGO}<strong id="biz-name">${esc(store.settings.business_name)}</strong></div>
        <nav class="side-nav" aria-label="Main">${nav(SIDEBAR, 'side-link')}</nav>
        <div class="side-foot"><small>${esc(store.user?.email || '')}</small></div>
      </aside>
      <div class="main">
        <header class="topbar">
          <div class="top-brand">${LOGO}<strong>${esc(store.settings.business_name)}</strong></div>
          <div class="top-actions">
            <span class="pill" id="net-pill" hidden>Offline</span>
            <button class="icon-btn" id="sync" aria-label="Refresh data from server" title="Refresh data">${icon('sync')}</button>
            <button class="icon-btn" id="theme" aria-label="Toggle light / dark mode" title="Light / dark">${icon('theme')}</button>
          </div>
        </header>
        <div class="offline-bar" id="offline-bar" role="alert" hidden>No internet connection. You can look at loaded data, but saving needs internet.</div>
        <main id="view" tabindex="-1"></main>
      </div>
      <nav class="bottom-nav" aria-label="Main">${nav(BOTTOM, 'bottom-link')}</nav>
    </div>`;

  const net = () => {
    $('#offline-bar').hidden = navigator.onLine;
    $('#net-pill').hidden = navigator.onLine;
  };
  window.addEventListener('online', () => { net(); toast('Back online'); });
  window.addEventListener('offline', net);
  net();

  $('#theme').addEventListener('click', () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
    setTheme(dark ? 'light' : 'dark');
  });
  $('#sync').addEventListener('click', async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.classList.add('spin');
    try { await refresh(); toast('Data refreshed'); route(); } catch (err) { toast(errMsg(err), 'error'); }
    b.disabled = false;
    b.classList.remove('spin');
  });

  // Re-sync when the tab comes back after a while (data may have changed on another device).
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > 3 * 60 * 1000 && navigator.onLine && !$('.overlay')) {
      try { await refresh(); route(); } catch { /* stay with current data */ }
    }
  });
}

function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  return { path: path || 'dashboard', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

async function route() {
  const { path, params } = parseHash();
  const def = ROUTES[path] || ROUTES.dashboard;
  const id = ROUTES[path] ? path : 'dashboard';
  $$('.overlay:not([data-keep])').forEach((o) => o.remove());
  document.body.classList.remove('modal-open');
  $$('[data-route]').forEach((a) => {
    const active = a.dataset.route === id || (a.dataset.route === 'more' && !BOTTOM.includes(id));
    a.classList.toggle('active', active);
    active ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  const biz = $('#biz-name');
  if (biz) biz.textContent = store.settings.business_name;
  document.title = `${def.label} · ${store.settings.business_name}`;
  const el = document.createElement('div');
  el.className = 'page';
  const view = $('#view');
  view.replaceChildren(el);
  el.innerHTML = '<div class="loading"><div class="spinner"></div></div>';
  try {
    await def.render(el, params);
  } catch (err) {
    el.innerHTML = `<div class="banner banner-warn" role="alert"><strong>Something went wrong</strong><span>${esc(errMsg(err))}</span></div><button class="btn" id="reload-page">Try again</button>`;
    $('#reload-page', el).onclick = route;
    console.error(err);
  }
  window.scrollTo(0, 0);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  if (!isConfigured()) return showSetup();
  try {
    await initClient();
    onAuthChange((event) => {
      if (event === 'PASSWORD_RECOVERY') showRecovery();
      if (event === 'SIGNED_OUT' && store.user) location.reload();
    });
    const session = await getSession();
    if (session) await enter(session.user);
    else showLogin();
  } catch (err) {
    showFatal(err);
  }
}

window.addEventListener('unhandledrejection', (e) => {
  console.error(e.reason);
  toast(errMsg(e.reason), 'error');
});
boot();
