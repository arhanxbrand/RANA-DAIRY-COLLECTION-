// Shared UI building blocks: entry form, entry tables, edit/delete flows, report HTML.
import { store, TABLE, addEntries, updateEntry, deleteEntry, setSalesPaid, ensureLoaded, isClosed, AppError } from './api.js';
import { amt, defaultRate, qty, sumQty } from './calc.js';
import { $, choose, confirmDialog, esc, fmtDate, fmtDay, kg, money, num, openModal, parseISO, shiftLabel, signedMoney, sortByName, toast } from './utils.js';

const EPS = 0.0001;
export const errMsg = (e) => (e instanceof AppError ? e.message : e?.message || 'Something went wrong. Please try again.');
export const kindLabel = (kind) => (kind === 'collection' ? 'Collection' : 'Selling');
export const partyLabel = (kind) => (kind === 'collection' ? 'Supplier' : 'Buyer');
export const customerName = (id) => store.customers.find((c) => c.id === id)?.name ?? '(deleted customer)';

/** Active customers of the right type (plus `keepId` so editing an old entry still shows its customer). */
export function customersFor(kind, keepId) {
  const flag = kind === 'collection' ? 'is_supplier' : 'is_buyer';
  return sortByName(store.customers.filter((c) => (c[flag] && c.active) || c.id === keepId));
}

// ---------- small components -------------------------------------------------
export const statCard = ({ label, value, sub = '', tone = '', icon = '' }) => `
  <div class="stat ${tone ? `stat-${tone}` : ''}">
    <div class="stat-label">${icon ? `<span class="stat-ico" aria-hidden="true">${icon}</span>` : ''}${esc(label)}</div>
    <div class="stat-value">${value}</div>
    ${sub ? `<div class="stat-sub">${sub}</div>` : ''}
  </div>`;

export const emptyState = (title, hint = '') => `<div class="empty"><div class="empty-title">${esc(title)}</div>${hint ? `<p>${hint}</p>` : ''}</div>`;
export const badge = (text, tone = '') => `<span class="badge ${tone ? `badge-${tone}` : ''}">${esc(text)}</span>`;

export function warnBanner(days) {
  if (!days.length) return '';
  const list = days.slice(0, 4).map((d) => `${fmtDay(d.date)} (${num(-d.diff)} KG)`).join(', ');
  return `<div class="banner banner-warn" role="alert"><strong>Warning: sold more milk than collected</strong><span>${list}${days.length > 4 ? ` and ${days.length - 4} more` : ''}</span></div>`;
}

// ---------- entry form -----------------------------------------------------------
function segRadios(name, items, value) {
  return `<div class="seg" role="radiogroup">${items
    .map(([v, label]) => `<label><input type="radio" name="${name}" value="${v}" ${v === value ? 'checked' : ''}><span>${label}</span></label>`)
    .join('')}</div>`;
}

export function entryFormHTML(kind, v) {
  const options = customersFor(kind, v.customer_id)
    .map((c) => `<option value="${c.id}" ${c.id === v.customer_id ? 'selected' : ''}>${esc(c.name)}</option>`)
    .join('');
  return `
  <form class="entry-form" autocomplete="off" novalidate>
    <div class="row-2">
      <label class="field"><span>Date</span><input type="date" name="date" value="${v.date}" required></label>
      <div class="field"><span>Shift</span>${segRadios('shift', [['morning', '☀ Morning'], ['evening', '🌙 Evening']], v.shift)}</div>
    </div>
    <label class="field"><span>${partyLabel(kind)}</span>
      <select name="customer" required><option value="">Select ${partyLabel(kind).toLowerCase()}…</option>${options}</select>
    </label>
    <div class="row-2">
      <label class="field"><span>Quantity (KG)</span><input type="number" name="qty" inputmode="decimal" step="0.01" min="0" placeholder="0" value="${v.quantity_kg ?? ''}" required></label>
      <label class="field"><span>Rate per KG ${kind === 'collection' ? '(optional)' : ''}</span><input type="number" name="rate" inputmode="decimal" step="0.01" min="0" placeholder="0" value="${v.rate ?? ''}"></label>
    </div>
    ${kind === 'sale' ? `<div class="field"><span>Payment</span>${segRadios('paid', [['no', 'Unpaid'], ['yes', 'Paid']], v.paid ? 'yes' : 'no')}</div>` : ''}
    <div class="total-line"><span>Total amount</span><strong data-total>${money(0)}</strong></div>
    <div class="dup-note" data-dup hidden></div>
    <button class="btn btn-primary btn-lg btn-block" type="submit" data-save>Save</button>
  </form>`;
}

