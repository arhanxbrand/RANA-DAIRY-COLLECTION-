// Data layer: Supabase client, auth, in-memory store and all database calls.
// Only the public anon key is used here. Row Level Security protects the data.
import { CONFIG } from './config.js';
import { addDays, todayISO } from './utils.js';

const SUPABASE_ESM = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const INITIAL_DAYS = 120; // entries newer than this are loaded at start; older ones on demand

export const store = {
  user: null,
  settings: { business_name: 'My Dairy', default_purchase_rate: null, default_sale_rate: null, week_start: 1 },
  customers: [],
  collections: [],
  sales: [],
  payments: [],
  closings: [],
  loadedFrom: null,
};

export const TABLE = { collection: 'collections', sale: 'sales' };
export const isConfigured = () => Boolean(CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY);

let sb = null;

// ---------- errors --------------------------------------------------------
export class AppError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function friendly(err) {
  if (err instanceof AppError) return err;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return new AppError('No internet connection. Please check your network and try again.', 'offline');
  }
  const msg = err?.message || String(err);
  const code = err?.code;
  if (/WEEK_CLOSED/.test(msg)) return new AppError('This week is finalised. Re-open it from Reports to make changes.', 'closed');
  if (code === '23503') return new AppError('This customer has records, so it cannot be deleted.', 'fk');
  if (code === '42P01' || /relation .* does not exist|schema cache/i.test(msg))
    return new AppError('Database tables not found. Run supabase/schema.sql in the Supabase SQL Editor.', 'schema');
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(msg))
    return new AppError('Could not reach the server. Check your internet connection and try again.', 'network');
  if (/Invalid login credentials/i.test(msg)) return new AppError('Wrong email or password.', 'auth');
  if (/Email not confirmed/i.test(msg)) return new AppError('Please confirm your email first (check your inbox), then log in.', 'auth');
  if (/already registered/i.test(msg)) return new AppError('This email is already registered. Please log in.', 'auth');
  if (/JWT expired|not authenticated/i.test(msg)) return new AppError('Your session expired. Please log in again.', 'auth');
  return new AppError(msg, code);
}

async function q(promise) {
  try {
    const { data, error } = await promise;
    if (error) throw error;
    return data;
  } catch (e) {
    throw friendly(e);
  }
}

// ---------- client & auth -------------------------------------------------
export async function initClient() {
  if (sb) return sb;
  try {
    const { createClient } = await import(SUPABASE_ESM);
    sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  } catch (e) {
    throw new AppError('Could not load the app libraries. Check your internet connection and reload.', 'network');
  }
  return sb;
}

export async function getSession() {
  try {
    const { data } = await sb.auth.getSession();
    return data.session;
  } catch (e) {
    throw friendly(e);
  }
}
export const onAuthChange = (cb) => sb.auth.onAuthStateChange((event, session) => cb(event, session));

export async function signIn(email, password) {
  await q(sb.auth.signInWithPassword({ email, password }));
}
export async function signUp(email, password) {
  const data = await q(sb.auth.signUp({ email, password }));
  return Boolean(data?.session); // false => email confirmation required
}
export const resetPassword = (email) =>
  q(sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }));
export const updatePassword = (password) => q(sb.auth.updateUser({ password }));
export async function signOut() {
  await sb.auth.signOut();
  Object.assign(store, { user: null, customers: [], collections: [], sales: [], payments: [], closings: [], loadedFrom: null });
}
/** Re-checks the current user's password (used to authorise re-opening a closed week). */
export async function verifyPassword(password) {
  await q(sb.auth.signInWithPassword({ email: store.user.email, password }));
}

