import { useState, useMemo, useEffect } from 'react';
import { getAllBills, getAllExpenses, getAllPurchases, getAllReceipts, getAllClients, getProfile, saveBill, saveExpense, savePurchase, saveReceipt, saveJournal } from '../store';
import { formatCurrency } from '../utils';
import { parseBankStatementFile } from '../utils/excelImport';
import { toast } from './Toast';

function bankRulesKey(profile) {
  const scope = String(profile?.id || profile?.gstin || 'default').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return `sd_bank_match_rules_${scope}`;
}

function loadBankRules(profile) {
  try { return JSON.parse(localStorage.getItem(bankRulesKey(profile)) || '[]'); } catch { return []; }
}

function saveBankRules(profile, rules) {
  try { localStorage.setItem(bankRulesKey(profile), JSON.stringify(rules)); } catch { /* */ }
}

function suggestFromRules(narration, rules) {
  const n = String(narration || '').toLowerCase();
  for (const r of (rules || [])) {
    if (r.contains && n.includes(String(r.contains).toLowerCase())) return r;
  }
  return null;
}

const nameTokens = (s) => String(s || '')
  .toLowerCase()
  .replace(/[^a-z0-9\s]/g, ' ')
  .split(/\s+/)
  .filter(w => w.length >= 4 && !/^(private|limited|enterprise|enterprises|services|india|solutions|traders|company|infra|energy|power|works|corp|with|from|bank|neft|rtgs|imps|cash|bill|site)$/.test(w));

const EXPENSE_CATEGORIES = [
  'Salaries & Wages', 'Site Expenses', 'Materials & Consumables', 'Transport & Fuel',
  'Rent', 'Electricity & Utilities', 'Telephone & Internet', 'Bank Charges',
  'Repairs & Maintenance', 'Office Expenses', 'Professional Fees', 'Taxes & Duties', 'Other',
];