/**
 * Wires an entry form. opts: { editingId, onSaved(row, mode), onChange({date, shift}) }.
 * Returns helpers used by pages (select next supplier, focus quantity...).
 */
export function mountEntryForm(root, kind, opts = {}) {
  const form = $('form', root);
  const f = form.elements;
  let rateDirty = Boolean(opts.editingId && f.rate.value !== '');
  const val = () => ({
    date: f.date.value,
    shift: form.querySelector('[name=shift]:checked')?.value,
    customer_id: f.customer.value,
    quantity_kg: parseFloat(f.qty.value),
    rate: f.rate.value === '' ? null : parseFloat(f.rate.value),
    paid: kind === 'sale' ? form.querySelector('[name=paid]:checked')?.value === 'yes' : undefined,
  });
  const findDup = (v) =>
    store[TABLE[kind]].find((r) => r.id !== opts.editingId && r.customer_id === v.customer_id && r.entry_date === v.date && r.shift === v.shift);

  const refresh = () => {
    const v = val();
    $('[data-total]', form).textContent = money(Number.isFinite(v.quantity_kg) ? v.quantity_kg * (v.rate || 0) : 0);
    const note = $('[data-dup]', form);
    const dup = v.customer_id && v.date && v.shift ? findDup(v) : null;
    note.hidden = !dup;
    if (dup) note.innerHTML = `<strong>Entry already exists</strong> for ${esc(customerName(v.customer_id))} on ${fmtDate(v.date)} (${shiftLabel(v.shift)}): <b>${kg(dup.quantity_kg)}</b>. You will be asked what to do when you save.`;
  };

  const applyDefaultRate = () => {
    if (rateDirty) return;
    const c = store.customers.find((x) => x.id === f.customer.value);
    const r = c ? defaultRate(kind, c, store.settings) : null;
    f.rate.value = r == null ? '' : r;
  };

  form.addEventListener('input', (e) => {
    if (e.target === f.rate) rateDirty = true;
    refresh();
  });
  f.customer.addEventListener('change', () => {
    applyDefaultRate();
    refresh();
  });
  form.addEventListener('change', async (e) => {
    if (e.target === f.date || e.target.name === 'shift') {
      if (f.date.value) await ensureLoaded(f.date.value).catch(() => {});
      opts.onChange?.(val());
      refresh();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('[data-save]', form);
    const v = val();
    if (!v.date) return toast('Please select a date.', 'error');
    if (!v.customer_id) return toast(`Please select a ${partyLabel(kind).toLowerCase()}.`, 'error');
    if (!Number.isFinite(v.quantity_kg) || v.quantity_kg <= 0) return toast('Please enter a quantity greater than 0.', 'error');
    if (v.rate != null && (!Number.isFinite(v.rate) || v.rate < 0)) return toast('Rate cannot be negative.', 'error');
    btn.disabled = true;
    btn.textContent = 'Saving…';
    try {
      const row = await saveEntry(kind, v, opts.editingId);
      if (row) {
        toast(`Saved: ${customerName(row.customer_id)} — ${kg(row.quantity_kg)}`);
        opts.onSaved?.(row, opts.editingId ? 'edit' : 'new');
      }
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save';
      refresh();
    }
  });

  refresh();
  return {
    values: val,
    refresh,
    resetRate: () => { rateDirty = false; applyDefaultRate(); },
    selectCustomer(id) {
      f.customer.value = id || '';
      rateDirty = false;
      applyDefaultRate();
      refresh();
    },
    focusQty() {
      f.qty.value = '';
      f.qty.focus();
      refresh();
    },
    focusCustomer() { f.customer.focus(); },
    nextMissing() {
      const v = val();
      return customersFor(kind).find((c) => !store[TABLE[kind]].some((r) => r.customer_id === c.id && r.entry_date === v.date && r.shift === v.shift));
    },
  };
}

/** Validates business rules (closed week, duplicates, overselling) and writes to the database. */
export async function saveEntry(kind, v, editingId) {
  const closedNew = isClosed(v.date);
  if (closedNew) throw new AppError(`The week ${fmtDay(closedNew.week_start)} – ${fmtDay(closedNew.week_end)} is finalised. Re-open it from Reports first.`);
  if (editingId) {
    const old = store[TABLE[kind]].find((r) => r.id === editingId);
    if (old && isClosed(old.entry_date)) throw new AppError('The original entry belongs to a finalised week. Re-open that week from Reports first.');
  }
  await ensureLoaded(v.date);

  let targetId = editingId;
  if (!editingId) {
    const dup = store[TABLE[kind]].find((r) => r.customer_id === v.customer_id && r.entry_date === v.date && r.shift === v.shift);
    if (dup) {
      const choice = await choose({
        title: 'Duplicate entry',
        message: `<b>${esc(customerName(v.customer_id))}</b> already has a <b>${shiftLabel(v.shift)}</b> entry on <b>${fmtDate(v.date)}</b>: <b>${kg(dup.quantity_kg)}</b>.`,
        buttons: [
          { label: `Replace it with ${kg(v.quantity_kg)}`, value: 'update', cls: 'btn-primary' },
          { label: 'Add as a separate entry', value: 'add' },
          { label: 'Cancel', value: null, cls: 'btn-ghost' },
        ],
      });
      if (!choice) return null;
      if (choice === 'update') targetId = dup.id;
    }
  }

  if (kind === 'sale') {
    const collected = sumQty(store.collections.filter((r) => r.entry_date === v.date));
    const soldOthers = sumQty(store.sales.filter((r) => r.entry_date === v.date && r.id !== targetId));
    const over = soldOthers + v.quantity_kg - collected;
    if (over > EPS) {
      const ok = await confirmDialog({
        title: 'Selling is more than collection',
        message: `On <b>${fmtDate(v.date)}</b> you collected <b>${kg(collected)}</b> but total selling would become <b>${kg(soldOthers + v.quantity_kg)}</b> — <b>${kg(over)}</b> more than available.`,
        confirmText: 'Save anyway',
        danger: true,
      });
      if (!ok) return null;
    }
  }

  const payload = { customer_id: v.customer_id, entry_date: v.date, shift: v.shift, quantity_kg: v.quantity_kg, rate: v.rate };
  if (kind === 'sale') payload.paid = v.paid;
  if (targetId) return updateEntry(kind, targetId, payload);
  return (await addEntries(kind, [payload]))[0];
}

// ---------- entry lists & actions ---------------------------------------------------
export function entryTableHTML(kind, rows, { showCustomer = true, showDate = true, showFoot = true } = {}) {
  if (!rows.length) return emptyState('No entries found');
  const body = rows
    .map((r) => {
      const k = r.kind || kind;
      const locked = isClosed(r.entry_date);
      return `<tr>
        ${showDate ? `<td data-label="Date">${fmtDay(r.entry_date)}</td>` : ''}
        <td data-label="Shift">${r.shift === 'morning' ? '☀ M' : '🌙 E'}</td>
        ${showCustomer ? `<td data-label="Name" class="td-name">${esc(customerName(r.customer_id))}</td>` : ''}
        ${r.kind ? `<td>${badge(r.kind === 'collection' ? 'In' : 'Out', r.kind === 'collection' ? 'ok' : 'info')}</td>` : ''}
        <td class="num">${num(qty(r))}</td>
        <td class="num">${r.rate != null ? num(r.rate) : '—'}</td>
        <td class="num">${amt(r) ? money(amt(r)) : '—'}</td>
        ${k === 'sale' ? `<td>${`<button class="chip ${r.paid ? 'chip-ok' : 'chip-warn'}" data-act="paid" data-kind="sale" data-id="${r.id}" title="Tap to change">${r.paid ? 'Paid' : 'Unpaid'}</button>`}</td>` : kind === 'mixed' ? '<td></td>' : ''}
        <td class="td-actions">
          <button class="icon-btn" data-act="edit" data-kind="${k}" data-id="${r.id}" aria-label="Edit entry" ${locked ? 'title="Week is finalised"' : ''}>✎</button>
          <button class="icon-btn icon-danger" data-act="del" data-kind="${k}" data-id="${r.id}" aria-label="Delete entry">🗑</button>
        </td></tr>`;
    })
    .join('');
  const tq = rows.reduce((a, r) => a + qty(r), 0);
  const ta = rows.reduce((a, r) => a + amt(r), 0);
  const lead = (showDate ? 1 : 0) + 1 + (showCustomer ? 1 : 0) + (rows[0]?.kind ? 1 : 0);
  const heads = `${showDate ? '<th>Date</th>' : ''}<th>Shift</th>${showCustomer ? '<th>Name</th>' : ''}${rows[0]?.kind ? '<th>Type</th>' : ''}<th class="num">KG</th><th class="num">Rate</th><th class="num">Amount</th>${kind === 'sale' || kind === 'mixed' ? '<th>Status</th>' : ''}<th></th>`;
  return `<div class="table-wrap"><table class="table"><thead><tr>${heads}</tr></thead><tbody>${body}</tbody>
    ${showFoot ? `<tfoot><tr><td colspan="${lead}">Total (${rows.length})</td><td class="num">${num(tq)}</td><td></td><td class="num">${money(ta)}</td><td colspan="${kind === 'sale' || kind === 'mixed' ? 2 : 1}"></td></tr></tfoot>` : ''}</table></div>`;
}

export function bindEntryActions(root, afterChange) {
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act][data-kind]');
    if (!b) return;
    const { act, kind, id } = b.dataset;
    const row = store[TABLE[kind]].find((r) => r.id === id);
    if (!row) return;
    try {
      if (act === 'edit') {
        if (isClosed(row.entry_date)) throw new AppError('This entry belongs to a finalised week. Re-open the week from Reports to edit.');
        editEntryModal(kind, row, afterChange);
      } else if (act === 'del') {
        if (await deleteEntryFlow(kind, row)) afterChange?.();
      } else if (act === 'paid') {
        await setSalesPaid([id], !row.paid);
        toast(row.paid ? 'Marked as paid' : 'Marked as unpaid');
        afterChange?.();
      }
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });
}

