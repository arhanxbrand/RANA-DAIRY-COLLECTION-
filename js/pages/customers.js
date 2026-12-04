// Customers: list, search, add, edit, delete and complete history.
import { store, addCustomer, updateCustomer, deleteCustomer, loadEverything } from '../api.js';
import { amt, qty, sumAmt, sumQty } from '../calc.js';
import { statementText, shareWhatsApp } from '../export.js';
import { $, $$, parseNum, choose, confirmDialog, debounce, esc, fmtDate, kg, money, openModal, sortByName, toast } from '../utils.js';
import { badge, bindEntryActions, emptyState, entryTableHTML, errMsg } from '../ui.js';

const filters = { text: '', type: 'all', showInactive: false };

export async function renderCustomers(root) {
  root.innerHTML = `
    <header class="page-head"><div><h1>Customers</h1><p class="muted">Suppliers give you milk, buyers take milk. One person can be both.</p></div>
      <button class="btn btn-primary" id="add-customer">+ New customer</button></header>
    <section class="card">
      <div class="toolbar">
        <input type="search" id="c-search" class="search" placeholder="Search name, phone or address…" value="${esc(filters.text)}" aria-label="Search customers">
        <div class="seg seg-sm" role="radiogroup">${[['all', 'All'], ['supplier', 'Suppliers'], ['buyer', 'Buyers']].map(([v, l]) => `<label><input type="radio" name="ctype" value="${v}" ${filters.type === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <label class="check"><input type="checkbox" id="c-inactive" ${filters.showInactive ? 'checked' : ''}> Show inactive</label>
      </div>
      <div id="c-list"></div>
    </section>`;

  const list = $('#c-list', root);
  const draw = () => {
    const t = filters.text.trim().toLowerCase();
    const rows = sortByName(store.customers).filter(
      (c) =>
        (filters.showInactive || c.active) &&
        (filters.type === 'all' || (filters.type === 'supplier' ? c.is_supplier : c.is_buyer)) &&
        (!t || `${c.name} ${c.phone || ''} ${c.address || ''}`.toLowerCase().includes(t))
    );
    if (!rows.length) {
      list.innerHTML = emptyState(store.customers.length ? 'No customers match your search' : 'No customers yet', store.customers.length ? '' : 'Tap “New customer” to add your first supplier or buyer.');
      return;
    }
    list.innerHTML = `<div class="cust-list">${rows
      .map(
        (c) => `<article class="cust ${c.active ? '' : 'cust-off'}" data-id="${c.id}">
        <div class="cust-main">
          <h3>${esc(c.name)} ${c.is_supplier ? badge('Supplier', 'ok') : ''} ${c.is_buyer ? badge('Buyer', 'info') : ''} ${c.active ? '' : badge('Inactive', 'warn')}</h3>
          <p class="muted">${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : 'No phone'}${c.address ? ` · ${esc(c.address)}` : ''}</p>
          ${c.notes ? `<p class="cust-notes">${esc(c.notes)}</p>` : ''}
        </div>
        <div class="cust-actions">
          <button class="btn btn-sm" data-act="history">History</button>
          <button class="btn btn-sm" data-act="edit">Edit</button>
          <button class="btn btn-sm btn-danger-ghost" data-act="delete">Delete</button>
        </div></article>`
      )
      .join('')}</div><p class="muted count">${rows.length} of ${store.customers.length} customers</p>`;
  };

  $('#c-search', root).addEventListener('input', debounce((e) => { filters.text = e.target.value; draw(); }, 120));
  root.addEventListener('change', (e) => {
    if (e.target.name === 'ctype') filters.type = e.target.value;
    if (e.target.id === 'c-inactive') filters.showInactive = e.target.checked;
    draw();
  });
  $('#add-customer', root).addEventListener('click', () => customerForm(null, draw));
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const c = store.customers.find((x) => x.id === b.closest('[data-id]').dataset.id);
    if (b.dataset.act === 'edit') customerForm(c, draw);
    if (b.dataset.act === 'history') openHistory(c);
    if (b.dataset.act === 'delete') removeCustomer(c, draw);
  });
  draw();
}

function customerForm(c, onDone) {
  const m = openModal({
    title: c ? 'Edit customer' : 'New customer',
    body: `<form class="stack" id="cust-form" autocomplete="off" novalidate>
      <label class="field"><span>Name *</span><input name="name" required value="${esc(c?.name)}" maxlength="80"></label>
      <div class="row-2">
        <label class="field"><span>Mobile (optional)</span><input name="phone" type="tel" inputmode="tel" value="${esc(c?.phone)}" placeholder="923001234567"></label>
        <label class="field"><span>Address (optional)</span><input name="address" value="${esc(c?.address)}"></label>
      </div>
      <fieldset class="field"><span>Customer type *</span>
        <label class="check"><input type="checkbox" name="is_supplier" ${c ? (c.is_supplier ? 'checked' : '') : 'checked'}> Milk Supplier <small class="muted">(gives milk to me)</small></label>
        <label class="check"><input type="checkbox" name="is_buyer" ${c?.is_buyer ? 'checked' : ''}> Milk Buyer <small class="muted">(I deliver milk to them)</small></label>
      </fieldset>
      <div class="row-2">
        <label class="field" data-for="supplier"><span>Purchase rate / KG</span><input name="purchase_rate" type="text" inputmode="decimal" value="${c?.purchase_rate ?? ''}" placeholder="Default: ${store.settings.default_purchase_rate ?? 'none'}"></label>
        <label class="field" data-for="buyer"><span>Selling rate / KG</span><input name="sale_rate" type="text" inputmode="decimal" value="${c?.sale_rate ?? ''}" placeholder="Default: ${store.settings.default_sale_rate ?? 'none'}"></label>
      </div>
      <label class="field"><span>Notes</span><textarea name="notes" rows="2">${esc(c?.notes)}</textarea></label>
      ${c ? `<label class="check"><input type="checkbox" name="active" ${c.active ? 'checked' : ''}> Active <small class="muted">(inactive customers are hidden from entry forms but keep their history)</small></label>` : ''}
      <div class="btn-row"><button class="btn btn-primary btn-lg" type="submit">${c ? 'Save changes' : 'Add customer'}</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div>
    </form>`,
  });
  const form = $('#cust-form', m.el);
  const syncRates = () => {
    $('[data-for=supplier]', form).hidden = !form.is_supplier.checked;
    $('[data-for=buyer]', form).hidden = !form.is_buyer.checked;
  };
  form.addEventListener('change', syncRates);
  syncRates();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const name = f.name.value.trim();
    if (!name) return toast('Please enter a name.', 'error');
    if (!f.is_supplier.checked && !f.is_buyer.checked) return toast('Choose Supplier, Buyer or both.', 'error');
    const rate = (el) => parseNum(el.value);
    const data = {
      name,
      phone: f.phone.value.trim() || null,
      address: f.address.value.trim() || null,
      is_supplier: f.is_supplier.checked,
      is_buyer: f.is_buyer.checked,
      purchase_rate: f.is_supplier.checked ? rate(f.purchase_rate) : null,
      sale_rate: f.is_buyer.checked ? rate(f.sale_rate) : null,
      notes: f.notes.value.trim() || null,
      ...(c ? { active: f.active.checked } : {}),
    };
    if (Number.isNaN(data.purchase_rate) || Number.isNaN(data.sale_rate)) return toast('Rate must be a number like 135 or 120.5.', 'error');
    if (store.customers.some((x) => x.id !== c?.id && x.name.trim().toLowerCase() === name.toLowerCase())) {
      const ok = await confirmDialog({ title: 'Same name exists', message: `A customer named <b>${esc(name)}</b> already exists. Add another one anyway?`, confirmText: 'Yes, save' });
      if (!ok) return;
    }
    const btn = $('button[type=submit]', form);
    btn.disabled = true;
    try {
      c ? await updateCustomer(c.id, data) : await addCustomer(data);
      toast(c ? 'Customer updated' : 'Customer added');
      m.close();
      onDone();
    } catch (err) {
      toast(errMsg(err), 'error');
      btn.disabled = false;
    }
  });
}

async function removeCustomer(c, onDone) {
  const ok = await confirmDialog({ title: 'Delete customer?', message: `Delete <b>${esc(c.name)}</b>? This cannot be undone.`, confirmText: 'Delete', danger: true });
  if (!ok) return;
  try {
    await deleteCustomer(c.id);
    toast('Customer deleted');
    onDone();
  } catch (err) {
    if (err.code === 'fk') {
      const choice = await choose({
        title: 'Cannot delete',
        message: `<b>${esc(c.name)}</b> has milk or payment records. Your history is never deleted automatically, so this customer can’t be removed. You can make them <b>inactive</b> instead — they will disappear from entry forms but their history stays.`,
        buttons: [{ label: 'Make inactive', value: 'off', cls: 'btn-primary' }, { label: 'Keep as is', value: null, cls: 'btn-ghost' }],
      });
      if (choice === 'off') {
        try { await updateCustomer(c.id, { active: false }); toast('Customer marked inactive'); onDone(); } catch (e2) { toast(errMsg(e2), 'error'); }
      }
    } else toast(errMsg(err), 'error');
  }
}

export async function openHistory(c) {
  const m = openModal({ title: `History: ${c.name}`, wide: true, body: '<p class="muted">Loading complete history…</p>' });
  try {
    await loadEverything();
  } catch (err) {
    m.el.querySelector('.modal-body').innerHTML = `<div class="banner banner-warn">${esc(errMsg(err))}</div>`;
    return;
  }
  const body = $('.modal-body', m.el);
  const range = { from: '', to: '' };
  const rowsNow = () =>
    [...store.collections.filter((r) => r.customer_id === c.id).map((r) => ({ ...r, kind: 'collection' })), ...store.sales.filter((r) => r.customer_id === c.id).map((r) => ({ ...r, kind: 'sale' }))]
      .filter((r) => (!range.from || r.entry_date >= range.from) && (!range.to || r.entry_date <= range.to))
      .sort((a, b) => b.entry_date.localeCompare(a.entry_date) || a.shift.localeCompare(b.shift));

  const draw = () => {
    const rows = rowsNow();
    const col = rows.filter((r) => r.kind === 'collection');
    const sal = rows.filter((r) => r.kind === 'sale');
    const paidOut = store.payments.filter((p) => p.customer_id === c.id && p.direction === 'paid').reduce((a, p) => a + Number(p.amount), 0);
    body.innerHTML = `
      <div class="toolbar">
        <label class="field field-inline"><span>From</span><input type="date" id="h-from" value="${range.from}"></label>
        <label class="field field-inline"><span>To</span><input type="date" id="h-to" value="${range.to}"></label>
        <button class="btn btn-sm btn-ghost" id="h-all">All time</button>
        <button class="btn btn-sm" id="h-wa">Share on WhatsApp</button>
      </div>
      <div class="stats stats-sm">
        ${c.is_supplier || col.length ? `<div class="stat"><div class="stat-label">Supplied to me</div><div class="stat-value">${kg(sumQty(col))}</div><div class="stat-sub">${money(sumAmt(col))}${paidOut ? ` · paid out ${money(paidOut)} (all time)` : ''}</div></div>` : ''}
        ${c.is_buyer || sal.length ? `<div class="stat"><div class="stat-label">Bought from me</div><div class="stat-value">${kg(sumQty(sal))}</div><div class="stat-sub">${money(sumAmt(sal))} · unpaid <b>${money(sumAmt(sal.filter((r) => !r.paid)))}</b></div></div>` : ''}
        <div class="stat"><div class="stat-label">Entries</div><div class="stat-value">${rows.length}</div></div>
      </div>
      ${entryTableHTML('mixed', rows, { showCustomer: false })}`;
    $('#h-from', body).onchange = (e) => { range.from = e.target.value; draw(); };
    $('#h-to', body).onchange = (e) => { range.to = e.target.value; draw(); };
    $('#h-all', body).onclick = () => { range.from = range.to = ''; draw(); };
    $('#h-wa', body).onclick = () => shareWhatsApp(statementText(c, rowsNow(), range.from, range.to), c.phone);
  };
  bindEntryActions(body, draw);
  draw();
}
