// Payment tracking: money to receive from buyers, money to pay suppliers.
import { store, addPayment, deletePayment, loadEverything, setSalesPaid } from '../api.js';
import { amt, balances, qty } from '../calc.js';
import { $, $$, confirmDialog, esc, fmtDate, fmtDay, money, num, openModal, shiftLabel, sortByName, todayISO, toast } from '../utils.js';
import { badge, customerName, emptyState, errMsg, statCard } from '../ui.js';

let tab = 'receive';

export async function renderPayments(root) {
  root.innerHTML = '<header class="page-head"><div><h1>Payments</h1><p class="muted">Who owes you, and whom you owe.</p></div></header><div id="pay-body"><p class="muted">Loading all records…</p></div>';
  const body = $('#pay-body', root);
  try {
    await loadEverything();
  } catch (err) {
    body.innerHTML = `<div class="banner banner-warn">${esc(errMsg(err))}</div>`;
    return;
  }

  const draw = () => {
    const bal = balances(store);
    const receive = bal.filter((b) => b.unpaidSales > 0).sort((a, b) => b.unpaidSales - a.unpaidSales);
    const pay = bal.filter((b) => b.purchased > 0 || b.paidOut > 0).sort((a, b) => b.payable - a.payable);
    const totalRecv = receive.reduce((a, b) => a + b.unpaidSales, 0);
    const totalPay = pay.reduce((a, b) => a + b.payable, 0);

    body.innerHTML = `
      <div class="stats stats-sm">
        ${statCard({ label: 'To receive from buyers', value: money(totalRecv), tone: totalRecv ? 'warn' : '', sub: `${receive.length} buyers with unpaid deliveries` })}
        ${statCard({ label: 'To pay to suppliers', value: money(totalPay), tone: totalPay ? 'warn' : '', sub: `${pay.filter((p) => p.payable > 0).length} suppliers to pay` })}
        ${statCard({ label: 'Net position', value: money(totalRecv - totalPay), sub: 'To receive − to pay' })}
      </div>
      <section class="card">
        <div class="seg" role="tablist">${[['receive', 'To receive'], ['pay', 'To pay'], ['history', 'Payment history']].map(([v, l]) => `<label><input type="radio" name="tab" value="${v}" ${tab === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
        <div class="mt">${tab === 'receive' ? receiveTable(receive) : tab === 'pay' ? payTable(pay) : historyTable()}</div>
      </section>`;
  };

  const receiveTable = (rows) =>
    rows.length
      ? `<div class="table-wrap"><table class="table"><thead><tr><th>Buyer</th><th class="num">Unpaid deliveries</th><th class="num">Amount due</th><th></th></tr></thead><tbody>
        ${rows.map((b) => `<tr><td class="td-name">${esc(b.customer.name)}${b.customer.phone ? `<br><small class="muted">${esc(b.customer.phone)}</small>` : ''}</td><td class="num">${b.unpaidCount}</td><td class="num strong text-warn">${money(b.unpaidSales)}</td><td class="td-actions"><button class="btn btn-sm btn-primary" data-collect="${b.customer.id}">Receive</button></td></tr>`).join('')}
        </tbody></table></div><p class="muted">Amounts come from deliveries marked <b>Unpaid</b> in Selling. Tap Receive to mark them paid.</p>`
      : emptyState('Nothing to receive', 'All delivered milk is paid for (or no selling rates were entered).');

  const payTable = (rows) =>
    rows.length
      ? `<div class="table-wrap"><table class="table"><thead><tr><th>Supplier</th><th class="num">Total purchase</th><th class="num">Paid so far</th><th class="num">Balance to pay</th><th></th></tr></thead><tbody>
        ${rows.map((b) => `<tr><td class="td-name">${esc(b.customer.name)}</td><td class="num">${money(b.purchased)}</td><td class="num">${money(b.paidOut)}</td><td class="num strong ${b.payable > 0 ? 'text-warn' : ''}">${money(b.payable)}${b.overpaid ? `<br><small class="muted">advance ${money(b.overpaid)}</small>` : ''}</td><td class="td-actions"><button class="btn btn-sm btn-primary" data-pay="${b.customer.id}">Pay</button></td></tr>`).join('')}
        </tbody></table></div><p class="muted">Purchase amounts are calculated from collection entries that have a rate.</p>`
      : emptyState('No supplier purchases yet', 'Enter a rate while recording collection to track what you owe.');

  const historyTable = () =>
    store.payments.length
      ? `<div class="table-wrap"><table class="table"><thead><tr><th>Date</th><th>Customer</th><th>Type</th><th class="num">Amount</th><th>Note</th><th></th></tr></thead><tbody>
        ${store.payments.map((p) => `<tr><td>${fmtDate(p.pay_date)}</td><td class="td-name">${esc(customerName(p.customer_id))}</td><td>${badge(p.direction === 'paid' ? 'Paid out' : 'Received', p.direction === 'paid' ? 'warn' : 'ok')}</td><td class="num">${money(p.amount)}</td><td>${esc(p.note || '')}</td><td class="td-actions"><button class="icon-btn icon-danger" data-delpay="${p.id}" aria-label="Delete payment">🗑</button></td></tr>`).join('')}
        </tbody></table></div>`
      : emptyState('No payments recorded yet');

  root.addEventListener('change', (e) => {
    if (e.target.name === 'tab') { tab = e.target.value; draw(); }
  });
  root.addEventListener('click', async (e) => {
    const collect = e.target.closest('[data-collect]')?.dataset.collect;
    const pay = e.target.closest('[data-pay]')?.dataset.pay;
    const del = e.target.closest('[data-delpay]')?.dataset.delpay;
    if (collect) collectDialog(collect, draw);
    if (pay) payDialog(pay, draw);
    if (del) {
      const p = store.payments.find((x) => x.id === del);
      const ok = await confirmDialog({ title: 'Delete payment record?', message: `${money(p.amount)} — ${esc(customerName(p.customer_id))} (${fmtDate(p.pay_date)})`, confirmText: 'Delete', danger: true });
      if (!ok) return;
      try { await deletePayment(del); toast('Payment deleted'); draw(); } catch (err) { toast(errMsg(err), 'error'); }
    }
  });
  draw();
}

function collectDialog(customerId, onDone) {
  const rows = store.sales.filter((r) => r.customer_id === customerId && !r.paid).sort((a, b) => a.entry_date.localeCompare(b.entry_date) || a.shift.localeCompare(b.shift));
  const m = openModal({
    title: `Receive from ${customerName(customerId)}`,
    wide: true,
    body: `<form class="stack" id="collect-form">
      <p class="muted">Tick the deliveries that have been paid.</p>
      <div class="table-wrap"><table class="table"><thead><tr><th><input type="checkbox" id="all" checked aria-label="Select all"></th><th>Date</th><th>Shift</th><th class="num">KG</th><th class="num">Amount</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td><input type="checkbox" name="s" value="${r.id}" data-amt="${amt(r)}" checked></td><td>${fmtDay(r.entry_date)}</td><td>${shiftLabel(r.shift)}</td><td class="num">${num(qty(r))}</td><td class="num">${money(amt(r))}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="total-line"><span>Selected total</span><strong id="sel-total"></strong></div>
      <div class="btn-row"><button class="btn btn-primary btn-lg" type="submit">Mark selected as paid</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div></form>`,
  });
  const form = $('#collect-form', m.el);
  const boxes = () => $$('[name=s]', form);
  const total = () => {
    $('#sel-total', form).textContent = money(boxes().filter((b) => b.checked).reduce((a, b) => a + Number(b.dataset.amt), 0));
  };
  form.addEventListener('change', (e) => {
    if (e.target.id === 'all') boxes().forEach((b) => (b.checked = e.target.checked));
    total();
  });
  total();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ids = boxes().filter((b) => b.checked).map((b) => b.value);
    if (!ids.length) return toast('Select at least one delivery.', 'error');
    try {
      await setSalesPaid(ids, true);
      toast(`${ids.length} deliveries marked as paid`);
      m.close();
      onDone();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });
}

function payDialog(customerId, onDone) {
  const b = balances(store).find((x) => x.customer.id === customerId);
  const m = openModal({
    title: `Pay ${b.customer.name}`,
    body: `<form class="stack" id="pay-form" novalidate>
      <p class="muted">Total purchase ${money(b.purchased)} · paid so far ${money(b.paidOut)} · <b>balance ${money(b.payable)}</b></p>
      <div class="row-2">
        <label class="field"><span>Amount paid</span><input name="amount" type="number" inputmode="decimal" step="0.01" min="0" value="${b.payable || ''}" required></label>
        <label class="field"><span>Date</span><input name="date" type="date" value="${todayISO()}" required></label>
      </div>
      <label class="field"><span>Note (optional)</span><input name="note" maxlength="120"></label>
      <div class="btn-row"><button class="btn btn-primary btn-lg" type="submit">Save payment</button><button class="btn btn-ghost" type="button" data-close>Cancel</button></div></form>`,
  });
  $('#pay-form', m.el).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const amount = parseFloat(f.amount.value);
    if (!(amount > 0)) return toast('Enter an amount greater than 0.', 'error');
    if (!f.date.value) return toast('Select a date.', 'error');
    try {
      await addPayment({ customer_id: customerId, direction: 'paid', amount, pay_date: f.date.value, note: f.note.value.trim() || null });
      toast('Payment saved');
      m.close();
      onDone();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  });
}
