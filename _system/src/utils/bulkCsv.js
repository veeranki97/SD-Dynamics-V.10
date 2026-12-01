/**
 * SD Dynamics — sales & purchase CSV import/export (line-per-row).
 * Self-contained: no manufacturing / batch deps. No toCsvLine dependency.
 */
import { computeInvoiceTotals } from '../utils.js';

function line(cols) {
  return cols.map((c) => {
    const s = c == null ? '' : String(c);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',');
}

export function parseCsv(text) {
  const s = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c).trim() !== ''));
}

export const norm = (h) => String(h || '').toLowerCase().replace(/[\s_\-.%()/#*]+/g, '');

export const toNum = (v, fallback = 0) => {
  const s = String(v ?? '').replace(/[₹,\s]/g, '').replace(/^Rs\.?/i, '');
  if (s === '') return fallback;
  const n = Number(/^\(.*\)$/.test(s) ? `-${s.slice(1, -1)}` : s);
  return Number.isFinite(n) ? n : NaN;
};

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
export function toIsoDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let d = +m[1], mo = +m[2], y = +m[3];
    if (y < 100) y += 2000;
    if (mo > 12 && d <= 12) [d, mo] = [mo, d];
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  m = s.match(/^(\d{1,2})[\/\-\s.]([A-Za-z]{3,})[\/\-\s.](\d{2,4})$/);
  if (m) {
    const mo = MON[m[2].slice(0, 3).toLowerCase()];
    if (mo) {
      let y = +m[3];
      if (y < 100) y += 2000;
      return `${y}-${String(mo).padStart(2, '0')}-${String(+m[1]).padStart(2, '0')}`;
    }
  }
  return s;
}

function rowsToRecords(input, fields) {
  const table = Array.isArray(input) ? input : parseCsv(input);
  if (!table.length) return { records: [], colOf: {}, unknown: [] };
  let bestAt = 0;
  let bestScore = -1;
  const fieldEntries = Object.entries(fields);
  for (let at = 0; at < Math.min(8, table.length); at++) {
    const headers = table[at].map(norm);
    let score = 0;
    for (const [, aliases] of fieldEntries) {
      if (aliases.some((a) => headers.includes(norm(a)))) score++;
    }
    if (score > bestScore) { bestScore = score; bestAt = at; }
  }
  const headers = table[bestAt].map(norm);
  const colOf = {};
  for (const [field, aliases] of fieldEntries) {
    for (const a of aliases) {
      const i = headers.indexOf(norm(a));
      if (i >= 0) { colOf[field] = i; break; }
    }
  }
  const known = new Set(Object.values(colOf));
  const unknown = table[bestAt].filter((_, i) => !known.has(i) && String(table[bestAt][i]).trim());
  const records = table.slice(bestAt + 1)
    .filter((r) => norm(r.find((c) => String(c ?? '').trim() !== '') || '') !== 'total')
    .map((r, idx) => {
      const rec = { _line: bestAt + 2 + idx };
      for (const [field, idxCol] of Object.entries(colOf)) rec[field] = String(r[idxCol] ?? '').trim();
      return rec;
    });
  return { records, colOf, unknown };
}

export const SALES_COLUMNS = {
  invoiceNumber: ['invoiceno', 'invoicenumber', 'billno', 'number', 'invno'],
  invoiceDate: ['invoicedate', 'date', 'billdate'],
  clientName: ['clientname', 'customer', 'party', 'buyer', 'client'],
  clientGstin: ['clientgstin', 'gstin', 'buyergstin', 'partygstin'],
  clientState: ['clientstate', 'state', 'placeofsupply', 'pos'],
  hsn: ['hsn', 'hsnsac', 'sac'],
  description: ['description', 'item', 'particulars', 'name', 'product'],
  qty: ['qty', 'quantity', 'qnty'],
  rate: ['rate', 'price', 'unitprice'],
  unit: ['unit', 'uom', 'uqc'],
  gstRate: ['gstrate', 'taxrate', 'gst', 'igstrate', 'cgstrate'],
  amount: ['amount', 'taxable', 'lineamount', 'taxablevalue'],
  invoiceType: ['type', 'invoicetype', 'doctype'],
};

export const PURCHASE_COLUMNS = {
  billNo: ['billno', 'invoiceno', 'purchaseno', 'number', 'voucherno'],
  billDate: ['billdate', 'invoicedate', 'date'],
  vendorName: ['vendor', 'supplier', 'vendorname', 'suppliername', 'party'],
  vendorGstin: ['vendorgstin', 'suppliergstin', 'gstin'],
  hsn: ['hsn', 'hsnsac', 'sac'],
  description: ['description', 'item', 'particulars', 'name'],
  qty: ['qty', 'quantity'],
  rate: ['rate', 'price'],
  unit: ['unit', 'uom'],
  gstRate: ['gstrate', 'taxrate', 'gst'],
  amount: ['amount', 'taxable', 'lineamount'],
};

export function salesTemplateCsv() {
  return [
    line(['InvoiceNo', 'InvoiceDate', 'ClientName', 'ClientGSTIN', 'ClientState', 'Description', 'HSN', 'Qty', 'Rate', 'Unit', 'GstRate', 'Amount', 'InvoiceType']),
    line(['SD/2026-27/0001', '2026-04-01', 'Sample Client', '29AAAAA0000A1Z5', 'Karnataka', 'Consulting', '998314', '1', '1000', 'Nos', '18', '1000', 'tax-invoice']),
  ].join('\n');
}

export function purchaseTemplateCsv() {
  return [
    line(['BillNo', 'BillDate', 'VendorName', 'VendorGSTIN', 'Description', 'HSN', 'Qty', 'Rate', 'Unit', 'GstRate', 'Amount']),
    line(['PB/001', '2026-04-01', 'Sample Vendor', '27BBBBB0000B1Z5', 'Office supplies', '4820', '10', '50', 'Nos', '18', '500']),
  ].join('\n');
}

export function billsToSalesCsv(bills) {
  const rows = [line(['InvoiceNo', 'InvoiceDate', 'ClientName', 'ClientGSTIN', 'ClientState', 'Description', 'HSN', 'Qty', 'Rate', 'Unit', 'GstRate', 'Amount', 'InvoiceType', 'Status', 'GrandTotal'])];
  for (const b of bills || []) {
    const items = b.data?.items || b.items || [];
    const inv = b.invoiceNumber || b.number || '';
    const date = b.invoiceDate || b.data?.details?.invoiceDate || '';
    const client = b.clientName || b.data?.client?.name || '';
    const gstin = b.data?.client?.gstin || b.clientGstin || '';
    const state = b.data?.client?.state || b.data?.details?.placeOfSupply || '';
    const type = b.invoiceType || b.type || 'tax-invoice';
    const status = b.status || '';
    const grand = b.totalAmount ?? b.data?.totals?.grandTotal ?? '';
    if (!items.length) {
      rows.push(line([inv, date, client, gstin, state, '', '', '', '', '', '', '', type, status, grand]));
      continue;
    }
    for (const it of items) {
      rows.push(line([
        inv, date, client, gstin, state,
        it.name || it.description || '',
        it.hsn || it.hsnSac || '',
        it.qty ?? it.quantity ?? '',
        it.rate ?? it.price ?? '',
        it.unit || 'Nos',
        it.gstRate ?? it.taxRate ?? '',
        it.amount ?? it.taxable ?? '',
        type, status, grand,
      ]));
    }
  }
  return rows.join('\n');
}

export function purchasesToCsv(purchases) {
  const rows = [line(['BillNo', 'BillDate', 'VendorName', 'VendorGSTIN', 'Description', 'HSN', 'Qty', 'Rate', 'Unit', 'GstRate', 'Amount', 'Status', 'Total'])];
  for (const p of purchases || []) {
    const items = p.items || p.data?.items || [];
    const no = p.billNo || p.invoiceNumber || p.number || p.id || '';
    const date = p.billDate || p.date || p.invoiceDate || '';
    const vendor = p.vendorName || p.supplierName || p.data?.vendor?.name || '';
    const gstin = p.vendorGstin || p.supplierGstin || p.data?.vendor?.gstin || '';
    const status = p.status || '';
    const total = p.totalAmount ?? p.total ?? '';
    if (!items.length) {
      rows.push(line([no, date, vendor, gstin, '', '', '', '', '', '', '', status, total]));
      continue;
    }
    for (const it of items) {
      rows.push(line([
        no, date, vendor, gstin,
        it.name || it.description || '',
        it.hsn || '',
        it.qty ?? '',
        it.rate ?? '',
        it.unit || 'Nos',
        it.gstRate ?? '',
        it.amount ?? '',
        status, total,
      ]));
    }
  }
  return rows.join('\n');
}

export function salesCsvToBills(text, { profile = {}, existingIds = new Set() } = {}) {
  const { records } = rowsToRecords(text, SALES_COLUMNS);
  const byInv = new Map();
  const warnings = [];
  for (const r of records) {
    const inv = r.invoiceNumber || `IMPORT-${r._line}`;
    if (!byInv.has(inv)) byInv.set(inv, []);
    byInv.get(inv).push(r);
  }
  const bills = [];
  for (const [inv, lines] of byInv) {
    if (existingIds.has(inv) || existingIds.has(String(inv).toLowerCase())) {
      warnings.push(`Skip existing ${inv}`);
      continue;
    }
    const head = lines[0];
    const items = lines.map((r) => {
      const qty = toNum(r.qty, 1) || 1;
      const rate = toNum(r.rate, 0);
      const amount = toNum(r.amount, qty * rate);
      return {
        name: r.description || 'Item',
        hsn: r.hsn || '',
        qty,
        rate,
        unit: r.unit || 'Nos',
        gstRate: toNum(r.gstRate, 18),
        amount,
      };
    });
    const client = {
      name: head.clientName || 'Imported client',
      gstin: head.clientGstin || '',
      state: head.clientState || profile.state || '',
    };
    const invoiceDate = toIsoDate(head.invoiceDate) || new Date().toISOString().slice(0, 10);
    const invoiceType = (head.invoiceType || 'tax-invoice').toLowerCase().replace(/\s+/g, '-');
    let totals = {};
    try {
      totals = computeInvoiceTotals({
        items,
        profile,
        client,
        details: { placeOfSupply: client.state },
        showGST: true,
        taxInclusive: false,
        invoiceOptions: {},
      }) || {};
    } catch (_) {
      const sub = items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
      totals = { subtotal: sub, total: sub, grandTotal: sub, totalTaxAmount: 0 };
    }
    const totalAmount = Number(totals.total ?? totals.grandTotal ?? 0) || 0;
    bills.push({
      id: inv,
      invoiceNumber: inv,
      invoiceDate,
      invoiceType,
      clientName: client.name,
      clientGstin: client.gstin,
      totalAmount,
      totalTaxAmount: totals.totalTaxAmount || 0,
      status: 'unpaid',
      paidAmount: 0,
      payments: [],
      ownerGstin: profile.gstin || '',
      ownerName: profile.businessName || '',
      data: {
        profile: { ...profile },
        client,
        details: { invoiceNumber: inv, invoiceDate, placeOfSupply: client.state },
        items,
        totals,
        invoiceType,
        invoiceOptions: {},
      },
    });
  }
  return { bills, warnings, count: bills.length };
}

export function purchaseCsvToRecords(text, { profile = {}, existing = [] } = {}) {
  const { records } = rowsToRecords(text, PURCHASE_COLUMNS);
  const existingSet = new Set((existing || []).map((p) => String(p.billNo || p.invoiceNumber || p.id || '').toLowerCase()));
  const byBill = new Map();
  const warnings = [];
  for (const r of records) {
    const no = r.billNo || `PB-IMPORT-${r._line}`;
    if (!byBill.has(no)) byBill.set(no, []);
    byBill.get(no).push(r);
  }
  const purchases = [];
  for (const [no, lines] of byBill) {
    if (existingSet.has(String(no).toLowerCase())) {
      warnings.push(`Skip existing ${no}`);
      continue;
    }
    const head = lines[0];
    const items = lines.map((r) => {
      const qty = toNum(r.qty, 1) || 1;
      const rate = toNum(r.rate, 0);
      return {
        name: r.description || 'Item',
        hsn: r.hsn || '',
        qty,
        rate,
        unit: r.unit || 'Nos',
        gstRate: toNum(r.gstRate, 18),
        amount: toNum(r.amount, qty * rate),
      };
    });
    const total = items.reduce((s, i) => s + (Number(i.amount) || 0), 0);
    purchases.push({
      id: no,
      billNo: no,
      billDate: toIsoDate(head.billDate) || new Date().toISOString().slice(0, 10),
      vendorName: head.vendorName || 'Imported vendor',
      vendorGstin: head.vendorGstin || '',
      items,
      totalAmount: total,
      status: 'unpaid',
      ownerGstin: profile.gstin || '',
      ownerName: profile.businessName || '',
    });
  }
  return { purchases, warnings, count: purchases.length };
}
