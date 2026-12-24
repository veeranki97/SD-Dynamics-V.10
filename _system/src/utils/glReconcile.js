/**
 * Read-only document ↔ journal reconciliation helpers.
 */
import { isActiveJournal } from './ledger';

function norm(s) {
  return String(s || '').trim().toLowerCase();
}

/**
 * @param {object[]} journals
 * @param {{ bills?: object[], expenses?: object[] }} docs
 */
export function reconcileDocumentsToJournals(journals, docs = {}) {
  const active = (journals || []).filter(isActiveJournal);
  const byRef = new Map();
  for (const j of active) {
    const types = [j.refType, j.sourceType].map(norm).filter(Boolean);
    const ids = [j.refId, j.sourceId, j.refLabel].map(norm).filter(Boolean);
    for (const tp of types) {
      for (const rid of ids) {
        const key = `${tp}::${rid}`;
        if (!byRef.has(key)) byRef.set(key, []);
        byRef.get(key).push(j);
      }
    }
  }

  const missingInvoiceJournals = [];
  for (const b of docs.bills || []) {
    if (b.is_deleted || b.deleted || b.isDeleted || String(b.status || '').toLowerCase() === 'cancelled' || String(b.status || '').toLowerCase() === 'converted') continue;
    const t = String(b.invoiceType || b.data?.invoiceType || '').toLowerCase();
    if (!(t.includes('tax') || t === 'invoice' || t.includes('debit') || t.includes('credit'))) continue;
    const ids = [b.id, b.invoiceNumber].filter(Boolean);
    const types = ['invoice', 'tax_invoice', 'credit_note', 'debit_note'];
    const found = ids.some((id) => types.some((tp) => byRef.has(`${tp}::${norm(id)}`)));
    if (!found) {
      missingInvoiceJournals.push({
        entityType: 'invoice',
        entityId: b.invoiceNumber || b.id,
        totalAmount: b.totalAmount,
        status: b.status,
      });
    }
  }

  const missingExpenseJournals = [];
  for (const e of docs.expenses || []) {
    const ids = [e.id, e.expenseNumber, e.voucherNo].filter(Boolean);
    const found = ids.some((id) => byRef.has(`expense::${norm(id)}`));
    if (!found) {
      missingExpenseJournals.push({
        entityType: 'expense',
        entityId: e.expenseNumber || e.voucherNo || e.id,
        amount: e.amount,
      });
    }
  }

  const known = new Set();
  for (const b of docs.bills || []) {
    if (b.id) known.add(norm(b.id));
    if (b.invoiceNumber) known.add(norm(b.invoiceNumber));
  }
  for (const e of docs.expenses || []) {
    if (e.id) known.add(norm(e.id));
    if (e.expenseNumber) known.add(norm(e.expenseNumber));
  }
  for (const r of docs.receipts || []) {
    if (r.id) known.add(norm(r.id));
    if (r.receiptNo) known.add(norm(r.receiptNo));
    if (r.receiptNumber) known.add(norm(r.receiptNumber));
    if (r.againstInvoice) known.add(norm(r.againstInvoice));
  }

  const orphanJournals = active
    .filter((j) => !j.isReversal && !j.reversesId)
    .filter((j) => ['invoice', 'tax_invoice', 'credit_note', 'debit_note', 'expense', 'payment', 'receipt'].includes(String(j.refType || j.sourceType || '')) && (j.refId || j.sourceId) && !known.has(norm(j.refId)) && !known.has(norm(j.sourceId)))
    .map((j) => ({ id: j.id, refType: j.refType || j.sourceType, refId: j.refId || j.sourceId, narration: j.narration }));

  return {
    missingInvoiceJournals,
    missingExpenseJournals,
    orphanJournals,
    summary: {
      missingInvoices: missingInvoiceJournals.length,
      missingExpenses: missingExpenseJournals.length,
      orphans: orphanJournals.length,
    },
  };
}
