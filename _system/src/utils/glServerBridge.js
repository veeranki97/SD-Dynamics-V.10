/**
 * Server-side GL bridge (Phase C–D).
 * Call from server.js after DATA_DIR / readJSON / writeJSON exist.
 *
 * Usage (add near top after path helpers):
 *   import { createServerGlContext, ensureCoaOnBoot, registerGlMetaRoutes,
 *            afterTaxInvoiceSaved, afterReceiptSaved, afterExpenseSaved,
 *            afterPurchaseSaved } from './src/utils/glServerBridge.js';
 *
 *   const glCtx = createServerGlContext({ DATA_DIR, readJSON, writeJSON, readAllFromDir, META_PATH, safeFileName, path, fs });
 *   ensureCoaOnBoot(glCtx);
 *   registerGlMetaRoutes(app, glCtx);
 *
 * After successful tax invoice write:
 *   afterTaxInvoiceSaved(glCtx, bill);
 * After receipt:
 *   afterReceiptSaved(glCtx, receipt, bill);
 *
 * Default: meta.useGlEngine false → all after* are no-ops.
 */

import path from 'path';
import { ensureCoaSeeded, ensureMissingSystemAccounts, COA_SEED } from './coaSeed.js';
import { createGlEngine } from './glPosting.js';
import {
  linesTaxInvoice,
  linesCreditNote,
  linesReceipt,
  linesPiToTiAdvance,
  linesExpense,
  linesPurchase,
  linesVendorPayment,
} from './glRecipes.js';

export function createServerGlContext(io) {
  const {
    DATA_DIR,
    readJSON,
    writeJSON,
    readAllFromDir,
    META_PATH,
    safeFileName,
    path: pathMod,
    fs,
  } = io;

  function getMeta() {
    return readJSON(META_PATH, {}) || {};
  }

  function listAccounts() {
    return readAllFromDir('accounts') || [];
  }

  function listJournals() {
    return readAllFromDir('journals') || [];
  }

  function saveJournal(j) {
    const dir = pathMod.join(DATA_DIR, 'journals');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const id = j.id || ('jnl_' + Date.now().toString(36));
    j.id = id;
    try {
      const activeProf = readJSON(pathMod.join(DATA_DIR, 'profile.json'), {}) || {};
      const pid = String(activeProf.id || activeProf.profileId || '').trim();
      const pgst = String(activeProf.gstin || '').trim().toUpperCase().replace(/\s+/g, '');
      const pname = String(activeProf.businessName || '').trim();
      if (!j.profileId && pid) j.profileId = pid;
      if (!j.profileGstin && pgst) j.profileGstin = pgst;
      if (!j.ownerGstin && pgst) j.ownerGstin = pgst;
      if (!j.ownerName && pname) j.ownerName = pname;
    } catch { /* ignore */ }
    writeJSON(pathMod.join(dir, safeFileName(id) + '.json'), j);
  }

  function upsertAccount(row) {
    const dir = pathMod.join(DATA_DIR, 'accounts');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    writeJSON(pathMod.join(dir, safeFileName(row.id) + '.json'), row);
  }

  const engine = createGlEngine({
    getMeta,
    listJournals,
    saveJournal,
    listAccounts,
    freezeDays: undefined, // read from meta inside assert
  });

  return {
    getMeta,
    listAccounts,
    listJournals,
    saveJournal,
    upsertAccount,
    engine,
    DATA_DIR,
    readJSON,
    writeJSON,
    META_PATH,
    path: pathMod,
    fs,
    safeFileName,
  };
}

export function ensureCoaOnBoot(ctx) {
  try {
    const result = ensureCoaSeeded({
      listAccounts: ctx.listAccounts,
      upsertAccount: ctx.upsertAccount,
    });
    try {
      ensureMissingSystemAccounts({
        listAccounts: ctx.listAccounts,
        upsertAccount: ctx.upsertAccount,
      });
    } catch (e2) { console.warn('[gl] ensureMissingSystemAccounts', e2.message); }
    if (result.seeded) console.log('[gl] CoA seeded', result.count, 'accounts');
    else console.log('[gl] CoA present', result.count, 'accounts');
  } catch (e) {
    console.warn('[gl] CoA seed skipped:', e.message);
  }
}

