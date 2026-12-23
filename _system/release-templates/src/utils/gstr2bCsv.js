/**
 * Parse flexible GSTR-2B / GSTR-2A / IMS CSV into normalized rows for reconciliation.
 * Handles GST portal banner lines, merged two-row headers, spaces in column names,
 * full names ("Integrated Tax", "Central Tax", "State/UT Tax"), and skips `-Total` rows.
 */
function splitCsvLine(line) {
  const cols = [];
  let cur = '', inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { inQ = !inQ; continue; }
    if (c === ',' && !inQ) { cols.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  cols.push(cur.trim());
  return cols;
}

function num(v) {
  return parseFloat(String(v || '0').replace(/[^0-9.-]/g, '')) || 0;
}

export function isBinarySpreadsheet(text) {
  const sample = String(text || '').slice(0, 512);
  if (sample.startsWith('PK\x03\x04') || sample.startsWith('\xD0\xCF\x11\xE0')) return true;
  let nulls = 0;
  for (let i = 0; i < sample.length; i++) if (sample.charCodeAt(i) === 0) nulls++;
  return nulls > 4;
}

export function parseGstr2bCsv(text) {
  if (isBinarySpreadsheet(text)) return [];
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];

  // Auto-detect header row across first 25 lines (handles IMS 2-line banners & GSTR-2A 5-6 line headers)
  let hdrIdx = -1;
  let headers = [];
  for (let i = 0; i < Math.min(lines.length, 25); i++) {
    const cols = splitCsvLine(lines[i]).map((h) => h.replace(/"/g, '').toLowerCase().trim());
    const hasGstin = cols.some((h) => h.includes('gstin') || h.includes('ctin'));
    const hasInv = cols.some((h) => /invoice\s*(no|num|number)|document\s*(no|num|number)|note\s*(no|num|number)|inum/.test(h));
    if (hasGstin && hasInv) {
      hdrIdx = i;
      headers = cols;
      break;
    }
    // GSTR-2A merged header case: row i has "gstin" and row i+1 has "invoice number" / "integrated tax"
    if (hasGstin && i + 1 < lines.length) {
      const nextCols = splitCsvLine(lines[i + 1]).map((h) => h.replace(/"/g, '').toLowerCase().trim());
      if (nextCols.some((h) => /invoice\s*(no|num|number)|integrated\s*tax/.test(h))) {
        const width = Math.max(cols.length, nextCols.length);
        headers = Array.from({ length: width }, (_, k) => [cols[k] || '', nextCols[k] || ''].filter(Boolean).join(' ').trim());
        hdrIdx = i + 1;
        break;
      }
    }
  }
  if (hdrIdx < 0) return [];

  const findCol = (...names) => {
    for (const n of names) {
      const i = headers.findIndex((h) => h.includes(n));
      if (i >= 0) return i;
    }
    return -1;
  };
  const iGstin = findCol('gstin', 'ctin');
  const iName = findCol('trade/legal name', 'trade name', 'legal name', 'supplier', 'name');
  const iInv = findCol('invoice number', 'invoice no', 'document number', 'note number', 'inum', 'inv');
  const iDate = findCol('invoice date', 'document date', 'note date', 'idt', 'date');
  const iTaxable = findCol('taxable value', 'taxable', 'txval');
  const iIgst = findCol('integrated tax', 'igst');
  const iCgst = findCol('central tax', 'cgst');
  const iSgst = findCol('state/ut tax', 'state tax', 'ut tax', 'sgst');
  const iCess = findCol('cess');
  const iTotal = findCol('invoice value', 'document value', 'note value', 'total', 'invoice amount', 'val');
  const iStatus = findCol('status');
  const iFiling = findCol('source filing status', 'filing status');

  const rows = [];
  for (let li = hdrIdx + 1; li < lines.length; li++) {
    const cols = splitCsvLine(lines[li]);
    const gstin = (iGstin >= 0 ? cols[iGstin] : '').replace(/\s/g, '').toUpperCase();
    const invNo = (iInv >= 0 ? cols[iInv] : '').trim();
    if (!gstin && !invNo) continue;
    // Skip GST portal GSTR-2A subtotal rows ("...-Total") to avoid double-counting ITC
    if (/-total$/i.test(invNo) || /^total$/i.test(gstin)) continue;
    if (!/^[0-9A-Z]{15}$/.test(gstin) && !invNo) continue;
    const taxable = num(iTaxable >= 0 ? cols[iTaxable] : 0);
    const igst = num(iIgst >= 0 ? cols[iIgst] : 0);
    const cgst = num(iCgst >= 0 ? cols[iCgst] : 0);
    const sgst = num(iSgst >= 0 ? cols[iSgst] : 0);
    const cess = num(iCess >= 0 ? cols[iCess] : 0);
    let val = num(iTotal >= 0 ? cols[iTotal] : 0);
    if (!val) val = taxable + igst + cgst + sgst + cess;
    rows.push({
      gstin,
      name: iName >= 0 ? cols[iName] : '',
      invNo,
      date: iDate >= 0 ? cols[iDate] : '',
      taxable,
      igst,
      cgst,
      sgst,
      cess,
      val,
      imsStatus: iStatus >= 0 ? cols[iStatus] : '',
      filingStatus: iFiling >= 0 ? cols[iFiling] : '',
    });
  }
  return rows;
}

/** Convert flat CSV rows → structure expected by GSTReturns buildReconciliation */
export function csvRowsTo2bData(rows) {
  const by = Object.create(null);
  for (const r of rows || []) {
    const ctin = String(r.gstin || '').toUpperCase();
    if (!by[ctin]) by[ctin] = { ctin, trdnm: r.name || '', inv: [] };
    by[ctin].inv.push({
      inum: r.invNo,
      idt: r.date,
      val: r.val,
      items: [{ txval: r.taxable, igst: r.igst, cgst: r.cgst, sgst: r.sgst, cess: r.cess || 0 }],
    });
  }
  return { b2b: Object.values(by) };
}