// ---------- loading -------------------------------------------------------
async function fetchAll(table, filter) {
  const out = [];
  for (let from = 0; ; from += 1000) {
    const data = await q(filter(sb.from(table).select('*')).range(from, from + 999));
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out;
}

async function fetchEntries(from, toExclusive) {
  const f = (query) => {
    let x = query.gte('entry_date', from);
    if (toExclusive) x = x.lt('entry_date', toExclusive);
    return x.order('entry_date').order('created_at').order('id');
  };
  const [collections, sales] = await Promise.all([fetchAll('collections', f), fetchAll('sales', f)]);
  return { collections, sales };
}

export async function loadAll(user) {
  store.user = user;
  const [settings, customers, payments, closings] = await Promise.all([
    q(sb.from('settings').select('*').maybeSingle()),
    fetchAll('customers', (x) => x.order('name').order('id')),
    fetchAll('payments', (x) => x.order('pay_date', { ascending: false }).order('id')),
    fetchAll('week_closings', (x) => x.order('week_start', { ascending: false })),
  ]);
  store.settings = settings || (await q(sb.from('settings').insert({ business_name: 'My Dairy' }).select().single()));
  store.customers = customers;
  store.payments = payments;
  store.closings = closings;
  const from = addDays(todayISO(), -INITIAL_DAYS);
  const e = await fetchEntries(from);
  store.collections = e.collections;
  store.sales = e.sales;
  store.loadedFrom = from;
}

let loading = Promise.resolve();
/** Makes sure every entry on/after `from` is in memory (loads older history on demand). */
export function ensureLoaded(from) {
  const p = loading
    .catch(() => {})
    .then(async () => {
      if (store.loadedFrom && from >= store.loadedFrom) return;
      const e = await fetchEntries(from, store.loadedFrom);
      store.collections = [...e.collections, ...store.collections];
      store.sales = [...e.sales, ...store.sales];
      store.loadedFrom = from;
    });
  loading = p;
  return p;
}
export const loadEverything = () => ensureLoaded('0001-01-01');

// ---------- entries (collections & sales) ---------------------------------
export const isClosed = (date) => store.closings.find((c) => date >= c.week_start && date <= c.week_end) || null;

export async function addEntries(kind, rows) {
  const t = TABLE[kind];
  const data = await q(sb.from(t).insert(rows).select());
  store[t].push(...data);
  return data;
}
export async function updateEntry(kind, id, patch) {
  const t = TABLE[kind];
  const row = await q(sb.from(t).update(patch).eq('id', id).select().single());
  store[t] = store[t].map((r) => (r.id === id ? row : r));
  return row;
}
export async function deleteEntry(kind, id) {
  const t = TABLE[kind];
  await q(sb.from(t).delete().eq('id', id));
  store[t] = store[t].filter((r) => r.id !== id);
}
export async function setSalesPaid(ids, paid) {
  const rows = await q(sb.from('sales').update({ paid }).in('id', ids).select());
  const map = new Map(rows.map((r) => [r.id, r]));
  store.sales = store.sales.map((r) => map.get(r.id) || r);
}

// ---------- customers -----------------------------------------------------
export async function addCustomer(c) {
  const row = await q(sb.from('customers').insert(c).select().single());
  store.customers.push(row);
  return row;
}
export async function updateCustomer(id, patch) {
  const row = await q(sb.from('customers').update(patch).eq('id', id).select().single());
  store.customers = store.customers.map((c) => (c.id === id ? row : c));
  return row;
}
export async function deleteCustomer(id) {
  await q(sb.from('customers').delete().eq('id', id));
  store.customers = store.customers.filter((c) => c.id !== id);
}

// ---------- payments, closings, settings ----------------------------------
export async function addPayment(p) {
  const row = await q(sb.from('payments').insert(p).select().single());
  store.payments.unshift(row);
  return row;
}
export async function deletePayment(id) {
  await q(sb.from('payments').delete().eq('id', id));
  store.payments = store.payments.filter((p) => p.id !== id);
}
export async function closeWeek(week_start, week_end, snapshot) {
  const row = await q(sb.from('week_closings').insert({ week_start, week_end, snapshot }).select().single());
  store.closings.unshift(row);
  return row;
}
export async function reopenWeek(id) {
  await q(sb.from('week_closings').delete().eq('id', id));
  store.closings = store.closings.filter((c) => c.id !== id);
}
export async function saveSettings(patch) {
  store.settings = await q(sb.from('settings').update({ ...patch, updated_at: new Date().toISOString() }).eq('user_id', store.user.id).select().single());
}

/** Reload everything from the server (manual "sync" button). */
export async function refresh() {
  const from = store.loadedFrom;
  await loadAll(store.user);
  if (from && from < store.loadedFrom) {
    const e = await fetchEntries(from, store.loadedFrom);
    store.collections = [...e.collections, ...store.collections];
    store.sales = [...e.sales, ...store.sales];
    store.loadedFrom = from;
  }
}