export default function BankFeedView({ embedded = false } = {}) {
  const [profile, setProfile] = useState(null);
  const [rows, setRows] = useState([]);
  const [bills, setBills] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [clients, setClients] = useState([]);
  const [rules, setRules] = useState([]);
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState('');
  const [fileName, setFileName] = useState('');
  const [filter, setFilter] = useState('all'); // all | unmatched | matched | duplicate
  const [mappingRow, setMappingRow] = useState(null);
  const [mapType, setMapType] = useState('invoice'); // invoice | purchase | expense | new-expense
  const [mapTargetId, setMapTargetId] = useState('');
  const [mapCategory, setMapCategory] = useState('Site Expenses');
  const [mapParty, setMapParty] = useState('');
  const [mapTds, setMapTds] = useState('');
  const [mapCharges, setMapCharges] = useState('');
  const [mapRetention, setMapRetention] = useState('');
  const [ruleKeyword, setRuleKeyword] = useState('');
  const [saveAsRule, setSaveAsRule] = useState(false);

  const loadMasters = async () => {
    try {
      const [p, b, e, pur, r, c] = await Promise.all([
        getProfile().catch(() => null),
        getAllBills().catch(() => []),
        getAllExpenses().catch(() => []),
        getAllPurchases().catch(() => []),
        getAllReceipts().catch(() => []),
        getAllClients().catch(() => []),
      ]);
      setProfile(p || null);
      setRules(loadBankRules(p));
      setBills(b || []);
      setExpenses(e || []);
      setPurchases(pur || []);
      setReceipts(r || []);
      setClients(c || []);
    } catch {
      toast('Could not load bills/expenses', 'error');
    }
  };

  useEffect(() => { loadMasters(); }, []);

  const existingRefs = useMemo(() => {
    const s = new Set();
    (receipts || []).forEach(r => {
      if (r?.isReversed || r?.status === 'reversed') return;
      [r?.referenceNo, r?.utr, r?.bankRef].forEach(v => {
        const k = String(v || '').trim().toUpperCase();
        if (k.length >= 6) s.add(k);
      });
    });
    (expenses || []).forEach(e => {
      const k = String(e?.bankRef || e?.referenceNo || '').trim().toUpperCase();
      if (k.length >= 6) s.add(k);
    });
    return s;
  }, [receipts, expenses]);

  const onFile = async (file) => {
    if (!file) return;
    setFileError('');
    setFileName(file.name);
    try {
      const parsed = await parseBankStatementFile(file);
      if (!parsed.length) {
        setRows([]);
        setFileError(`No transaction rows found in "${file.name}". Ensure it is a bank statement (.xls, .xlsx, or .csv) with Date, Narration/Remarks, and Withdrawal/Deposit (or Debit/Credit) columns.`);
        toast('No valid transactions found', 'warning');
        return;
      }
      await loadMasters();
      setRows(parsed);
      toast(`Loaded ${parsed.length} transaction${parsed.length === 1 ? '' : 's'} from ${file.name}`, 'success');
    } catch (e) {
      setRows([]);
      setFileError(e?.message || `Could not parse "${file.name}".`);
      toast('Could not read bank statement', 'error');
    }
  };

  const openInvoices = useMemo(() => (bills || []).filter(b => {
    const st = String(b.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'converted') return false;
    const t = String(b.invoiceType || b.data?.invoiceType || '').toLowerCase();
    if (/quotation|quote|estimate|proforma|delivery|challan|credit/.test(t)) return false;
    const due = (Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0);
    return due > 0.5;
  }), [bills]);

  const openPurchases = useMemo(() => (purchases || []).filter(p => {
    const st = String(p.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'paid') return false;
    const total = Number(p.totalAmount ?? p.total ?? 0) || 0;
    const paid = Number(p.paidAmount ?? 0) || 0;
    return total > 0 && (total - paid) > 0.5;
  }), [purchases]);

  const suggest = (row) => {
    const narr = String(row.narration || '').toLowerCase();
    const out = [];
    const ruleHit = suggestFromRules(narr, rules);

    if (row.credit > 0) {
      const scored = openInvoices.map(b => {
        let score = 0;
        const reasons = [];
        const due = (Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0);
        const invNo = String(b.invoiceNumber || '').toLowerCase();
        if (invNo && invNo.length >= 4 && narr.includes(invNo.replace(/[^a-z0-9]/g, ''))) {
          score += 60; reasons.push('Invoice # match');
        } else if (invNo && narr.includes(invNo)) {
          score += 60; reasons.push('Invoice # match');
        }
        if (Math.abs(due - row.credit) <= 1) {
          score += 45; reasons.push('Exact due');
        } else if (Math.abs((Number(b.totalAmount) || 0) - row.credit) <= 1) {
          score += 35; reasons.push('Exact total');
        }
        const toks = nameTokens(b.clientName || b.data?.client?.name);
        if (toks.some(t => narr.includes(t))) {
          score += 30; reasons.push('Client name');
        }
        if (ruleHit?.partyName && String(b.clientName || '').toLowerCase().includes(ruleHit.partyName.toLowerCase())) {
          score += 40; reasons.push('Saved rule');
        }
        return { type: 'invoice', ref: b, score, reason: reasons.join(' + ') };
      }).filter(x => x.score >= 30).sort((a, b) => b.score - a.score);
      out.push(...scored.slice(0, 3));
    }

    if (row.debit > 0) {
      const pScored = openPurchases.map(p => {
        let score = 0;
        const reasons = [];
        const total = Number(p.totalAmount ?? p.total ?? 0) || 0;
        const due = total - (Number(p.paidAmount) || 0);
        const invNo = String(p.invoiceNumber || p.billNumber || '').toLowerCase();
        if (invNo && invNo.length >= 3 && narr.includes(invNo)) { score += 60; reasons.push('Bill # match'); }
        if (Math.abs(due - row.debit) <= 1) { score += 45; reasons.push('Exact due'); }
        const toks = nameTokens(p.vendorName || p.supplierName);
        if (toks.some(t => narr.includes(t))) { score += 30; reasons.push('Vendor name'); }
        if (ruleHit?.partyName && String(p.vendorName || p.supplierName || '').toLowerCase().includes(ruleHit.partyName.toLowerCase())) {
          score += 40; reasons.push('Saved rule');
        }
        return { type: 'purchase', ref: p, score, reason: reasons.join(' + ') };
      }).filter(x => x.score >= 30).sort((a, b) => b.score - a.score);
      out.push(...pScored.slice(0, 2));

      const eScored = (expenses || []).filter(e => !e.reconciled).map(e => {
        let score = 0;
        const reasons = [];
        if (Math.abs((Number(e.amount ?? e.total) || 0) - row.debit) <= 1) { score += 40; reasons.push('Exact amount'); }
        const toks = nameTokens(e.vendorName || e.description || e.category);
        if (toks.some(t => narr.includes(t))) { score += 25; reasons.push('Description match'); }
        return { type: 'expense', ref: e, score, reason: reasons.join(' + ') };
      }).filter(x => x.score >= 40).sort((a, b) => b.score - a.score);
      out.push(...eScored.slice(0, 2));

      if (ruleHit?.type === 'new-expense' && !out.length) {
        out.push({
          type: 'new-expense',
          ref: { category: ruleHit.category || 'Site Expenses', party: ruleHit.partyName || '' },
          score: 50,
          reason: `Rule: "${ruleHit.contains}" → ${ruleHit.category}`,
        });
      }
    }
    return out;
  };

  const applyRuleIfChecked = (row, type, partyName, category) => {
    if (!saveAsRule || !ruleKeyword.trim()) return;
    const kw = ruleKeyword.trim().toLowerCase();
    const next = [
      { contains: kw, type, partyName: partyName || '', category: category || '' },
      ...rules.filter(r => String(r.contains || '').toLowerCase() !== kw),
    ];
    saveBankRules(profile, next);
    setRules(next);
    toast(`Saved bank rule for "${ruleKeyword.trim()}"`, 'info');
  };

  const confirmMatch = async (row, suggestion) => {
    setBusy(true);
    try {
      const txnDate = row.date || new Date().toISOString().split('T')[0];
      if (suggestion.type === 'invoice') {
        const bill = suggestion.ref;
        const amt = Math.round((Number(row.credit) || 0) * 100) / 100;
        const tdsAmt = Math.round((Number(suggestion.tdsAmt) || 0) * 100) / 100;
        const chargesAmt = Math.round((Number(suggestion.chargesAmt) || 0) * 100) / 100;
        const retentionAmt = Math.round((Number(suggestion.retentionAmt) || 0) * 100) / 100;
        const totalAdj = Math.round((tdsAmt + chargesAmt + retentionAmt) * 100) / 100;
        const billDue = Math.max(0, Math.round(((Number(bill.totalAmount) || 0) - (Number(bill.paidAmount) || 0)) * 100) / 100);
        if (amt + totalAdj > billDue + 1) {
          toast(`Bank + Adjustments (${formatCurrency(amt + totalAdj)}) exceed invoice due (${formatCurrency(billDue)})`, 'warning');
          setBusy(false);
          return;
        }
        const rcptId = 'rcpt_bf_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        const partyName = bill.clientName || bill.data?.client?.name || '';
        const savedRcpt = await saveReceipt({
          id: rcptId,
          date: txnDate,
          clientName: partyName,
          party: partyName,
          amount: amt,
          paymentMode: 'bank-transfer',
          mode: 'bank-transfer',
          paymentType: 'invoice',
          direction: 'in',
          billId: bill.id,
          againstInvoice: bill.invoiceNumber || bill.id,
          invoiceNumber: bill.invoiceNumber || bill.id,
          referenceNo: row.refNo || '',
          bankRef: row.refNo || '',
          note: `Auto-reconciled from bank statement: ${row.narration || ''}`,
        });
        const recNo = savedRcpt?.receiptNumber || savedRcpt?.receiptNo || '';
        const nowIso = new Date().toISOString();
        const nextPayments = [
          ...(bill.payments || []),
          {
            id: rcptId,
            receiptNo: recNo,
            amount: amt,
            date: txnDate,
            mode: 'bank-transfer',
            note: `Bank feed${row.refNo ? ' · ' + row.refNo : ''}: ${row.narration}`,
            recordedAt: nowIso,
          },
        ];
        if (totalAdj > 0.01) {
          const adjId = 'jnl_bf_adj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
          const entries = [
            ...(tdsAmt > 0.01 ? [{ account: 'TDS Receivable', debit: tdsAmt, credit: 0, party: partyName }] : []),
            ...(chargesAmt > 0.01 ? [{ account: 'Bank Charges', debit: chargesAmt, credit: 0 }] : []),
            ...(retentionAmt > 0.01 ? [{ account: 'Retention Receivable', debit: retentionAmt, credit: 0, party: partyName }] : []),
            { account: '1300 — Sundry Debtors', accountId: 'acc_1300', debit: 0, credit: totalAdj, party: partyName },
          ];
          const parts = [];
          if (tdsAmt > 0.01) parts.push(`TDS ${formatCurrency(tdsAmt)}`);
          if (chargesAmt > 0.01) parts.push(`Bank Chg ${formatCurrency(chargesAmt)}`);
          if (retentionAmt > 0.01) parts.push(`Retention ${formatCurrency(retentionAmt)}`);
          await saveJournal({
            id: adjId,
            sourceType: 'manual_journal',
            sourceId: adjId,
            type: 'journal',
            date: txnDate,
            narration: `Short-pay adjustment for ${bill.invoiceNumber || bill.id} (${parts.join(', ')})${row.refNo ? ' · ' + row.refNo : ''}`,
            lines: entries,
            entries,
            party: partyName,
            createdAt: nowIso,
          });
          nextPayments.push({
            id: 'adj_' + adjId,
            receiptNo: adjId,
            amount: totalAdj,
            date: txnDate,
            mode: 'tds-adjustment',
            tdsAmount: tdsAmt,
            bankCharges: chargesAmt,
            retentionAmount: retentionAmt,
            note: parts.join(' + '),
            recordedAt: nowIso,
          });
        }
        const newPaid = Math.round(nextPayments.reduce((s, p) => (!p || p.reversed || p.status === 'reversed' ? s : s + (Number(p.amount) || 0)), 0) * 100) / 100;
        const status = newPaid >= (Number(bill.totalAmount) || 0) - 0.01 ? 'paid' : (newPaid > 0.01 ? 'partial' : 'unpaid');
        await saveBill({ ...bill, paidAmount: newPaid, status, payments: nextPayments }, { overwrite: true });
        applyRuleIfChecked(row, 'invoice', partyName, '');
        toast(`Matched to ${bill.invoiceNumber}${recNo ? ' · ' + recNo : ''}${totalAdj > 0 ? ' (+ TDS/adj posted)' : ''} & posted to Bank ledger`, 'success');
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, matched: `${bill.invoiceNumber}${recNo ? ' (' + recNo + ')' : ''}${totalAdj > 0 ? ' + adj' : ''}` } : r));
      } else if (suggestion.type === 'purchase') {
        const pur = suggestion.ref;
        const amt = row.debit;
        const total = Number(pur.totalAmount ?? pur.total ?? 0) || 0;
        const newPaid = Math.round(((Number(pur.paidAmount) || 0) + amt) * 100) / 100;
        const status = newPaid >= total - 0.01 ? 'paid' : 'partial';
        await savePurchase({ ...pur, paidAmount: newPaid, status, bankRef: row.refNo || '', reconciled: true, paidDate: txnDate });
        const party = pur.vendorName || pur.supplierName || '';
        applyRuleIfChecked(row, 'purchase', party, '');
        toast(`Matched to Purchase Bill ${pur.invoiceNumber || pur.billNumber || pur.id}`, 'success');
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, matched: `Bill ${pur.invoiceNumber || pur.billNumber || pur.id}` } : r));
      } else if (suggestion.type === 'expense') {
        const exp = suggestion.ref;
        await saveExpense({ ...exp, reconciled: true, bankRef: row.refNo || '', bankDate: txnDate });
        applyRuleIfChecked(row, 'expense', exp.vendorName || '', exp.category || '');
        toast('Expense reconciled with bank reference', 'success');
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, matched: `Exp: ${exp.category || exp.description || exp.id}` } : r));
      } else if (suggestion.type === 'new-expense') {
        const cat = suggestion.ref.category || 'Site Expenses';
        const vendor = suggestion.ref.party || '';
        await saveExpense({
          date: txnDate,
          category: cat,
          description: row.narration || cat,
          vendorName: vendor,
          amount: row.debit,
          gstAmount: 0,
          paymentMode: 'bank-transfer',
          reconciled: true,
          bankRef: row.refNo || '',
        });
        applyRuleIfChecked(row, 'new-expense', vendor, cat);
        toast(`Created expense (${cat}) & reconciled`, 'success');
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, matched: `New Exp: ${cat}` } : r));
      }
      await loadMasters();
      setMappingRow(null);
    } catch (e) {
      toast(e?.message || 'Match failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const openMapper = (row) => {
    setMappingRow(row);
    setMapType(row.credit > 0 ? 'invoice' : 'new-expense');
    setMapTargetId('');
    setMapCategory('Site Expenses');
    setMapParty('');
    setMapTds('');
    setMapCharges('');
    setMapRetention('');
    setRuleKeyword((nameTokens(row.narration)[0] || '').toUpperCase());
    setSaveAsRule(false);
  };

  const submitManualMap = async () => {
    if (!mappingRow) return;
    if (mapType === 'invoice') {
      const bill = openInvoices.find(b => b.id === mapTargetId);
      if (!bill) { toast('Select a sales invoice', 'warning'); return; }
      await confirmMatch(mappingRow, {
        type: 'invoice',
        ref: bill,
        tdsAmt: Number(mapTds) || 0,
        chargesAmt: Number(mapCharges) || 0,
        retentionAmt: Number(mapRetention) || 0,
      });
    } else if (mapType === 'purchase') {
      const pur = openPurchases.find(p => p.id === mapTargetId);
      if (!pur) { toast('Select a purchase bill', 'warning'); return; }
      await confirmMatch(mappingRow, { type: 'purchase', ref: pur });
    } else if (mapType === 'expense') {
      const exp = expenses.find(e => e.id === mapTargetId);
      if (!exp) { toast('Select an expense', 'warning'); return; }
      await confirmMatch(mappingRow, { type: 'expense', ref: exp });
    } else {
      await confirmMatch(mappingRow, { type: 'new-expense', ref: { category: mapCategory, party: mapParty } });
    }
  };

  const annotatedRows = useMemo(() => rows.map(r => {
    const isDup = !r.matched && r.refNo && existingRefs.has(String(r.refNo).toUpperCase());
    const sug = r.matched ? [] : suggest(r);
    return { ...r, isDup, sug };
  }), [rows, existingRefs, openInvoices, openPurchases, expenses, rules]);

  const visibleRows = annotatedRows.filter(r => {
    if (filter === 'unmatched') return !r.matched && !r.isDup;
    if (filter === 'matched') return !!r.matched;
    if (filter === 'duplicate') return !!r.isDup;
    return true;
  });

  const stats = useMemo(() => ({
    total: annotatedRows.length,
    matched: annotatedRows.filter(r => r.matched).length,
    suggested: annotatedRows.filter(r => !r.matched && !r.isDup && r.sug.length > 0).length,
    dup: annotatedRows.filter(r => r.isDup).length,
  }), [annotatedRows]);

  return (
    <div className={embedded ? '' : 'page'}>
      {!embedded && (
        <>
          <h2>Bank Feed &amp; Reconciliation</h2>
          <p className="page-subtitle">
            Upload ICICI / HDFC / SBI / Axis statement (<strong>.xls, .xlsx, or .csv</strong>). Auto-matches invoices, purchase bills &amp; expenses by amount, party name, invoice # and saved rules — with duplicate-UTR protection.
          </p>
        </>
      )}

      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <input
          type="file"
          accept=".csv,.xls,.xlsx,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={e => onFile(e.target.files?.[0])}
          className="form-input"
          style={{ maxWidth: 420 }}
        />
        {fileName && <span className="text-muted" style={{ fontSize: 12 }}>{fileName}</span>}
        {rules.length > 0 && (
          <span className="badge badge-info" style={{ fontSize: 11 }}>{rules.length} saved rule{rules.length === 1 ? '' : 's'}</span>
        )}
      </div>

      {fileError && (
        <div style={{ marginBottom: 12, padding: '10px 12px', borderRadius: 8, background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: 13 }}>
          {fileError}
        </div>
      )}

      {rows.length > 0 && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {[
            { k: 'all', l: `All (${stats.total})` },
            { k: 'unmatched', l: `Unmatched (${stats.total - stats.matched - stats.dup})` },
            { k: 'matched', l: `Matched (${stats.matched})` },
            { k: 'duplicate', l: `Already Posted (${stats.dup})` },
          ].map(t => (
            <button key={t.k} type="button" className={`btn btn-sm ${filter === t.k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setFilter(t.k)}>{t.l}</button>
          ))}
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ width: '100%' }}>
          <thead>
            <tr>
              <th>Date</th><th>Ref / UTR</th><th>Narration</th>
              <th className="text-end">Debit</th><th className="text-end">Credit</th>
              <th>Suggested Match</th><th style={{ minWidth: 165 }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(r => (
              <tr key={r.id} style={r.matched ? { background: '#f0fdf4' } : (r.isDup ? { background: '#fffbeb' } : undefined)}>
                <td style={{ whiteSpace: 'nowrap' }}>{r.date}</td>
                <td style={{ fontFamily: 'monospace', fontSize: 11 }}>{r.refNo || '—'}</td>
                <td style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>{r.narration}</td>
                <td className="text-end" style={{ color: r.debit ? '#dc2626' : undefined }}>{r.debit ? formatCurrency(r.debit) : '—'}</td>
                <td className="text-end" style={{ color: r.credit ? '#059669' : undefined }}>{r.credit ? formatCurrency(r.credit) : '—'}</td>
                <td>
                  {r.matched ? (
                    <span style={{ color: '#059669', fontWeight: 600 }}>✓ {r.matched}</span>
                  ) : r.isDup ? (
                    <span style={{ color: '#b45309', fontWeight: 600 }}>Already posted (UTR match)</span>
                  ) : r.sug.length > 0 ? (
                    r.sug.slice(0, 2).map((s, i) => (
                      <div key={i} style={{ fontSize: 12 }}>
                        <strong>
                          {s.type === 'invoice' ? s.ref.invoiceNumber
                            : s.type === 'purchase' ? `Bill ${s.ref.invoiceNumber || s.ref.billNumber || s.ref.id}`
                            : s.type === 'expense' ? `Exp: ${s.ref.category || s.ref.description}`
                            : `New Exp: ${s.ref.category}`}
                        </strong>
                        {s.type !== 'new-expense' && ` (${formatCurrency(s.type === 'invoice' ? s.ref.totalAmount : (s.ref.totalAmount ?? s.ref.amount ?? 0))})`}
                        {s.reason && <span style={{ color: '#64748b' }}> · {s.reason}</span>}
                      </div>
                    ))
                  ) : <span style={{ color: '#94a3b8' }}>No auto-match</span>}
                </td>
                <td>
                  {!r.matched && !r.isDup && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {r.sug[0] && (
                        <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={() => confirmMatch(r, r.sug[0])}>Confirm</button>
                      )}
                      <button type="button" className="btn btn-sm btn-secondary" disabled={busy} onClick={() => openMapper(r)}>Map</button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!visibleRows.length && (
              <tr><td colSpan={7} style={{ textAlign: 'center', color: '#94a3b8' }}>
                {rows.length ? 'No rows in this filter' : 'Upload a .xls, .xlsx, or .csv bank statement to begin'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Manual Mapper Modal */}
      {mappingRow && (
        <div className="modal-overlay" onClick={() => setMappingRow(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <h3 style={{ marginTop: 0 }}>Map Bank Transaction</h3>
            <div style={{ fontSize: 12, padding: 10, background: 'var(--bg-secondary)', borderRadius: 8, marginBottom: 12 }}>
              <div><strong>{mappingRow.date}</strong> · {mappingRow.credit > 0 ? <span style={{ color: '#059669' }}>Credit {formatCurrency(mappingRow.credit)}</span> : <span style={{ color: '#dc2626' }}>Debit {formatCurrency(mappingRow.debit)}</span>}</div>
              <div style={{ marginTop: 4 }}>{mappingRow.narration}</div>
              {mappingRow.refNo && <div style={{ marginTop: 2, fontFamily: 'monospace' }}>Ref/UTR: {mappingRow.refNo}</div>}
            </div>

            <div className="form-group">
              <label className="form-label">Map to</label>
              <select className="form-input" value={mapType} onChange={e => { setMapType(e.target.value); setMapTargetId(''); }}>
                {mappingRow.credit > 0 && <option value="invoice">Sales Invoice (Customer Receipt)</option>}
                {mappingRow.debit > 0 && <option value="purchase">Purchase Bill (Vendor Payment)</option>}
                {mappingRow.debit > 0 && <option value="expense">Existing Expense (Link UTR)</option>}
                {mappingRow.debit > 0 && <option value="new-expense">Create New Expense</option>}
              </select>
            </div>

            {mapType === 'invoice' && (() => {
              const selBill = openInvoices.find(b => b.id === mapTargetId);
              const selDue = selBill ? Math.max(0, Math.round(((Number(selBill.totalAmount) || 0) - (Number(selBill.paidAmount) || 0)) * 100) / 100) : 0;
              const adjTotal = (Number(mapTds) || 0) + (Number(mapCharges) || 0) + (Number(mapRetention) || 0);
              const remAfter = selBill ? Math.round((selDue - (Number(mappingRow.credit) || 0) - adjTotal) * 100) / 100 : 0;
              return (
                <>
                  <div className="form-group">
                    <label className="form-label">Open Sales Invoice</label>
                    <select className="form-input" value={mapTargetId} onChange={e => setMapTargetId(e.target.value)}>
                      <option value="">Select invoice...</option>
                      {openInvoices.map(b => (
                        <option key={b.id} value={b.id}>
                          {b.invoiceNumber} — {b.clientName} (Due {formatCurrency((Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0))})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
                    <div>
                      <label className="form-label" style={{ fontSize: 11 }}>TDS Deducted (₹)</label>
                      <input type="number" min="0" step="0.01" className="form-input" placeholder="0.00" value={mapTds} onChange={e => setMapTds(e.target.value)} />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11 }}>Bank Charges (₹)</label>
                      <input type="number" min="0" step="0.01" className="form-input" placeholder="0.00" value={mapCharges} onChange={e => setMapCharges(e.target.value)} />
                    </div>
                    <div>
                      <label className="form-label" style={{ fontSize: 11 }}>Retention Held (₹)</label>
                      <input type="number" min="0" step="0.01" className="form-input" placeholder="0.00" value={mapRetention} onChange={e => setMapRetention(e.target.value)} />
                    </div>
                  </div>
                  {selBill && (
                    <div style={{ fontSize: 12, padding: '8px 10px', borderRadius: 6, background: remAfter < -1 ? '#fef2f2' : 'var(--bg-secondary)', color: remAfter < -1 ? '#991b1b' : '#475569', marginBottom: 10 }}>
                      Due: <strong>{formatCurrency(selDue)}</strong> · Bank: <strong>{formatCurrency(mappingRow.credit)}</strong> · Adj: <strong>{formatCurrency(adjTotal)}</strong> · Still Open (e.g. GST held): <strong>{formatCurrency(Math.max(0, remAfter))}</strong>
                    </div>
                  )}
                </>
              );
            })()}

            {mapType === 'purchase' && (
              <div className="form-group">
                <label className="form-label">Open Purchase Bill</label>
                <select className="form-input" value={mapTargetId} onChange={e => setMapTargetId(e.target.value)}>
                  <option value="">Select purchase bill...</option>
                  {openPurchases.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.invoiceNumber || p.billNumber || p.id} — {p.vendorName || p.supplierName} ({formatCurrency(p.totalAmount ?? p.total ?? 0)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mapType === 'expense' && (
              <div className="form-group">
                <label className="form-label">Existing Expense</label>
                <select className="form-input" value={mapTargetId} onChange={e => setMapTargetId(e.target.value)}>
                  <option value="">Select expense...</option>
                  {expenses.filter(e => !e.reconciled).map(e => (
                    <option key={e.id} value={e.id}>
                      {e.date} — {e.category || e.description} ({formatCurrency(e.amount ?? e.total ?? 0)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {mapType === 'new-expense' && (
              <>
                <div className="form-group">
                  <label className="form-label">Expense Category</label>
                  <select className="form-input" value={mapCategory} onChange={e => setMapCategory(e.target.value)}>
                    {EXPENSE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="form-group">
                  <label className="form-label">Vendor / Payee (optional)</label>
                  <input className="form-input" value={mapParty} onChange={e => setMapParty(e.target.value)} placeholder="e.g. HP Petrol Pump / Salary" />
                </div>
              </>
            )}

            <div className="form-group" style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={saveAsRule} onChange={e => setSaveAsRule(e.target.checked)} />
                <span>Remember rule for future statements</span>
              </label>
              {saveAsRule && (
                <input
                  className="form-input"
                  style={{ marginTop: 6 }}
                  value={ruleKeyword}
                  onChange={e => setRuleKeyword(e.target.value)}
                  placeholder="Keyword in narration (e.g. GLOBAL COAL, HPCL, SALARY)"
                />
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
              <button type="button" className="btn btn-secondary" onClick={() => setMappingRow(null)}>Cancel</button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={submitManualMap}>Confirm &amp; Post</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
