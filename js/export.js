// Exports & sharing: WhatsApp text, PDF, Excel, CSV and full-database backup.
import { store } from './api.js';
import { downloadBlob, fmtDate, fmtDay, fmtRange, kg, loadScript, money, num, shiftLabel, signedMoney, toCSV, todayISO, daysBetween } from './utils.js';
import { amt, qty } from './calc.js';

const LIBS = {
  pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  autotable: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.5.31/jspdf.plugin.autotable.min.js',
  xlsx: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js',
};

const asciiMoney = (n) => money(n).replace(/−/g, '-');
export const fileSlug = (s) => s.replace(/[^\w-]+/g, '_').replace(/_+/g, '_');

// ---------- WhatsApp ---------------------------------------------------------
export function shareWhatsApp(text, phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  const target = digits.length >= 10 && !digits.startsWith('0') ? digits : '';
  window.open(`https://wa.me/${target}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}

// Show the morning/evening split only when both shifts have milk (otherwise it just repeats the total).
function shiftSplit(r) {
  return r.morning > 0 && r.evening > 0 ? `M ${num(r.morning)} | E ${num(r.evening)} | ` : '';
}

export function reportText(report, title) {
  const { totals: t, from, to } = report;
  const L = [];
  L.push(`🥛 *${store.settings.business_name}*`, `*${title}*`, `📅 ${fmtRange(from, to)}`, '');
  L.push('*SUMMARY*');
  L.push(`Collected: *${kg(t.collected)}* (Morning ${num(t.collMorning)} | Evening ${num(t.collEvening)})`);
  L.push(`Sold: *${kg(t.sold)}* (Morning ${num(t.soldMorning)} | Evening ${num(t.soldEvening)})`);
  L.push(`Remaining: *${kg(t.remaining)}*${t.remaining < 0 ? ' ⚠️ sold more than collected' : ''}`);
  if (t.purchaseAmt > 0) L.push(`Purchase amount: ${money(t.purchaseAmt)}`);
  if (t.saleAmt > 0) L.push(`Selling amount: ${money(t.saleAmt)}`, `Paid: ${money(t.paidAmt)} | Unpaid: ${money(t.unpaidAmt)}`);
  if (t.profit != null) L.push(`${t.profit >= 0 ? 'Profit' : 'Loss'}: *${money(Math.abs(t.profit))}*`);

  if (report.suppliers.length) {
    L.push('', '*SUPPLIERS (Collection)*');
    report.suppliers.forEach((s, i) =>
      L.push(`${i + 1}. ${s.name}: ${shiftSplit(s)}*${kg(s.total)}*${s.amount ? ` | ${money(s.amount)}` : ''}`)
    );
  }
  if (report.buyers.length) {
    L.push('', '*BUYERS (Selling)*');
    report.buyers.forEach((b, i) =>
      L.push(
        `${i + 1}. ${b.name}: ${shiftSplit(b)}*${kg(b.total)}*${b.amount ? ` | ${money(b.amount)}${b.unpaid > 0 ? ` (Unpaid ${money(b.unpaid)})` : ' (Paid)'}` : ''}`
      )
    );
  }
  if (report.days.length > 1 && report.days.length <= 7) {
    L.push('', '*DATE-WISE*');
    report.days.forEach((d) =>
      L.push(`${fmtDay(d.date)}: Coll ${num(d.collected)} (M${num(d.collMorning)}/E${num(d.collEvening)}) | Sold ${num(d.sold)} | Diff ${d.diff >= 0 ? '+' : ''}${num(d.diff)}`)
    );
  }
  L.push('', '_Rana Dairy Collection_');
  return L.join('\n');
}

export function statementText(customer, rows, from, to) {
  const L = [`🥛 *${store.settings.business_name}*`, `*Statement: ${customer.name}*`, `📅 ${from && to ? fmtRange(from, to) : 'All records'}`, ''];
  const coll = rows.filter((r) => r.kind === 'collection');
  const sold = rows.filter((r) => r.kind === 'sale');
  const block = (title, list) => {
    if (!list.length) return;
    L.push(`*${title}*`);
    [...list].sort((a, b) => a.entry_date.localeCompare(b.entry_date)).forEach((r) => L.push(`${fmtDay(r.entry_date)} ${shiftLabel(r.shift)}: ${kg(qty(r))}${amt(r) ? ` = ${money(amt(r))}` : ''}${r.kind === 'sale' ? (r.paid ? ' ✅' : ' ⏳') : ''}`));
    L.push(`Total: *${kg(sumQ(list))}*${sumA(list) ? ` | ${money(sumA(list))}` : ''}`, '');
  };
  block('MILK SUPPLIED TO US', coll);
  block('MILK DELIVERED TO YOU', sold);
  const unpaid = sold.filter((r) => !r.paid);
  if (unpaid.length) L.push(`Unpaid balance: *${money(sumA(unpaid))}*`);
  return L.join('\n');
}
const sumQ = (l) => l.reduce((a, r) => a + qty(r), 0);
const sumA = (l) => l.reduce((a, r) => a + amt(r), 0);

// ---------- table definitions (shared by PDF, Excel and CSV) ------------------
function tables(report) {
  const t = report.totals;
  const sup = report.suppliers;
  const buy = report.buyers;
  return {
    summary: {
      head: ['Item', 'Value'],
      body: [
        ['Total collected (KG)', num(t.collected)],
        ['  Morning collection (KG)', num(t.collMorning)],
        ['  Evening collection (KG)', num(t.collEvening)],
        ['Total sold (KG)', num(t.sold)],
        ['  Morning selling (KG)', num(t.soldMorning)],
        ['  Evening selling (KG)', num(t.soldEvening)],
        ['Remaining milk (KG)', num(t.remaining)],
        ['Purchase amount', num(t.purchaseAmt)],
        ['Selling amount', num(t.saleAmt)],
        ['Paid amount', num(t.paidAmt)],
        ['Unpaid amount', num(t.unpaidAmt)],
        [t.profit != null && t.profit < 0 ? 'Loss' : 'Profit', t.profit == null ? 'n/a (rates missing)' : num(Math.abs(t.profit))],
      ],
    },
    suppliers: {
      head: ['Supplier', 'Morning KG', 'Evening KG', 'Total KG', 'Purchase amount'],
      body: sup.map((s) => [s.name, num(s.morning), num(s.evening), num(s.total), num(s.amount)]),
      foot: [['TOTAL', num(t.collMorning), num(t.collEvening), num(t.collected), num(t.purchaseAmt)]],
    },
    buyers: {
      head: ['Buyer', 'Morning KG', 'Evening KG', 'Total KG', 'Selling amount', 'Paid', 'Unpaid'],
      body: buy.map((b) => [b.name, num(b.morning), num(b.evening), num(b.total), num(b.amount), num(b.paid), num(b.unpaid)]),
      foot: [['TOTAL', num(t.soldMorning), num(t.soldEvening), num(t.sold), num(t.saleAmt), num(t.paidAmt), num(t.unpaidAmt)]],
    },
    days: {
      head: ['Date', 'Coll. Morning', 'Coll. Evening', 'Collected', 'Sold Morning', 'Sold Evening', 'Sold', 'Difference', 'Purchase amt', 'Selling amt'],
      body: report.days.map((d) => [d.date, num(d.collMorning), num(d.collEvening), num(d.collected), num(d.soldMorning), num(d.soldEvening), num(d.sold), num(d.diff), num(d.purchaseAmt), num(d.saleAmt)]),
      foot: [['TOTAL', num(t.collMorning), num(t.collEvening), num(t.collected), num(t.soldMorning), num(t.soldEvening), num(t.sold), num(t.remaining), num(t.purchaseAmt), num(t.saleAmt)]],
    },
  };
}

// ---------- PDF -----------------------------------------------------------
export async function exportPDF(report, title) {
  await loadScript(LIBS.pdf);
  await loadScript(LIBS.autotable);
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const tb = tables(report);
  const W = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold').setFontSize(18).text(store.settings.business_name, 40, 44);
  doc.setFontSize(12).setFont('helvetica', 'normal').text(`${title}  |  ${fmtRange(report.from, report.to).replace(/–/g, '-')}`, 40, 64);
  doc.setFontSize(9).setTextColor(120).text(`Generated ${fmtDate(todayISO())}`, W - 40, 44, { align: 'right' });
  doc.setTextColor(0);

  const common = { theme: 'grid', styles: { fontSize: 9, cellPadding: 4 }, headStyles: { fillColor: [28, 107, 88] }, footStyles: { fillColor: [235, 240, 237], textColor: 20, fontStyle: 'bold' }, margin: { left: 40, right: 40 } };
  const section = (label, def, y, opts = {}) => {
    doc.setFontSize(12).setFont('helvetica', 'bold').text(label, 40, y);
    doc.autoTable({ ...common, ...opts, startY: y + 6, head: [def.head], body: def.body, foot: def.foot });
    return doc.lastAutoTable.finalY + 22;
  };
  let y = section('Summary', tb.summary, 94, { tableWidth: 360 });
  const need = (h) => {
    if (y + h > doc.internal.pageSize.getHeight() - 40) {
      doc.addPage();
      y = 50;
    }
  };
  if (report.suppliers.length) { need(80); y = section('Suppliers - Collection', tb.suppliers, y); }
  if (report.buyers.length) { need(80); y = section('Buyers - Selling', tb.buyers, y); }
  if (report.days.length > 1) { need(100); y = section('Date-wise', tb.days, y); }
  doc.save(`${fileSlug(title)}_${report.from}_${report.to}.pdf`);
}

// ---------- Excel / CSV -------------------------------------------------------
const entryRows = (kind, rows) =>
  rows.map((r) => {
    const c = store.customers.find((x) => x.id === r.customer_id);
    return [r.entry_date, shiftLabel(r.shift), c?.name ?? '', num(qty(r)), r.rate ?? '', num(amt(r)), ...(kind === 'sale' ? [r.paid ? 'Paid' : 'Unpaid'] : [])];
  });

export async function exportExcel(report, title) {
  await loadScript(LIBS.xlsx);
  const X = window.XLSX;
  const tb = tables(report);
  const wb = X.utils.book_new();
  const add = (name, def, widths) => {
    const ws = X.utils.aoa_to_sheet([def.head, ...def.body, ...(def.foot || [])]);
    ws['!cols'] = widths.map((w) => ({ wch: w }));
    X.utils.book_append_sheet(wb, ws, name);
  };
  const head = [[store.settings.business_name], [title], [fmtRange(report.from, report.to)], []];
  const sum = X.utils.aoa_to_sheet([...head, tb.summary.head, ...tb.summary.body]);
  sum['!cols'] = [{ wch: 30 }, { wch: 22 }];
  X.utils.book_append_sheet(wb, sum, 'Summary');
  add('Suppliers', tb.suppliers, [26, 12, 12, 12, 16]);
  add('Buyers', tb.buyers, [26, 12, 12, 12, 16, 12, 12]);
  add('Date-wise', tb.days, [12, 13, 13, 11, 13, 13, 9, 11, 13, 13]);
  const cHead = ['Date', 'Shift', 'Supplier', 'KG', 'Rate', 'Amount'];
  const sHead = ['Date', 'Shift', 'Buyer', 'KG', 'Rate', 'Amount', 'Status'];
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([cHead, ...entryRows('collection', report.collections)]), 'Collection entries');
  X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([sHead, ...entryRows('sale', report.sales)]), 'Selling entries');
  X.writeFile(wb, `${fileSlug(title)}_${report.from}_${report.to}.xlsx`);
}

export function exportReportCSV(report, title) {
  const tb = tables(report);
  const rows = [[store.settings.business_name], [title], [fmtRange(report.from, report.to)], []];
  for (const [label, def] of [['SUMMARY', tb.summary], ['SUPPLIERS', tb.suppliers], ['BUYERS', tb.buyers], ['DATE-WISE', tb.days]]) {
    rows.push([label], def.head, ...def.body, ...(def.foot || []), []);
  }
  downloadBlob(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }), `${fileSlug(title)}_${report.from}_${report.to}.csv`);
}

// ---------- full backup -----------------------------------------------------------
const stamp = () => todayISO();

export function backupJSON() {
  const data = { app: 'rana-dairy-collection', exported_at: new Date().toISOString(), settings: store.settings, customers: store.customers, collections: store.collections, sales: store.sales, payments: store.payments, week_closings: store.closings };
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `dairy-backup_${stamp()}.json`);
}

function datasets() {
  const name = (id) => store.customers.find((c) => c.id === id)?.name ?? '';
  const byDate = (a, b) => a.entry_date.localeCompare(b.entry_date) || a.shift.localeCompare(b.shift);
  return {
    customers: [['Name', 'Phone', 'Address', 'Supplier', 'Buyer', 'Purchase rate', 'Sale rate', 'Notes', 'Active'], ...store.customers.map((c) => [c.name, c.phone || '', c.address || '', c.is_supplier ? 'Yes' : 'No', c.is_buyer ? 'Yes' : 'No', c.purchase_rate ?? '', c.sale_rate ?? '', c.notes || '', c.active ? 'Yes' : 'No'])],
    collections: [['Date', 'Shift', 'Supplier', 'KG', 'Rate', 'Amount'], ...[...store.collections].sort(byDate).map((r) => [r.entry_date, shiftLabel(r.shift), name(r.customer_id), r.quantity_kg, r.rate ?? '', r.amount])],
    sales: [['Date', 'Shift', 'Buyer', 'KG', 'Rate', 'Amount', 'Status'], ...[...store.sales].sort(byDate).map((r) => [r.entry_date, shiftLabel(r.shift), name(r.customer_id), r.quantity_kg, r.rate ?? '', r.amount, r.paid ? 'Paid' : 'Unpaid'])],
    payments: [['Date', 'Customer', 'Direction', 'Amount', 'Note'], ...store.payments.map((p) => [p.pay_date, name(p.customer_id), p.direction, p.amount, p.note || ''])],
  };
}

export function backupCSV(which) {
  const rows = datasets()[which];
  downloadBlob(new Blob([toCSV(rows)], { type: 'text/csv;charset=utf-8' }), `dairy-${which}_${stamp()}.csv`);
}

export async function backupExcel() {
  await loadScript(LIBS.xlsx);
  const X = window.XLSX;
  const wb = X.utils.book_new();
  for (const [k, rows] of Object.entries(datasets())) X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), k[0].toUpperCase() + k.slice(1));
  X.writeFile(wb, `dairy-backup_${stamp()}.xlsx`);
}

export { daysBetween, signedMoney };
