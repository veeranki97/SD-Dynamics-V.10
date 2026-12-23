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
 */
export async function downloadTablePdf(title, rows, columns, filename = 'report.pdf') {
  if (!rows?.length) return;
  const { jsPDF } = await import('jspdf');
  const isObjCols = columns && columns[0] && typeof columns[0] === 'object';
  const cols = columns || Object.keys(rows[0] || {});
  const headers = isObjCols ? cols.map(c => String(c.label || c.key)) : cols.map(String);
  const body = rows.map(r => (isObjCols
    ? cols.map(c => String((c.get ? c.get(r) : r[c.key]) ?? ''))
    : cols.map(c => String(typeof c === 'function' ? '' : (r[c] ?? '')))));

  const landscape = headers.length > 6;
  const doc = new jsPDF({ orientation: landscape ? 'landscape' : 'portrait', unit: 'mm', format: 'a4' });
  const pageW = landscape ? 297 : 210;
  const pageH = landscape ? 210 : 297;
  const M = 10;
  const colW = (pageW - M * 2) / Math.max(1, headers.length);
  const clean = (s) => String(s ?? '').replace(/₹/g, 'Rs. ').replace(/[^\x20-\x7E]/g, ' ');

  let y = M + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(clean(title), M, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Generated ${new Date().toLocaleString('en-IN')}`, pageW - M, y, { align: 'right' });
  y += 6;

  const drawHdr = () => {
    doc.setFillColor(30, 64, 175);
    doc.rect(M, y, pageW - M * 2, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    headers.forEach((h, i) => doc.text(clean(h).slice(0, 18), M + i * colW + 1.5, y + 4.8));
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'normal');
    y += 7;
  };
  drawHdr();

  doc.setFontSize(7);
  body.forEach((row, ri) => {
    if (y > pageH - 14) { doc.addPage(); y = M + 4; drawHdr(); }
    if (ri % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(M, y, pageW - M * 2, 6, 'F');
    }
    row.forEach((cell, i) => doc.text(clean(cell).slice(0, 22), M + i * colW + 1.5, y + 4.2));
    y += 6;
  });

  const outName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(outName);
}