export async function deleteEntryFlow(kind, row) {
  if (isClosed(row.entry_date)) throw new AppError('This entry belongs to a finalised week. Re-open the week from Reports to delete it.');
  const ok = await confirmDialog({
    title: 'Delete this entry?',
    message: `<b>${esc(customerName(row.customer_id))}</b><br>${fmtDate(row.entry_date)} · ${shiftLabel(row.shift)} · <b>${kg(row.quantity_kg)}</b>${amt(row) ? ` · ${money(amt(row))}` : ''}<br><br>This cannot be undone.`,
    confirmText: 'Delete',
    danger: true,
  });
  if (!ok) return false;
  await deleteEntry(kind, row.id);
  toast('Entry deleted');
  return true;
}

export function editEntryModal(kind, row, onDone) {
  const m = openModal({
    title: `Edit ${kindLabel(kind).toLowerCase()} entry`,
    body: entryFormHTML(kind, { date: row.entry_date, shift: row.shift, customer_id: row.customer_id, quantity_kg: row.quantity_kg, rate: row.rate, paid: row.paid }),
  });
  $('[data-save]', m.el).textContent = 'Save changes';
  mountEntryForm(m.el, kind, {
    editingId: row.id,
    onSaved: () => {
      m.close();
      onDone?.();
    },
  });
}

