// Pure calculation helpers (no DOM, no network) — all totals come from here.
import { daysBetween } from './utils.js';

const EPS = 0.0001;
export const qty = (r) => Number(r.quantity_kg) || 0;
export const amt = (r) => (r.amount != null ? Number(r.amount) : qty(r) * (Number(r.rate) || 0));
export const sumQty = (rows) => rows.reduce((a, r) => a + qty(r), 0);
export const sumAmt = (rows) => rows.reduce((a, r) => a + amt(r), 0);
export const inRange = (r, from, to) => r.entry_date >= from && r.entry_date <= to;
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/** Default rate for a customer: their own rate, else the business default, else null. */
export function defaultRate(kind, customer, settings) {
  const own = kind === 'collection' ? customer?.purchase_rate : customer?.sale_rate;
  const fallback = kind === 'collection' ? settings?.default_purchase_rate : settings?.default_sale_rate;
  const v = own ?? fallback;
  return v == null || v === '' ? null : Number(v);
}

function groupByCustomer(rows, customerMap, withPaid) {
  const m = new Map();
  for (const r of rows) {
    let g = m.get(r.customer_id);
    if (!g) {
      g = { id: r.customer_id, name: customerMap[r.customer_id]?.name ?? '(deleted customer)', morning: 0, evening: 0, total: 0, amount: 0, paid: 0, unpaid: 0, entries: 0 };
      m.set(r.customer_id, g);
    }
    g[r.shift] += qty(r);
    g.total += qty(r);
    g.amount += amt(r);
    g.entries += 1;
    if (withPaid) r.paid ? (g.paid += amt(r)) : (g.unpaid += amt(r));
  }
  return [...m.values()].sort(byName);
}

/** Full report for any date range (a day, a week or a month). */
export function buildReport({ customers, collections, sales }, from, to) {
  const C = collections.filter((r) => inRange(r, from, to));
  const S = sales.filter((r) => inRange(r, from, to));
  const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));

  const days = daysBetween(from, to).map((date) => {
    const c = C.filter((r) => r.entry_date === date);
    const s = S.filter((r) => r.entry_date === date);
    const d = {
      date,
      collMorning: sumQty(c.filter((r) => r.shift === 'morning')),
      collEvening: sumQty(c.filter((r) => r.shift === 'evening')),
      soldMorning: sumQty(s.filter((r) => r.shift === 'morning')),
      soldEvening: sumQty(s.filter((r) => r.shift === 'evening')),
      purchaseAmt: sumAmt(c),
      saleAmt: sumAmt(s),
    };
    d.collected = d.collMorning + d.collEvening;
    d.sold = d.soldMorning + d.soldEvening;
    d.diff = d.collected - d.sold; // negative => sold more than collected
    return d;
  });

  const t = {
    collMorning: sumQty(C.filter((r) => r.shift === 'morning')),
    collEvening: sumQty(C.filter((r) => r.shift === 'evening')),
    soldMorning: sumQty(S.filter((r) => r.shift === 'morning')),
    soldEvening: sumQty(S.filter((r) => r.shift === 'evening')),
    purchaseAmt: sumAmt(C),
    saleAmt: sumAmt(S),
    paidAmt: sumAmt(S.filter((r) => r.paid)),
    unpaidAmt: sumAmt(S.filter((r) => !r.paid)),
  };
  t.collected = t.collMorning + t.collEvening;
  t.sold = t.soldMorning + t.soldEvening;
  t.remaining = t.collected - t.sold; // Remaining = Total Collected − Total Sold
  t.profit = t.purchaseAmt > 0 && t.saleAmt > 0 ? t.saleAmt - t.purchaseAmt : null; // only when rates exist

  return {
    from,
    to,
    totals: t,
    days,
    suppliers: groupByCustomer(C, cmap, false),
    buyers: groupByCustomer(S, cmap, true),
    oversoldDays: days.filter((d) => d.diff < -EPS),
    entryCount: C.length + S.length,
    collections: C,
    sales: S,
  };
}

/** Per-customer Morning / Evening / Day total / Week total for the entry pages. */
export function dayMatrix(rows, customers, date, week) {
  const cmap = Object.fromEntries(customers.map((c) => [c.id, c]));
  const m = new Map();
  for (const r of rows) {
    if (!inRange(r, week.from, week.to)) continue;
    let g = m.get(r.customer_id);
    if (!g) {
      g = { id: r.customer_id, name: cmap[r.customer_id]?.name ?? '(deleted customer)', morning: 0, evening: 0, day: 0, week: 0, amount: 0 };
      m.set(r.customer_id, g);
    }
    g.week += qty(r);
    if (r.entry_date === date) {
      g[r.shift] += qty(r);
      g.day += qty(r);
      g.amount += amt(r);
    }
  }
  return [...m.values()].sort(byName);
}

/** Amount owed per customer: buyers owe unpaid sales; suppliers are owed purchases minus payouts. */
export function balances({ customers, collections, sales, payments }) {
  return customers.map((c) => {
    const purchased = sumAmt(collections.filter((r) => r.customer_id === c.id));
    const paidOut = payments.filter((p) => p.customer_id === c.id && p.direction === 'paid').reduce((a, p) => a + Number(p.amount), 0);
    const mySales = sales.filter((r) => r.customer_id === c.id);
    return {
      customer: c,
      purchased,
      paidOut,
      payable: Math.max(purchased - paidOut, 0),
      overpaid: Math.max(paidOut - purchased, 0),
      sold: sumAmt(mySales),
      unpaidSales: sumAmt(mySales.filter((r) => !r.paid)),
      unpaidCount: mySales.filter((r) => !r.paid).length,
    };
  });
}