/** Replace empty/legacy minimal seed with full COA_SEED if only old seed ids exist and user opts in */
export function migrateLegacyCoaIfEmptyish(ctx) {
  const list = ctx.listAccounts();
  if (list.length >= 20) return;
  // If only the old short seed, do not wipe — additive: add missing codes
  const codes = new Set(list.map((a) => a.code).filter(Boolean));
  const now = new Date().toISOString();
  for (const row of COA_SEED) {
    if (list.some((a) => a.id === row.id || a.code === row.code)) continue;
    if (codes.has(row.code)) continue;
    ctx.upsertAccount({ ...row, isActive: true, companyId: 'default', updatedAt: now, createdAt: now });
  }
}

export function registerGlMetaRoutes(app, ctx) {
  app.get('/api/meta/useGlEngine', (req, res) => {
    try {
      const meta = ctx.getMeta();
      res.json({ value: meta.useGlEngine === true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/meta/useGlEngine', (req, res) => {
    try {
      const meta = ctx.getMeta();
      const on = req.body?.value === true || req.body?.value === 'true' || req.body?.value === 1;
      meta.useGlEngine = on;
      ctx.writeJSON(ctx.META_PATH, meta);
      res.json({ ok: true, value: on });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/meta/glMap', (req, res) => {
    try {
      const meta = ctx.getMeta();
      res.json({ value: meta.glMap || {} });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/meta/glMap', (req, res) => {
    try {
      const meta = ctx.getMeta();
      meta.glMap = { ...(meta.glMap || {}), ...(req.body?.value || req.body || {}) };
      ctx.writeJSON(ctx.META_PATH, meta);
      res.json({ ok: true, value: meta.glMap });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  });

  /** Manual post through engine (Books journal entry) */
  app.post('/api/gl/post', (req, res) => {
    try {
      if (!ctx.engine.engineEnabled()) {
        return res.status(400).json({ error: 'engine_off', message: 'Set meta.useGlEngine true first' });
      }
      const result = ctx.engine.postDocument(req.body || {});
      res.json(result);
    } catch (e) {
      const code = e.code || 'gl_error';
      res.status(400).json({ error: code, message: e.message });
    }
  });
}

function safePost(ctx, payload) {
  try {
    if (!ctx.engine.engineEnabled()) return { skipped: true };
    return ctx.engine.postDocument(payload);
  } catch (e) {
    console.warn('[gl] post failed', payload?.sourceType, e.message);
    return { ok: false, error: e.message, code: e.code };
  }
}

export function afterTaxInvoiceSaved(ctx, bill) {
  const meta = ctx.getMeta();
  const type = String(bill.invoiceType || bill.type || (bill.data && bill.data.invoiceType) || '').toLowerCase();
  if (type.includes('quotation') || type.includes('proforma') || type.includes('challan') || type.includes('delivery')) {
    return { skipped: true, reason: 'non_revenue_doc' };
  }
  if (bill.status === 'cancelled' || bill.cancelled) return { skipped: true, reason: 'cancelled' };
  const sourceId = String(bill.id || '').trim();
  if (!sourceId) return { skipped: true, reason: 'no_bill_id' };

  const invNoStr = String(bill.invoiceNumber || '');
  const isCreditNote = /credit[-_ ]?note/.test(type) || invNoStr.toUpperCase().startsWith('CN/');
  const isDebitNote = /debit[-_ ]?note/.test(type) || invNoStr.toUpperCase().startsWith('DN/');

  // Historical CN wrongly posted as tax_invoice — reverse before reclass
  if (isCreditNote && ctx && ctx.engine && typeof ctx.engine.reverseJournal === 'function' && ctx.listJournals) {
    try {
      const journals = ctx.listJournals() || [];
      for (const j of journals) {
        if (!j || j.isReversed || j.IsReversed || j.isReversal || j.reversesId) continue;
        if (String(j.sourceId) !== sourceId) continue;
        if (String(j.sourceType || '') === 'tax_invoice') {
          try {
            ctx.engine.reverseJournal(j, 'CN reclass from tax_invoice ' + (invNoStr || sourceId));
          } catch (e) {
            console.warn('[gl] CN reverse prior tax_invoice', e.message);
          }
        }
      }
    } catch (e) {
      console.warn('[gl] CN prior cleanup', e.message);
    }
  }

  let lines;
  let sourceType = 'tax_invoice';
  let labelPrefix = 'Tax invoice';
  if (isCreditNote) {
    lines = linesCreditNote(bill, meta);
    sourceType = 'credit_note';
    labelPrefix = 'Credit note';
  } else if (isDebitNote) {
    lines = linesTaxInvoice(bill, meta);
    sourceType = 'debit_note';
    labelPrefix = 'Debit note';
  } else {
    lines = linesTaxInvoice(bill, meta);
  }
  if (!lines) return { skipped: true };

  const invNo = bill.invoiceNumber || bill.id;
  const party = bill.clientName || (bill.data && bill.data.client && bill.data.client.name) || '';
  const d = bill.data || {};
  const det = d.details || {};
  const woId = bill.workOrderId || d.workOrderId || det.workOrderId || null;
  const woNo = det.workOrderNo || d.workOrderNo || bill.woNumber || bill.workOrderNo || null;
  const wo = woId || woNo || null;
  const site = bill.site || d.site || det.site || null;
  const against = det.originalInvoiceNumber || det.originalInvoiceRef || det.againstInvoice || bill.againstInvoice || '';
  const narrExtra = against ? (' vs ' + against) : '';
  return safePost(ctx, {
    sourceType: sourceType,
    sourceId: sourceId,
    refId: invNo,
    refLabel: invNo,
    date: bill.invoiceDate || det.invoiceDate || new Date().toISOString().slice(0, 10),
    narration: labelPrefix + ' ' + invNo + narrExtra + (party ? ' — ' + party : '') + (woNo ? ' · WO ' + woNo : ''),
    workOrderId: wo,
    woNumber: woNo || null,
    workOrderNo: woNo || null,
    site: site,
    costCenterId: bill.costCenterId || d.costCenterId || null,
    party: party || null,
    againstInvoice: against || null,
    lines: lines,
  });
}

export function afterReceiptSaved(ctx, receipt, bill) {
  const meta = ctx.getMeta();
  const lines = linesReceipt({
    ...receipt,
    clientName: receipt.clientName || bill?.clientName,
    invoiceType: bill?.invoiceType || bill?.data?.invoiceType || receipt.invoiceType,
    againstDocType: bill?.invoiceType || receipt.againstDocType,
  }, meta);
  if (!lines) return { skipped: true };
  // Prefer internal id as sourceId (stable); human number in narration/ref
  const sourceId = String(receipt.id || receipt.paymentId || '').trim();
  if (!sourceId) return { skipped: true, reason: 'no_receipt_id' };
  const recNo = receipt.receiptNumber || receipt.receiptNo || sourceId;
  const invNo = bill?.invoiceNumber || receipt.invoiceNumber || receipt.againstInvoice || '';
  const party = receipt.clientName || bill?.clientName || receipt.party || '';
  const narr =
    'Receipt ' +
    recNo +
    (invNo ? ' against ' + invNo : '') +
    (party ? ' — ' + party : '');
  const wo =
    receipt.workOrderId ||
    bill?.workOrderId ||
    bill?.data?.workOrderId ||
    bill?.data?.details?.workOrderId ||
    null;
  // Ensure receipt lines inherit WO when bill has it
  const linesWithWo = (lines || []).map((l) => ({
    ...l,
    workOrderId: l.workOrderId || wo || null,
    site: l.site || bill?.site || receipt.site || null,
  }));
  return safePost(ctx, {
    sourceType: 'receipt',
    sourceId: sourceId,
    refId: recNo,
    refLabel: recNo,
    date: receipt.date || receipt.paymentDate || new Date().toISOString().slice(0, 10),
    narration: narr,
    workOrderId: wo,
    site: bill?.site || receipt.site || null,
    party: party || null,
    lines: linesWithWo,
  });
}

export function afterPiToTiAdvance(ctx, amount, party, sourceId, date) {
  const meta = ctx.getMeta();
  const lines = linesPiToTiAdvance(amount, party, meta);
  if (!lines) return { skipped: true };
  return safePost(ctx, {
    sourceType: 'pi_to_ti_advance',
    sourceId: sourceId || ('pi_ti_' + Date.now()),
    date: date || new Date().toISOString().slice(0, 10),
    narration: 'Advance apply PI to TI' + (party ? (' — ' + party) : ''),
    lines,
  });
}

export function afterExpenseSaved(ctx, exp) {
  const meta = ctx.getMeta();
  const lines = linesExpense(exp, meta);
  if (!lines) return { skipped: true };
  const expLabel = exp.expenseNumber || exp.voucherNo || exp.voucherNumber || exp.id;
  return safePost(ctx, {
    sourceType: 'expense',
    sourceId: exp.id,
    refId: expLabel,
    refLabel: expLabel,
    date: exp.date || exp.expenseDate || new Date().toISOString().slice(0, 10),
    narration: 'Expense ' + expLabel + (exp.category ? ' — ' + exp.category : ''),
    workOrderId: exp.workOrderId || exp.woNumber || null,
    site: exp.site || null,
    costCenterId: exp.costCenterId || null,
    lines,
  });
}

export function afterPurchaseSaved(ctx, purch) {
  const meta = ctx.getMeta();
  const lines = linesPurchase(purch, meta);
  if (!lines) return { skipped: true };
  const purLabel =
    purch.purchaseNumber ||
    purch.voucherNo ||
    purch.billNumber ||
    purch.invoiceNumber ||
    purch.id;
  const woId = purch.workOrderId || purch.woNumber || purch.workOrderNo || null;
  const woNo = purch.woNumber || purch.workOrderNo || null;
  const site = purch.site || null;
  const costCenterId = purch.costCenterId || null;
  const party = purch.supplierName || purch.vendorName || null;
  const taggedLines = (lines || []).map((l) => ({
    ...l,
    workOrderId: l.workOrderId || woId || null,
    site: l.site || site || null,
    costCenterId: l.costCenterId || costCenterId || null,
  }));
  return safePost(ctx, {
    sourceType: 'purchase',
    sourceId: purch.id || purch.billNumber,
    refId: purLabel,
    refLabel: purLabel,
    date: purch.date || purch.billDate || new Date().toISOString().slice(0, 10),
    narration:
      'Purchase ' +
      purLabel +
      (purch.invoiceNumber && purLabel !== purch.invoiceNumber
        ? ' (sup. inv ' + purch.invoiceNumber + ')'
        : ''),
    workOrderId: woId,
    woNumber: woNo,
    site,
    costCenterId,
    party,
    lines: taggedLines,
  });
}

export function afterVendorPayment(ctx, pay) {
  const meta = ctx.getMeta();
  const lines = linesVendorPayment(pay, meta);
  if (!lines) return { skipped: true };
  return safePost(ctx, {
    sourceType: 'vendor_payment',
    sourceId: pay.id || pay.receiptNo,
    date: pay.date || new Date().toISOString().slice(0, 10),
    narration: 'Vendor payment ' + (pay.vendorName || ''),
    lines,
  });
}


/**
 * On bill delete/cancel: reverse active tax_invoice GL posts for this bill id.
 * Prefer engine reverse over moving journal files to trash.
 */
export function afterBillDeleted(ctx, billId, reason = 'bill deleted') {
  try {
    if (!ctx || !ctx.engine || typeof ctx.engine.engineEnabled !== 'function' || !ctx.engine.engineEnabled()) {
      return { skipped: true, reason: 'engine_off' };
    }
    const sid = String(billId || '').trim();
    if (!sid) return { skipped: true, reason: 'no_id' };
    const journals = (ctx.listJournals && ctx.listJournals()) || [];
    const salesTypes = /^(tax_invoice|credit_note|debit_note|sale|sales)$/i;
    const isActive = function (j) {
      return j &&
        !j.isReversed && !j.IsReversed && !j.reversed &&
        !j.isReversal && !j.reversesId && !j.reversedBy;
    };
    const targets = journals.filter(function (j) {
      if (!isActive(j)) return false;
      const st = String(j.sourceType || j.type || '');
      if (st.toLowerCase() === 'pi_to_ti_advance') {
        return String(j.sourceId || '') === (sid + '_adv') || String(j.sourceId || '') === sid;
      }
      if (!salesTypes.test(st)) {
        // legacy free-text sales journals
        if (!st.match(/tax|invoice|sale/i)) return false;
      }
      return String(j.sourceId) === sid ||
        String(j.refId) === sid ||
        String(j.refLabel || '') === sid ||
        (j.narration && String(j.narration).indexOf(sid) >= 0);
    });
    if (!targets.length) return { skipped: true, reason: 'no_journal' };
    if (typeof ctx.engine.reverseJournal !== 'function') {
      console.warn('[gl] reverseJournal not exposed on engine');
      return { ok: false, error: 'reverseJournal missing' };
    }
    var n = 0;
    var seen = {};
    for (var i = 0; i < targets.length; i++) {
      var j = targets[i];
      if (!j || !j.id || seen[j.id]) continue;
      seen[j.id] = true;
      try {
        ctx.engine.reverseJournal(j, reason);
        n++;
      } catch (e) {
        console.warn('[gl] reverse', e.message);
        return { ok: false, error: e.message, reversed: n };
      }
    }
    return { ok: true, reversed: n };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * On receipt delete: reverse active receipt GL posts matching receipt id or number.
 */
export function afterReceiptDeleted(ctx, receiptOrId, reason = 'receipt deleted') {
  try {
    if (!ctx || !ctx.engine || typeof ctx.engine.engineEnabled !== 'function' || !ctx.engine.engineEnabled()) {
      return { skipped: true, reason: 'engine_off' };
    }
    const obj = receiptOrId && typeof receiptOrId === 'object' ? receiptOrId : null;
    const keys = [
      obj ? obj.id : receiptOrId,
      obj?.paymentId,
      obj?.receiptNumber,
      obj?.receiptNo,
    ].map((x) => String(x || '').trim()).filter(Boolean);
    if (!keys.length) return { skipped: true, reason: 'no_id' };
    const keySet = new Set(keys);
    const journals = (ctx.listJournals && ctx.listJournals()) || [];
    const isActive = (j) =>
      j && !j.isReversed && !j.IsReversed && !j.reversed && !j.isReversal && !j.reversesId && !j.reversedBy;
    const targets = journals.filter((j) => {
      if (!isActive(j)) return false;
      const st = String(j.sourceType || j.refType || j.type || '').toLowerCase();
      if (!/^(receipt|payment|advance)$/i.test(st)) return false;
      return keySet.has(String(j.sourceId || '').trim()) ||
        keySet.has(String(j.refId || '').trim()) ||
        keySet.has(String(j.refLabel || '').trim()) ||
        keySet.has(String(j.receiptNumber || '').trim()) ||
        keySet.has(String(j.receiptNo || '').trim());
    });
    if (!targets.length) return { skipped: true, reason: 'no_journal' };
    if (typeof ctx.engine.reverseJournal !== 'function') {
      return { ok: false, error: 'reverseJournal missing' };
    }
    let n = 0;
    const seen = new Set();
    for (const j of targets) {
      if (!j || !j.id || seen.has(j.id)) continue;
      seen.add(j.id);
      ctx.engine.reverseJournal(j, reason);
      n++;
    }
    return { ok: true, reversed: n };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

