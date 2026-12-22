// Native Excel (.xls / .xlsx) + CSV importer for Bank Statements & GST Portal exports (GSTR-2A / 2B / IMS).
// Uses SheetJS (xlsx) locally in browser/Node with zero network calls.
import * as XLSX from 'xlsx';

function cleanNum(v) {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const s = String(v ?? '').replace(/[^\d.-]/g, '');
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

function formatExcelDate(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    // Excel serial date -> YYYY-MM-DD (prefer SSF when available, fallback to UTC 1899-12-30 epoch)
    const d = XLSX.SSF?.parse_date_code?.(v);
    if (d && d.y && d.m && d.d) {
      return `${String(d.y).padStart(4, '0')}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
    }
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toISOString().slice(0, 10);
    }
  }
  const s = String(v).trim();
  // Convert DD/MM/YYYY or DD-MM-YYYY -> YYYY-MM-DD when unambiguous
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return s;
}

export function extractBankReference(narration) {
  const s = String(narration || '');
  const m = s.match(/\b(?:UTR|IMPS|NEFT|RTGS|UPI|CHQ|REF)[\s:/-]*([A-Z0-9]{6,22})\b/i)
    || s.match(/\b([A-Z]{4}R[0-9]{10,16}|[0-9]{12,18})\b/);
  return m ? (m[1] || m[0]).toUpperCase() : '';
}

function matrixFromBuffer(buf, sheetNameFilter = null) {
  const wb = XLSX.read(buf, { type: 'array', cellDates: false });
  const sheetNames = sheetNameFilter
    ? wb.SheetNames.filter(sheetNameFilter)
    : [wb.SheetNames[0]];
  return sheetNames.map((name) => ({
    name,
    rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true }),
  }));
}

function isBinaryBuf(file, u8) {
  const name = String(file?.name || '').toLowerCase();
  if (/\.(xls|xlsx|xlsm|xlsb|ods)$/i.test(name)) return true;
  if (!u8 || u8.length < 4) return false;
  if (u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0) return true;
  if (u8[0] === 0x50 && u8[1] === 0x4B && u8[2] === 0x03 && u8[3] === 0x04) return true;
  return false;
}

/**
 * Parse ANY bank statement (.xls, .xlsx, .csv — ICICI, HDFC, SBI, Axis, Kotak, etc.).
 * Automatically skips metadata/banner rows above the real transaction header.
 */
export async function parseBankStatementFile(file) {
  const ab = await file.arrayBuffer();
  const u8 = new Uint8Array(ab);
  let rows = [];
  if (isBinaryBuf(file, u8)) {
    const sheets = matrixFromBuffer(u8);
    rows = sheets[0]?.rows || [];
  } else {
    const text = new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '');
    const wb = XLSX.read(text, { type: 'string', raw: true });
    rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '', raw: true });
  }
  if (!rows.length) return [];

  let hdrIdx = -1;
  let headers = [];
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cols = (rows[i] || []).map((c) => String(c ?? '').toLowerCase().replace(/\s+/g, ' ').trim());
    const hasDate = cols.some((h) => /\bdate\b|txn\s*dt|value\s*dt|transaction\s*date/.test(h));
    const hasAmt = cols.some((h) => /debit|credit|withdrawal|deposit|amount|\bamt\b|\bdr\b|\bcr\b/.test(h));
    if (hasDate && hasAmt && cols.filter(Boolean).length >= 3) {
      hdrIdx = i;
      headers = cols;
      break;
    }
  }
  if (hdrIdx < 0) return [];

  const find = (re) => headers.findIndex((h) => re.test(h));
  const di = find(/transaction\s*date|txn\s*date|value\s*date|\bdate\b/);
  const ni = find(/transaction\s*remarks|narration|description|particular|remarks/);
  const refI = find(/cheque|chq|ref\s*no|utr|instrument/);
  const debitI = find(/withdrawal|debit|\bdr\b/);
  const creditI = find(/deposit|credit|\bcr\b/);
  const amtI = find(/amount|\bamt\b/);
  const drCrI = find(/cr\/dr|dr\/cr|type/);
  const balI = find(/balance/);

  const out = [];
  for (let i = hdrIdx + 1; i < rows.length; i++) {
    const r = rows[i] || [];
    if (r.length < 2) continue;
    const rawDate = r[di >= 0 ? di : 0];
    const dateStr = formatExcelDate(rawDate);
    if (!dateStr || !/\d/.test(dateStr)) continue;
    const narration = String(r[ni >= 0 ? ni : 1] ?? '').trim();
    // Skip obvious footer/summary lines
    if (/^(closing|opening|total|grand total|statement summary)/i.test(narration)) continue;
    let debit = 0;
    let credit = 0;
    if (debitI >= 0 || creditI >= 0) {
      debit = debitI >= 0 ? Math.abs(cleanNum(r[debitI])) : 0;
      credit = creditI >= 0 ? Math.abs(cleanNum(r[creditI])) : 0;
    } else if (amtI >= 0) {
      const a = cleanNum(r[amtI]);
      const flag = drCrI >= 0 ? String(r[drCrI] || '').trim().toUpperCase() : '';
      if (flag.startsWith('DR') || a < 0) debit = Math.abs(a);
      else credit = Math.abs(a);
    }
    if (debit < 0.005 && credit < 0.005) continue;
    const rawRef = refI >= 0 ? String(r[refI] ?? '').trim() : '';
    const refNo = rawRef && rawRef !== '-' ? rawRef : extractBankReference(narration);
    const balance = balI >= 0 ? cleanNum(r[balI]) : null;
    out.push({
      id: 'bf_' + i + '_' + (refNo || dateStr).replace(/[^a-zA-Z0-9]/g, '').slice(0, 12),
      date: dateStr,
      narration,
      refNo,
      debit: Math.round(debit * 100) / 100,
      credit: Math.round(credit * 100) / 100,
      balance,
      matched: null,
    });
  }
  return out;
}

/**
 * Parse ANY GST Portal GSTR-2A / GSTR-2B / IMS file (.xlsx, .xls, or .csv).
 * Reads B2B & CDNR sheets in multi-sheet Excel workbooks, merges 2-row headers,
 * skips `-Total` subtotal rows, and returns normalized invoice rows.
 */
export async function parseGstPortalSpreadsheet(file) {
  const ab = await file.arrayBuffer();
  const u8 = new Uint8Array(ab);
  let sheets = [];
  if (isBinaryBuf(file, u8)) {
    sheets = matrixFromBuffer(u8, (name) => /^(b2b|b2ba|cdnr|cdnra|sheet1)/i.test(String(name).trim()));
    if (!sheets.length) sheets = matrixFromBuffer(u8);
  } else {
    const text = new TextDecoder('utf-8').decode(u8).replace(/^\uFEFF/, '');
    const wb = XLSX.read(text, { type: 'string', raw: true });
    sheets = wb.SheetNames.map((name) => ({
      name,
      rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '', raw: true }),
    }));
  }

  const out = [];
  for (const sheet of sheets) {
    const rows = sheet.rows || [];
    if (rows.length < 2) continue;
    const isCdnr = /^cdnr/i.test(sheet.name);

    let hdrIdx = -1;
    let headers = [];
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const cols = (rows[i] || []).map((c) => String(c ?? '').toLowerCase().replace(/\s+/g, ' ').trim());
      const hasGstin = cols.some((h) => h.includes('gstin') || h.includes('ctin'));
      const hasInv = cols.some((h) => /invoice\s*(no|num|number)|document\s*(no|num|number)|note\s*(no|num|number)|inum/.test(h));
      if (hasGstin && hasInv) {
        hdrIdx = i;
        headers = cols;
        break;
      }
      if (hasGstin && i + 1 < rows.length) {
        const nextCols = (rows[i + 1] || []).map((c) => String(c ?? '').toLowerCase().replace(/\s+/g, ' ').trim());
        if (nextCols.some((h) => /invoice\s*(no|num|number)|note\s*(no|num|number)|integrated\s*tax/.test(h))) {
          const width = Math.max(cols.length, nextCols.length);
          headers = Array.from({ length: width }, (_, k) => [cols[k] || '', nextCols[k] || ''].filter(Boolean).join(' ').trim());
          hdrIdx = i + 1;
          break;
        }
      }
    }
    if (hdrIdx < 0) continue;

    const findCol = (...names) => {
      for (const n of names) {
        const i = headers.findIndex((h) => h.includes(n));
        if (i >= 0) return i;
      }
      return -1;
    };
    const iGstin = findCol('gstin', 'ctin');
    const iName = findCol('trade/legal name', 'trade name', 'legal name', 'supplier', 'name');
    const iDocType = findCol('note type', 'document type', 'invoice type');
    const iInv = findCol('invoice number', 'invoice no', 'note number', 'document number', 'inum', 'inv');
    const iDate = findCol('invoice date', 'note date', 'document date', 'idt', 'date');
    const iPos = findCol('place of supply', 'pos');
    const iRcm = findCol('reverse charge', 'rcm');
    const iRate = headers.findIndex((h) => /\brate\b/.test(h) && !/integrated/.test(h));
    const iTaxable = findCol('taxable value', 'taxable', 'txval');
    const iIgst = findCol('integrated tax', 'igst');
    const iCgst = findCol('central tax', 'cgst');
    const iSgst = findCol('state/ut tax', 'state tax', 'ut tax', 'sgst');
    const iCess = findCol('cess');
    const iTotal = findCol('invoice value', 'note value', 'document value', 'total', 'invoice amount', 'val');
    const iStatus = findCol('status');
    const iFiling = findCol('source filing status', 'gstr-1/iff', 'filing status');

    for (let li = hdrIdx + 1; li < rows.length; li++) {
      const cols = rows[li] || [];
      const gstin = String(iGstin >= 0 ? cols[iGstin] : '').replace(/\s/g, '').toUpperCase();
      const invNo = String(iInv >= 0 ? cols[iInv] : '').trim();
      if (!gstin && !invNo) continue;
      if (/-total$/i.test(invNo) || /^total$/i.test(gstin)) continue;
      if (!/^[0-9A-Z]{15}$/.test(gstin) && !invNo) continue;
      const docType = String(iDocType >= 0 ? cols[iDocType] : '').trim();
      const isCreditNote = isCdnr && /credit/i.test(docType);
      const sign = isCreditNote ? -1 : 1;
      const taxable = cleanNum(iTaxable >= 0 ? cols[iTaxable] : 0) * sign;
      const igst = cleanNum(iIgst >= 0 ? cols[iIgst] : 0) * sign;
      const cgst = cleanNum(iCgst >= 0 ? cols[iCgst] : 0) * sign;
      const sgst = cleanNum(iSgst >= 0 ? cols[iSgst] : 0) * sign;
      const cess = cleanNum(iCess >= 0 ? cols[iCess] : 0) * sign;
      let val = cleanNum(iTotal >= 0 ? cols[iTotal] : 0) * sign;
      if (!val) val = taxable + igst + cgst + sgst + cess;
      out.push({
        sheet: sheet.name,
        isCreditNote,
        docType: docType || (isCdnr ? 'Note' : 'Regular'),
        gstin,
        name: String(iName >= 0 ? cols[iName] : '').trim(),
        invNo,
        date: formatExcelDate(iDate >= 0 ? cols[iDate] : ''),
        placeOfSupply: String(iPos >= 0 ? cols[iPos] : '').trim(),
        reverseCharge: /^y/i.test(String(iRcm >= 0 ? cols[iRcm] : '').trim()),
        rate: cleanNum(iRate >= 0 ? cols[iRate] : 0),
        taxable: Math.round(taxable * 100) / 100,
        igst: Math.round(igst * 100) / 100,
        cgst: Math.round(cgst * 100) / 100,
        sgst: Math.round(sgst * 100) / 100,
        cess: Math.round(cess * 100) / 100,
        tax: Math.round((igst + cgst + sgst + cess) * 100) / 100,
        val: Math.round(val * 100) / 100,
        imsStatus: String(iStatus >= 0 ? cols[iStatus] : '').trim(),
        filingStatus: String(iFiling >= 0 ? cols[iFiling] : '').trim(),
      });
    }
  }
  return out;
}
