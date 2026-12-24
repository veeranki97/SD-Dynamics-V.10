/** CSV + print helpers for list screens */
export function downloadCsv(filename, rows, columns) {
  if (!rows?.length) return;
  const cols = columns || Object.keys(rows[0] || {});
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [cols.join(',')];
  rows.forEach(r => {
    lines.push(cols.map(c => esc(typeof c === 'function' ? '' : r[c])).join(','));
  });
  // support { key, label, get }
  if (columns && columns[0] && typeof columns[0] === 'object') {
    const headers = columns.map(c => c.label || c.key);
    const body = rows.map(r => columns.map(c => {
      const v = c.get ? c.get(r) : r[c.key];
      return esc(v);
    }).join(','));
    const csv = [headers.join(','), ...body].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename.endsWith('.csv') ? filename : filename + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
    return;
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename.endsWith('.csv') ? filename : filename + '.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}

export function printHtmlTable(title, tableHtml) {
  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return;
  w.document.write(`<!DOCTYPE html><html><head><title>${title}</title>
    <style>
      body{font-family:Helvetica,Arial,sans-serif;font-size:12px;padding:16px}
      h1{font-size:18px;margin:0 0 12px}
      table{width:100%;border-collapse:collapse}
      th,td{border:1px solid #ccc;padding:6px 8px;text-align:left}
      th{background:#f4f4f4}
      @media print{button{display:none}}
    </style></head><body>
    <h1>${title}</h1>
    ${tableHtml}
    <p style="margin-top:16px;font-size:10px;color:#666">Generated ${new Date().toLocaleString('en-IN')}</p>
    </body></html>`);
  w.document.close();
  setTimeout(() => { w.focus(); w.print(); }, 300);
}

/**
 * Export table rows directly as a real Excel (.xlsx) workbook using SheetJS (local, zero server calls).
 */
export async function downloadExcel(filename, rows, columns, sheetName = 'Report') {
  if (!rows?.length) return;
  const XLSX = await import('xlsx');
  const isObjCols = columns && columns[0] && typeof columns[0] === 'object';
  const cols = columns || Object.keys(rows[0] || {});
  const headers = isObjCols ? cols.map(c => c.label || c.key) : cols;
  const body = rows.map(r => (isObjCols
    ? cols.map(c => (c.get ? c.get(r) : r[c.key]) ?? '')
    : cols.map(c => (typeof c === 'function' ? '' : (r[c] ?? '')))));
  const ws = XLSX.utils.aoa_to_sheet([headers, ...body]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, String(sheetName || 'Report').slice(0, 31));
  const outName = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, outName);
}

/**
 * Export table rows directly as a real-vector A4 PDF using jsPDF.
 * Auto-humanizes camelCase headers, formats Indian currency numbers, right-aligns amounts,
 * adds a bold totals row, and renders a universal SD Dynamics footer.
 */
export async function downloadTablePdf(title, rows, columns, filename = 'report.pdf') {
  if (!rows?.length) return;
  const { jsPDF } = await import('jspdf');
  const isObjCols = columns && columns[0] && typeof columns[0] === 'object';
  const rawCols = columns || Object.keys(rows[0] || {});
  const colKeys = rawCols.map(c => (isObjCols ? String(c.key || c.label || '') : String(c)));

  const humanize = (s) => {
    const raw = String(s || '').trim();
    const map = {
      billno: 'Bill No.', invoiceno: 'Invoice No.', invoicenumber: 'Invoice No.',
      gstin: 'GSTIN', pan: 'PAN', tds: 'TDS', tcs: 'TCS', cgst: 'CGST', sgst: 'SGST', igst: 'IGST',
      due: 'Due Amount', total: 'Total', paid: 'Paid', age: 'Age (Days)', bucket: 'Bucket',
      date: 'Date', vendor: 'Vendor', client: 'Client', party: 'Party', section: 'Section',
      status: 'Status', taxable: 'Taxable', amount: 'Amount', balance: 'Balance',
    };
    const low = raw.toLowerCase();
    if (map[low]) return map[low];
    return raw.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, m => m.toUpperCase());
  };

  const headers = isObjCols
    ? rawCols.map(c => humanize(c.label || c.key))
    : rawCols.map(humanize);

  const isAmountKey = (k) => /^(total|paid|due|amount|taxable|tax|cgst|sgst|igst|tds|tcs|balance|net|gross|debit|credit|value|outstanding|inflow|outflow)/i.test(String(k || ''));
  const isCountKey = (k) => /^(age|days|count|qty|quantity|sl|sno|sr)$/i.test(String(k || ''));
  const clean = (s) => String(s ?? '').replace(/₹/g, 'Rs. ').replace(/[\u2013\u2014]/g, '-').replace(/[\u2018\u2019\u201c\u201d]/g, "'").replace(/[^\x20-\x7E]/g, '');
  const fmtMoney = (n) => Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const body = rows.map(r => (isObjCols
    ? rawCols.map(c => (c.get ? c.get(r) : r[c.key]) ?? '')
    : rawCols.map(c => (typeof c === 'function' ? '' : (r[c] ?? '')))));

  const numFlags = colKeys.map((k, ci) => {
    if (isAmountKey(k)) return 'money';
    if (isCountKey(k)) return 'num';
    const sample = body.map(r => r[ci]).filter(v => v !== '' && v != null);
    if (sample.length && sample.every(v => typeof v === 'number')) return 'num';
    return false;
  });

  const landscape = headers.length > 6;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageW = landscape ? 297 : 210;
  const pageH = landscape ? 210 : 297;
  const M = 12;
  const usableW = pageW - M * 2;
  const colW = usableW / Math.max(1, headers.length);

  let y = 14;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13.5); doc.setTextColor(15, 23, 42);
  doc.text(clean(title), M, y);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.8); doc.setTextColor(100, 116, 139);
  doc.text(`Generated: ${new Date().toLocaleString('en-IN')}`, pageW - M, y, { align: 'right' });
  y += 3.2;
  doc.setDrawColor(30, 58, 138); doc.setLineWidth(0.7);
  doc.line(M, y, pageW - M, y);
  y += 4.5;

  const drawHdr = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(M, y, usableW, 7.5, 'F');
    doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.25);
    doc.rect(M, y, usableW, 7.5, 'S');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    headers.forEach((h, i) => {
      const isR = !!numFlags[i];
      const tx = isR ? (M + (i + 1) * colW - 1.8) : (M + i * colW + 1.8);
      doc.text(clean(h).slice(0, 20), tx, y + 5.0, { align: isR ? 'right' : 'left' });
    });
    doc.setFont('helvetica', 'normal');
    y += 7.5;
  };
  drawHdr();

  const colTotals = colKeys.map(() => 0);
  doc.setFontSize(7.4);
  body.forEach((row, ri) => {
    if (y > pageH - 18) { doc.addPage(); y = 14; drawHdr(); }
    if (ri % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(M, y, usableW, 6.2, 'F');
    }
    row.forEach((rawVal, i) => {
      const nf = numFlags[i];
      const numVal = Number(rawVal);
      let txt = '';
      if (nf === 'money' && rawVal !== '' && rawVal != null && Number.isFinite(numVal)) {
        colTotals[i] += numVal;
        txt = fmtMoney(numVal);
      } else {
        txt = clean(rawVal);
      }
      const isR = !!nf;
      const tx = isR ? (M + (i + 1) * colW - 1.8) : (M + i * colW + 1.8);
      doc.setTextColor(15, 23, 42);
      doc.text(txt.slice(0, 26), tx, y + 4.3, { align: isR ? 'right' : 'left' });
    });
    y += 6.2;
  });

  // Totals row if any money columns exist
  if (numFlags.some(f => f === 'money')) {
    if (y > pageH - 20) { doc.addPage(); y = 14; }
    doc.setDrawColor(15, 23, 42); doc.setLineWidth(0.35);
    doc.line(M, y, pageW - M, y);
    doc.setFillColor(241, 245, 249);
    doc.rect(M, y, usableW, 7.2, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.6); doc.setTextColor(15, 23, 42);
    doc.text('Total', M + 1.8, y + 4.9);
    numFlags.forEach((nf, i) => {
      if (nf === 'money') {
        doc.text(`Rs. ${fmtMoney(colTotals[i])}`, M + (i + 1) * colW - 1.8, y + 4.9, { align: 'right' });
      }
    });
    y += 7.2;
    doc.line(M, y, pageW - M, y);
  }

  const totalPages = doc.getNumberOfPages();
  const genTs = new Date().toLocaleString('en-IN');
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225); doc.setLineWidth(0.22);
    doc.line(M, pageH - 12, pageW - M, pageH - 12);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(6.4); doc.setTextColor(100, 116, 139);
    doc.text(`Computer-generated Report · SD Dynamics v2.5.15 · Generated ${genTs}`, M, pageH - 8.5);
    doc.setFont('helvetica', 'bold'); doc.setTextColor(15, 23, 42);
    doc.text(`Page ${p} of ${totalPages}`, pageW - M, pageH - 8.5, { align: 'right' });
  }

  const outName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(outName);
}
