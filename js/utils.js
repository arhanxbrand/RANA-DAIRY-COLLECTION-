// Small shared helpers: DOM, dates, number formatting, toast, modal dialogs.
import { CONFIG } from './config.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- dates (always plain 'YYYY-MM-DD' strings, local time) ------
const pad = (n) => String(n).padStart(2, '0');
export const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseISO = (s) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const todayISO = () => toISO(new Date());
export const addDays = (s, n) => {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
};
export const daysBetween = (from, to) => {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};
export const fmtDate = (s) =>
  parseISO(s).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
export const fmtDay = (s) => parseISO(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
export const fmtMonth = (y, m) => new Date(y, m, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
export const fmtRange = (a, b) => (a === b ? fmtDate(a) : `${fmtDay(a)} ${parseISO(a).getFullYear()} – ${fmtDay(b)} ${parseISO(b).getFullYear()}`);

/** First/last day of the week containing `dateISO`. weekStart: 0=Sun .. 6=Sat */
export const weekRange = (dateISO, weekStart = 1) => {
  const dow = parseISO(dateISO).getDay();
  const start = addDays(dateISO, -((dow - weekStart + 7) % 7));
  return { from: start, to: addDays(start, 6) };
};
export const monthRange = (y, m) => ({ from: toISO(new Date(y, m, 1)), to: toISO(new Date(y, m + 1, 0)) });

// ---------- numbers -----------------------------------------------------
export const num = (n) => String(+Number(n || 0).toFixed(2));
/**
 * Forgiving number reader for typed input.
 * Accepts 2, 2.5, "2,5", Urdu/Arabic digits (۲, ٢), spaces. Returns null when blank, NaN when not a number.
 */
export function parseNum(value) {
  let t = String(value ?? '').trim();
  if (!t) return null;
  t = t
    .replace(/[\u0660-\u0669]/g, (d) => d.charCodeAt(0) - 0x0660)
    .replace(/[\u06F0-\u06F9]/g, (d) => d.charCodeAt(0) - 0x06f0)
    .replace(/[\u066B\u066C,\u060C]/g, '.')
    .replace(/\s+/g, '');
  return /^(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN;
}
export const kg = (n) => `${num(n)} KG`;
export const money = (n) =>
  `${CONFIG.CURRENCY} ${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const signedMoney = (n) => (n < 0 ? '−' : n > 0 ? '+' : '') + money(Math.abs(n));
export const shiftLabel = (s) => (s === 'morning' ? 'Morning' : 'Evening');
export const currentShift = () => (new Date().getHours() < 14 ? 'morning' : 'evening');
export const debounce = (fn, ms = 200) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};
export const sortByName = (arr) => [...arr].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

// ---------- toast ---------------------------------------------------------
export function toast(message, type = 'ok', ms = 3200) {
  let root = $('#toasts');
  if (!root) {
    root = document.createElement('div');
    root.id = 'toasts';
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    document.body.appendChild(root);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  root.appendChild(el);
  while (root.children.length > 3) root.firstChild.remove();
  setTimeout(() => el.remove(), type === 'error' ? Math.max(ms, 5000) : ms);
}

// ---------- modal ---------------------------------------------------------
/** Opens a modal. Returns { el, close }. `body` is an HTML string. */
export function openModal({ title, body, wide = false, onClose } = {}) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  overlay.innerHTML = `
    <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">✕</button></div>
      <div class="modal-body">${body}</div>
    </div>`;
  const previouslyFocused = document.activeElement;
  document.body.appendChild(overlay);
  document.body.classList.add('modal-open');
  const close = (result) => {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    if (!$('.overlay')) document.body.classList.remove('modal-open');
    previouslyFocused?.focus?.();
    onClose?.(result);
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && overlay === [...$$('.overlay')].pop()) close();
  };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (e) => {
    if (e.target === overlay) close();
  });
  overlay.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) close();
  });
  const first = $('input:not([type=hidden]), select, textarea, button.btn', overlay);
  first?.focus();
  return { el: overlay.firstElementChild, overlay, close };
}

/** Promise-based button chooser. buttons: [{label, value, cls}] */
export function choose({ title, message, buttons }) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (!settled) {
        settled = true;
        resolve(v);
      }
    };
    const m = openModal({
      title,
      body: `<p class="modal-msg">${message}</p>
             <div class="btn-row btn-row-stack">${buttons
               .map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`)
               .join('')}</div>`,
      onClose: () => done(null),
    });
    m.el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (b) {
        done(buttons[+b.dataset.i].value);
        m.close();
      }
    });
  });
}

export const confirmDialog = ({ title = 'Are you sure?', message, confirmText = 'Confirm', danger = false }) =>
  choose({
    title,
    message,
    buttons: [
      { label: confirmText, value: true, cls: danger ? 'btn-danger' : 'btn-primary' },
      { label: 'Cancel', value: false, cls: 'btn-ghost' },
    ],
  }).then((v) => v === true);

// ---------- files / scripts -----------------------------------------------
export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const scriptCache = {};
export function loadScript(url) {
  if (!scriptCache[url]) {
    scriptCache[url] = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = resolve;
      s.onerror = () => {
        delete scriptCache[url];
        reject(new Error('Could not load a required library. Check your internet connection.'));
      };
      document.head.appendChild(s);
    });
  }
  return scriptCache[url];
}

export const csvEscape = (v) => {
  const s = String(v ?? '');
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCSV = (rows) => '﻿' + rows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