// ---------- report HTML -----------------------------------------------------------------
function matrixHTML(label, rows, days, cmap) {
  const names = new Map();
  rows.forEach((r) => names.set(r.customer_id, cmap[r.customer_id]?.name ?? '(deleted customer)'));
  if (!names.size) return '';
  const ids = [...names.keys()].sort((a, b) => names.get(a).localeCompare(names.get(b)));
  const head = days.map((d) => `<th class="num">${fmtDay(d.date).replace(' ', '<br>')}</th>`).join('');
  const body = ids
    .map((id) => {
      let tot = 0;
      const cells = days
        .map((d) => {
          const m = sumQty(rows.filter((r) => r.customer_id === id && r.entry_date === d.date && r.shift === 'morning'));
          const e = sumQty(rows.filter((r) => r.customer_id === id && r.entry_date === d.date && r.shift === 'evening'));
          tot += m + e;
          return `<td class="num">${m || e ? `${num(m)}<span class="sep">/</span>${num(e)}` : '<span class="muted">·</span>'}</td>`;
        })
        .join('');
      return `<tr><td class="td-name">${esc(names.get(id))}</td>${cells}<td class="num strong">${num(tot)}</td></tr>`;
    })
    .join('');
  return `<h3>${label} <small class="muted">(Morning / Evening per day)</small></h3><div class="table-wrap"><table class="table table-compact"><thead><tr><th>Name</th>${head}<th class="num">Total</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

export function reportHTML(report, view) {
  const t = report.totals;
  const cmap = Object.fromEntries(store.customers.map((c) => [c.id, c]));
  const profitCard =
    t.profit == null
      ? statCard({ label: 'Profit / Loss', value: '—', sub: 'Enter purchase & selling rates' })
      : statCard({ label: t.profit >= 0 ? 'Profit' : 'Loss', value: money(Math.abs(t.profit)), tone: t.profit >= 0 ? 'ok' : 'bad' });
  const cards = `<div class="stats stats-sm">
    ${statCard({ label: 'Collected', value: kg(t.collected), sub: `Morning ${num(t.collMorning)} · Evening ${num(t.collEvening)}` })}
    ${statCard({ label: 'Sold', value: kg(t.sold), sub: `Morning ${num(t.soldMorning)} · Evening ${num(t.soldEvening)}` })}
    ${statCard({ label: 'Remaining', value: kg(t.remaining), tone: t.remaining < -EPS ? 'bad' : '' })}
    ${statCard({ label: 'Purchase amount', value: money(t.purchaseAmt) })}
    ${statCard({ label: 'Selling amount', value: money(t.saleAmt), sub: `Paid ${money(t.paidAmt)} · Unpaid ${money(t.unpaidAmt)}` })}
    ${profitCard}
  </div>`;
  if (!report.entryCount) return `${cards}${emptyState('No records in this period', 'Entries you add will appear here automatically.')}`;

  let out = warnBanner(report.oversoldDays) + cards;
  if (view === 'customer') {
    out += '<h3>Suppliers — milk collected</h3>';
    out += report.suppliers.length
      ? `<div class="table-wrap"><table class="table"><thead><tr><th>Supplier</th><th class="num">Morning</th><th class="num">Evening</th><th class="num">Total KG</th><th class="num">Amount</th></tr></thead><tbody>
        ${report.suppliers.map((s) => `<tr><td class="td-name">${esc(s.name)}</td><td class="num">${num(s.morning)}</td><td class="num">${num(s.evening)}</td><td class="num strong">${num(s.total)}</td><td class="num">${s.amount ? money(s.amount) : '—'}</td></tr>`).join('')}
        </tbody><tfoot><tr><td>Total</td><td class="num">${num(t.collMorning)}</td><td class="num">${num(t.collEvening)}</td><td class="num">${num(t.collected)}</td><td class="num">${money(t.purchaseAmt)}</td></tr></tfoot></table></div>`
      : emptyState('No collection in this period');
    out += '<h3>Buyers — milk delivered</h3>';
    out += report.buyers.length
      ? `<div class="table-wrap"><table class="table"><thead><tr><th>Buyer</th><th class="num">Morning</th><th class="num">Evening</th><th class="num">Total KG</th><th class="num">Amount</th><th class="num">Paid</th><th class="num">Unpaid</th></tr></thead><tbody>
        ${report.buyers.map((b) => `<tr><td class="td-name">${esc(b.name)}</td><td class="num">${num(b.morning)}</td><td class="num">${num(b.evening)}</td><td class="num strong">${num(b.total)}</td><td class="num">${b.amount ? money(b.amount) : '—'}</td><td class="num">${money(b.paid)}</td><td class="num ${b.unpaid > 0 ? 'text-warn' : ''}">${money(b.unpaid)}</td></tr>`).join('')}
        </tbody><tfoot><tr><td>Total</td><td class="num">${num(t.soldMorning)}</td><td class="num">${num(t.soldEvening)}</td><td class="num">${num(t.sold)}</td><td class="num">${money(t.saleAmt)}</td><td class="num">${money(t.paidAmt)}</td><td class="num">${money(t.unpaidAmt)}</td></tr></tfoot></table></div>`
      : emptyState('No selling in this period');
  } else {
    if (report.days.length > 1) {
      out += `<h3>Day by day</h3><div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th class="num">Coll. M</th><th class="num">Coll. E</th><th class="num">Collected</th><th class="num">Sold M</th><th class="num">Sold E</th><th class="num">Sold</th><th class="num">Diff</th><th class="num">Purchase</th><th class="num">Selling</th></tr></thead><tbody>
        ${report.days.map((d) => `<tr class="${d.diff < -EPS ? 'row-bad' : ''}"><td>${fmtDate(d.date)}</td><td class="num">${num(d.collMorning)}</td><td class="num">${num(d.collEvening)}</td><td class="num strong">${num(d.collected)}</td><td class="num">${num(d.soldMorning)}</td><td class="num">${num(d.soldEvening)}</td><td class="num strong">${num(d.sold)}</td><td class="num ${d.diff < -EPS ? 'text-bad' : ''}">${d.diff > 0 ? '+' : ''}${num(d.diff)}</td><td class="num">${d.purchaseAmt ? money(d.purchaseAmt) : '—'}</td><td class="num">${d.saleAmt ? money(d.saleAmt) : '—'}</td></tr>`).join('')}
        </tbody><tfoot><tr><td>Total</td><td class="num">${num(t.collMorning)}</td><td class="num">${num(t.collEvening)}</td><td class="num">${num(t.collected)}</td><td class="num">${num(t.soldMorning)}</td><td class="num">${num(t.soldEvening)}</td><td class="num">${num(t.sold)}</td><td class="num">${num(t.remaining)}</td><td class="num">${money(t.purchaseAmt)}</td><td class="num">${money(t.saleAmt)}</td></tr></tfoot></table></div>`;
    }
    if (report.days.length <= 7) {
      out += matrixHTML('Suppliers by day', report.collections, report.days, cmap);
      out += matrixHTML('Buyers by day', report.sales, report.days, cmap);
    }
    if (report.days.length === 1) {
      out += `<h3>Collection entries</h3>${entryTableHTML('collection', report.collections, { showDate: false })}<h3>Selling entries</h3>${entryTableHTML('sale', report.sales, { showDate: false })}`;
    }
  }
  return out;
}

export { signedMoney, fmtDay, parseISO };
