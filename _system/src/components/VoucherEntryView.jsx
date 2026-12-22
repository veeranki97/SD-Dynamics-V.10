import { useState, useEffect, useMemo } from 'react';
import { apiFetch, getAllAccounts, getAllBills, getAllClients, getAllPurchases, getProfile, saveBill, savePurchase, saveReceipt } from '../store';
import { formatCurrency } from '../utils';
import { downloadVoucherPdf } from '../utils/voucherPdf';
import { toast } from './Toast';

/** Unified ERPNext-style Voucher Entry: Payment Entry (Receive / Pay / Internal Transfer) + Journal / Contra */
export default function VoucherEntryView() {
  const [mode, setMode] = useState('payment'); // payment | journal
  const [accounts, setAccounts] = useState([]);
  const [clients, setClients] = useState([]);
  const [bills, setBills] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [profile, setProfile] = useState(null);
  const [lastVoucher, setLastVoucher] = useState(null);

  // ---- Payment Entry state ----
  const [peType, setPeType] = useState('receive'); // receive | pay | transfer
  const [peDate, setPeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [peParty, setPeParty] = useState('');
  const [peAccount, setPeAccount] = useState('1210 — Primary Operating Bank');
  const [peToAccount, setPeToAccount] = useState('1100 — Cash-in-Hand');
  const [peAmount, setPeAmount] = useState('');
  const [peTds, setPeTds] = useState('');
  const [peCharges, setPeCharges] = useState('');
  const [pePayMode, setPePayMode] = useState('bank-transfer');
  const [peRef, setPeRef] = useState('');
  const [peNote, setPeNote] = useState('');
  const [allocMap, setAllocMap] = useState({});
  const [savingPe, setSavingPe] = useState(false);

  // ---- Manual Journal / Contra state ----
  const [lines, setLines] = useState([
    { id: '1', account: '', accountId: '', debit: '', credit: '', narration: '' },
    { id: '2', account: '', accountId: '', debit: '', credit: '', narration: '' },
  ]);
  const [vtype, setVtype] = useState('journal');
  const [vdate, setVdate] = useState(() => new Date().toISOString().slice(0, 10));
  const [narration, setNarration] = useState('');

  const loadAll = () => {
    getAllAccounts().then((a) => setAccounts(Array.isArray(a) ? a.filter((x) => !x.isGroup) : [])).catch(() => {});
    getAllClients().then((c) => setClients(Array.isArray(c) ? c : [])).catch(() => {});
    getAllBills().then((b) => setBills(Array.isArray(b) ? b : [])).catch(() => {});
    getAllPurchases().then((p) => setPurchases(Array.isArray(p) ? p : [])).catch(() => {});
    getProfile().then((p) => setProfile(p || null)).catch(() => {});
  };

  useEffect(() => { loadAll(); }, []);

  const cashBankAccounts = useMemo(() => {
    const filtered = accounts.filter(a => /cash|bank/i.test(String(a.accountType || a.name || '')) && !/charge|fee|interest|loan|overdraft/i.test(String(a.name || '')));
    return filtered.length ? filtered : [
      { id: 'acc_1210', code: '1210', name: 'Primary Operating Bank' },
      { id: 'acc_1100', code: '1100', name: 'Cash-in-Hand' },
    ];
  }, [accounts]);

  const partyOptions = useMemo(() => {
    if (peType === 'receive') return clients.filter(c => !c.isVendor && c.type !== 'vendor').map(c => c.name).filter(Boolean);
    if (peType === 'pay') return clients.filter(c => c.isVendor || c.type === 'vendor').map(c => c.name).filter(Boolean);
    return [];
  }, [clients, peType]);

  const openPartyDocs = useMemo(() => {
    const p = peParty.trim().toLowerCase();
    if (!p) return [];
    if (peType === 'receive') {
      return bills.filter(b => {
        if (String(b.status || '').toLowerCase() === 'cancelled' || String(b.status || '').toLowerCase() === 'converted') return false;
        const t = String(b.invoiceType || b.data?.invoiceType || '').toLowerCase();
        if (/quotation|quote|estimate|proforma|delivery|challan|credit/.test(t)) return false;
        const name = String(b.clientName || b.data?.client?.name || '').trim().toLowerCase();
        const due = (Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0);
        return name === p && due > 0.5;
      }).map(b => ({
        id: b.id,
        number: b.invoiceNumber || b.id,
        date: b.invoiceDate || '',
        total: Number(b.totalAmount) || 0,
        due: Math.round(((Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0)) * 100) / 100,
        raw: b,
      }));
    }
    if (peType === 'pay') {
      return purchases.filter(b => {
        if (String(b.status || '').toLowerCase() === 'cancelled') return false;
        const name = String(b.vendorName || b.supplierName || '').trim().toLowerCase();
        const tot = Number(b.totalAmount ?? b.total ?? 0) || 0;
        const due = tot - (Number(b.paidAmount) || 0);
        return name === p && due > 0.5;
      }).map(b => ({
        id: b.id,
        number: b.invoiceNumber || b.billNumber || b.id,
        date: b.date || b.billDate || '',
        total: Number(b.totalAmount ?? b.total ?? 0) || 0,
        due: Math.round(((Number(b.totalAmount ?? b.total ?? 0) || 0) - (Number(b.paidAmount) || 0)) * 100) / 100,
        raw: b,
      }));
    }
    return [];
  }, [peParty, peType, bills, purchases]);

  const netCashAmt = Number(peAmount) || 0;
  const tdsAmt = Number(peTds) || 0;
  const chargesAmt = Number(peCharges) || 0;
  const totalSettled = Math.round((netCashAmt + tdsAmt + chargesAmt) * 100) / 100;
  const totalAllocated = Math.round(Object.values(allocMap).reduce((s, v) => s + (Number(v) || 0), 0) * 100) / 100;

  const autoAllocateFifo = () => {
    let rem = totalSettled;
    const next = {};
    for (const d of openPartyDocs) {
      if (rem <= 0.01) break;
      const take = Math.min(rem, d.due);
      next[d.id] = Math.round(take * 100) / 100;
      rem -= take;
    }
    setAllocMap(next);
  };

  const resolveAccountId = (label) => {
    const s = String(label || '').trim().toLowerCase();
    if (!s) return '';
    const match = accounts.find((a) => {
      const full = ((a.code ? a.code + ' — ' : '') + (a.name || '')).toLowerCase();
      return String(a.id || '').toLowerCase() === s
        || String(a.code || '').toLowerCase() === s
        || String(a.name || '').toLowerCase() === s
        || full === s;
    });
    return match ? match.id : '';
  };

  const savePaymentEntry = async () => {
    if (netCashAmt <= 0) { toast('Enter a positive payment amount', 'warning'); return; }
    if (peType !== 'transfer' && !peParty.trim()) { toast('Select or enter party name', 'warning'); return; }
    if (peType === 'transfer' && peAccount === peToAccount) { toast('From and To accounts must be different', 'warning'); return; }
    setSavingPe(true);
    try {
      const nowIso = new Date().toISOString();
      if (peType === 'transfer') {
        const vid = 'jnl_trf_' + Date.now().toString(36);
        const fromId = resolveAccountId(peAccount) || undefined;
        const toId = resolveAccountId(peToAccount) || undefined;
        const entries = [
          { ...(toId ? { accountId: toId } : {}), account: peToAccount, debit: netCashAmt, credit: 0 },
          ...(chargesAmt > 0 ? [{ account: 'Bank Charges', debit: chargesAmt, credit: 0 }] : []),
          { ...(fromId ? { accountId: fromId } : {}), account: peAccount, debit: 0, credit: Math.round((netCashAmt + chargesAmt) * 100) / 100 },
        ];
        const vObj = {
          id: vid, sourceType: 'contra', sourceId: vid, type: 'contra', date: peDate,
          narration: peNote.trim() || `Internal transfer: ${peAccount} → ${peToAccount}${peRef ? ' · Ref ' + peRef : ''}`,
          lines: entries, entries, createdAt: nowIso,
        };
        await apiFetch('/api/journals?overwrite=1', { method: 'POST', body: JSON.stringify(vObj) });
        setLastVoucher(vObj);
        toast('Internal transfer posted', 'success');
      } else if (peType === 'receive') {
        const allocs = openPartyDocs.filter(d => (Number(allocMap[d.id]) || 0) > 0.01);
        if (totalAllocated > totalSettled + 1) {
          toast(`Allocated (${formatCurrency(totalAllocated)}) exceeds Net + TDS + Charges (${formatCurrency(totalSettled)})`, 'warning');
          setSavingPe(false);
          return;
        }
        const adjId = (tdsAmt > 0 || chargesAmt > 0) ? ('jnl_pe_adj_' + Date.now().toString(36)) : '';
        if (allocs.length > 0) {
          let remainingCash = Math.round(netCashAmt * 100) / 100;
          for (const d of allocs) {
            const allocAmt = Math.round((Number(allocMap[d.id]) || 0) * 100) / 100;
            const cashPart = Math.round(Math.min(remainingCash, allocAmt) * 100) / 100;
            remainingCash = Math.max(0, Math.round((remainingCash - cashPart) * 100) / 100);
            const nonCashPart = Math.round((allocAmt - cashPart) * 100) / 100;
            const nextPays = [...(d.raw.payments || [])];
            if (cashPart > 0.01) {
              const rcptId = 'rcpt_pe_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
              const savedRcpt = await saveReceipt({
                id: rcptId, date: peDate, clientName: peParty, party: peParty, amount: cashPart,
                paymentMode: pePayMode, mode: pePayMode, paymentType: 'invoice', direction: 'in',
                billId: d.id, againstInvoice: d.number, invoiceNumber: d.number,
                referenceNo: peRef, bankRef: peRef, note: peNote || `Payment Entry · ${peRef || ''}`.trim(),
              });
              const recNo = savedRcpt?.receiptNumber || savedRcpt?.receiptNo || '';
              nextPays.push({ id: rcptId, receiptNo: recNo, amount: cashPart, date: peDate, mode: pePayMode, note: peNote, recordedAt: nowIso });
            }
            if (nonCashPart > 0.01) {
              nextPays.push({
                id: 'adj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
                receiptNo: adjId || 'TDS-ADJ',
                amount: nonCashPart,
                date: peDate,
                mode: 'tds-adjustment',
                note: `TDS / bank charges deducted${peRef ? ' · ' + peRef : ''}`,
                recordedAt: nowIso,
              });
            }
            const newPaid = Math.round(nextPays.reduce((s, p) => (!p || p.reversed || p.status === 'reversed' ? s : s + (Number(p.amount) || 0)), 0) * 100) / 100;
            const st = newPaid >= d.total - 0.01 ? 'paid' : 'partial';
            await saveBill({ ...d.raw, paidAmount: newPaid, status: st, payments: nextPays }, { overwrite: true });
          }
          if (remainingCash > 0.01) {
            await saveReceipt({
              date: peDate, clientName: peParty, party: peParty, amount: remainingCash,
              paymentMode: pePayMode, mode: pePayMode, paymentType: 'advance', direction: 'in',
              referenceNo: peRef, bankRef: peRef, note: peNote || 'Unallocated advance receipt (Payment Entry)',
            });
          }
        } else {
          await saveReceipt({
            date: peDate, clientName: peParty, party: peParty, amount: netCashAmt,
            paymentMode: pePayMode, mode: pePayMode, paymentType: 'advance', direction: 'in',
            referenceNo: peRef, bankRef: peRef, note: peNote || 'Advance receipt (Payment Entry)',
          });
        }
        // Post separate adjustment journal ONLY for TDS deducted / bank charges so Bank debit == netCashAmt & Debtors credit == totalSettled
        if (adjId) {
          const entries = [
            ...(tdsAmt > 0 ? [{ account: 'TDS Receivable', debit: tdsAmt, credit: 0, party: peParty }] : []),
            ...(chargesAmt > 0 ? [{ account: 'Bank Charges', debit: chargesAmt, credit: 0 }] : []),
            { account: '1300 — Sundry Debtors', accountId: 'acc_1300', debit: 0, credit: Math.round((tdsAmt + chargesAmt) * 100) / 100, party: peParty },
          ];
          await apiFetch('/api/journals?overwrite=1', {
            method: 'POST',
            body: JSON.stringify({ id: adjId, sourceType: 'manual_journal', sourceId: adjId, type: 'journal', date: peDate, narration: `TDS/Bank charges for ${peParty}${peRef ? ' · ' + peRef : ''}`, lines: entries, entries, createdAt: nowIso }),
          });
        }
        toast('Customer receipt posted', 'success');
      } else {
        // Vendor Payment
        const allocs = openPartyDocs.filter(d => (Number(allocMap[d.id]) || 0) > 0.01);
        for (const d of allocs) {
          const amt = Math.round((Number(allocMap[d.id]) || 0) * 100) / 100;
          const newPaid = Math.round(((Number(d.raw.paidAmount) || 0) + amt) * 100) / 100;
          const st = newPaid >= d.total - 0.01 ? 'paid' : 'partial';
          await savePurchase({ ...d.raw, paidAmount: newPaid, status: st, paidDate: peDate, bankRef: peRef });
        }
        const vid = 'jnl_vp_' + Date.now().toString(36);
        const bankId = resolveAccountId(peAccount) || 'acc_1210';
        const entries = [
          { account: '2100 — Sundry Creditors', accountId: 'acc_2100', debit: totalSettled, credit: 0, party: peParty },
          { accountId: bankId, account: peAccount, debit: 0, credit: netCashAmt },
          ...(tdsAmt > 0 ? [{ account: 'TDS Payable', debit: 0, credit: tdsAmt, party: peParty }] : []),
          ...(chargesAmt > 0 ? [{ account: 'Bank Charges', debit: chargesAmt, credit: 0 }] : []),
        ];
        // Rebalance bank charges as separate debit leg against bank
        const fixedEntries = chargesAmt > 0
          ? [
              { account: '2100 — Sundry Creditors', accountId: 'acc_2100', debit: Math.round((netCashAmt + tdsAmt) * 100) / 100, credit: 0, party: peParty },
              { account: 'Bank Charges', debit: chargesAmt, credit: 0 },
              { accountId: bankId, account: peAccount, debit: 0, credit: Math.round((netCashAmt + chargesAmt) * 100) / 100 },
              ...(tdsAmt > 0 ? [{ account: 'TDS Payable', debit: 0, credit: tdsAmt, party: peParty }] : []),
            ]
          : entries;
        const vObj = {
          id: vid, sourceType: 'vendor_payment', sourceId: vid, type: 'payment', date: peDate,
          narration: peNote.trim() || `Vendor payment to ${peParty}${peRef ? ' · Ref ' + peRef : ''}`,
          lines: fixedEntries, entries: fixedEntries, party: peParty, createdAt: nowIso,
        };
        await apiFetch('/api/journals?overwrite=1', { method: 'POST', body: JSON.stringify(vObj) });
        setLastVoucher(vObj);
        toast('Vendor payment posted', 'success');
      }
      setPeAmount(''); setPeTds(''); setPeCharges(''); setPeRef(''); setPeNote(''); setAllocMap({});
      loadAll();
    } catch (e) {
      toast(e?.message || 'Could not post Payment Entry', 'error');
    } finally {
      setSavingPe(false);
    }
  };

  // ---- Manual Journal helpers ----
  const dr = lines.reduce((s, l) => s + (Number(l.debit) || 0), 0);
  const cr = lines.reduce((s, l) => s + (Number(l.credit) || 0), 0);
  const balanced = Math.abs(dr - cr) < 0.02;
  const addLine = () => setLines((p) => [...p, { id: String(Date.now()), account: '', accountId: '', debit: '', credit: '', narration: '' }]);

  const saveJournal = async () => {
    if (!balanced) { toast('Debits must equal Credits', 'error'); return; }
    if (dr < 0.01) { toast('Enter amounts', 'warning'); return; }
    const activeLines = lines
      .filter((l) => (Number(l.debit) || 0) > 0 || (Number(l.credit) || 0) > 0)
      .map((l) => {
        const account = String(l.account || '').trim();
        const accountId = l.accountId || resolveAccountId(account) || undefined;
        return { ...(accountId ? { accountId } : {}), account, debit: Number(l.debit) || 0, credit: Number(l.credit) || 0, narration: l.narration || '' };
      });
    if (!activeLines.length || activeLines.some((l) => !l.account && !l.accountId)) {
      toast('Enter account name or code on every non-zero line', 'warning');
      return;
    }
    try {
      const vid = 'jnl_vch_' + Date.now().toString(36);
      const narr = narration.trim() || activeLines.map((l) => l.narration).filter(Boolean).join('; ') || `${vtype === 'contra' ? 'Contra' : 'Journal'} voucher`;
      const vObj = {
        id: vid, sourceType: vtype === 'contra' ? 'contra' : 'manual_journal', sourceId: vid, type: vtype,
        date: vdate || new Date().toISOString().slice(0, 10), narration: narr, lines: activeLines, entries: activeLines, createdAt: new Date().toISOString(),
      };
      await apiFetch('/api/journals?overwrite=1', { method: 'POST', body: JSON.stringify(vObj) });
      setLastVoucher(vObj);
      toast('Voucher saved to General Ledger', 'success');
      setNarration('');
      setLines([
        { id: '1', account: '', accountId: '', debit: '', credit: '', narration: '' },
        { id: '2', account: '', accountId: '', debit: '', credit: '', narration: '' },
      ]);
    } catch (e) {
      toast(e.message || 'Failed', 'error');
    }
  };

  return (
    <div className="page" style={{ maxWidth: 960 }}>
      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <button type="button" className={`btn btn-sm ${mode === 'payment' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMode('payment')}>Payment Entry (Receive / Pay / Transfer)</button>
        <button type="button" className={`btn btn-sm ${mode === 'journal' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setMode('journal')}>Journal / Contra Entry</button>
        {lastVoucher && (
          <button type="button" className="btn btn-sm btn-secondary" style={{ marginLeft: 'auto' }}
            onClick={() => downloadVoucherPdf({ voucher: lastVoucher, profile: profile || {} })}>
            Print Last Voucher PDF ({lastVoucher.id})
          </button>
        )}
      </div>

      {mode === 'payment' ? (
        <div className="glass-panel" style={{ padding: '1rem 1.25rem' }}>
          <h3 style={{ marginTop: 0 }}>Payment Entry</h3>
          <p className="text-muted" style={{ fontSize: 13, marginTop: -4 }}>
            Unified ERPNext-style voucher for customer receipts, vendor payments &amp; internal bank/cash transfers with TDS, bank charges &amp; multi-invoice allocation.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginBottom: 12 }}>
            <div>
              <label className="form-label">Entry Type</label>
              <select className="form-input" value={peType} onChange={e => { setPeType(e.target.value); setPeParty(''); setAllocMap({}); }}>
                <option value="receive">Receive (Customer)</option>
                <option value="pay">Pay (Vendor)</option>
                <option value="transfer">Internal Transfer</option>
              </select>
            </div>
            <div>
              <label className="form-label">Posting Date</label>
              <input type="date" className="form-input" value={peDate} onChange={e => setPeDate(e.target.value)} />
            </div>
            <div>
              <label className="form-label">{peType === 'transfer' ? 'From Account' : 'Bank / Cash Account'}</label>
              <select className="form-input" value={peAccount} onChange={e => setPeAccount(e.target.value)}>
                {cashBankAccounts.map(a => {
                  const lbl = (a.code ? a.code + ' — ' : '') + a.name;
                  return <option key={a.id} value={lbl}>{lbl}</option>;
                })}
              </select>
            </div>
            {peType === 'transfer' ? (
              <div>
                <label className="form-label">To Account</label>
                <select className="form-input" value={peToAccount} onChange={e => setPeToAccount(e.target.value)}>
                  {cashBankAccounts.map(a => {
                    const lbl = (a.code ? a.code + ' — ' : '') + a.name;
                    return <option key={a.id} value={lbl}>{lbl}</option>;
                  })}
                </select>
              </div>
            ) : (
              <div>
                <label className="form-label">{peType === 'receive' ? 'Customer' : 'Vendor'}</label>
                <input className="form-input" list="pe-party-list" value={peParty} onChange={e => { setPeParty(e.target.value); setAllocMap({}); }} placeholder="Select party..." />
                <datalist id="pe-party-list">{partyOptions.map(n => <option key={n} value={n} />)}</datalist>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
            <div>
              <label className="form-label">Net Amount (₹)</label>
              <input type="number" className="form-input" value={peAmount} onChange={e => setPeAmount(e.target.value)} placeholder="0.00" min="0" step="0.01" />
            </div>
            {peType !== 'transfer' && (
              <div>
                <label className="form-label">TDS Deducted (₹)</label>
                <input type="number" className="form-input" value={peTds} onChange={e => setPeTds(e.target.value)} placeholder="0.00" min="0" step="0.01" />
              </div>
            )}
            <div>
              <label className="form-label">Bank Charges (₹)</label>
              <input type="number" className="form-input" value={peCharges} onChange={e => setPeCharges(e.target.value)} placeholder="0.00" min="0" step="0.01" />
            </div>
            <div>
              <label className="form-label">Mode</label>
              <select className="form-input" value={pePayMode} onChange={e => setPePayMode(e.target.value)}>
                <option value="bank-transfer">Bank Transfer (NEFT/RTGS/IMPS)</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="cash">Cash</option>
              </select>
            </div>
            <div>
              <label className="form-label">UTR / Reference No.</label>
              <input className="form-input" value={peRef} onChange={e => setPeRef(e.target.value)} placeholder="Optional" />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Narration / Remarks</label>
            <input className="form-input" value={peNote} onChange={e => setPeNote(e.target.value)} placeholder="Optional remarks" />
          </div>

          {peType !== 'transfer' && openPartyDocs.length > 0 && (
            <div style={{ marginTop: 12, marginBottom: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ fontSize: 13 }}>Allocate against open {peType === 'receive' ? 'Sales Invoices' : 'Purchase Bills'}</strong>
                <button type="button" className="btn btn-sm btn-secondary" onClick={autoAllocateFifo}>Auto-allocate FIFO</button>
              </div>
              <table className="data-table" style={{ width: '100%' }}>
                <thead>
                  <tr><th>Doc No</th><th>Date</th><th className="text-end">Total</th><th className="text-end">Due</th><th className="text-end" style={{ width: 150 }}>Allocate (₹)</th></tr>
                </thead>
                <tbody>
                  {openPartyDocs.map(d => (
                    <tr key={d.id}>
                      <td>{d.number}</td>
                      <td>{d.date}</td>
                      <td className="text-end">{formatCurrency(d.total)}</td>
                      <td className="text-end">{formatCurrency(d.due)}</td>
                      <td>
                        <input
                          type="number" className="form-input" style={{ textAlign: 'right' }}
                          value={allocMap[d.id] ?? ''} min="0" max={d.due} step="0.01"
                          onChange={e => setAllocMap(prev => ({ ...prev, [d.id]: e.target.value }))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ fontSize: 12, marginTop: 6, color: '#64748b' }}>
                Settling: <strong>{formatCurrency(totalSettled)}</strong> · Allocated: <strong>{formatCurrency(totalAllocated)}</strong> · Unallocated (Advance): <strong>{formatCurrency(Math.max(0, totalSettled - totalAllocated))}</strong>
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="button" className="btn btn-primary" disabled={savingPe} onClick={savePaymentEntry}>
              {savingPe ? 'Posting...' : 'Post Payment Entry'}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <h3 style={{ marginTop: 0 }}>Journal / Contra voucher</h3>
          <p className="text-muted" style={{ fontSize: 13 }}>Σ Debit must equal Σ Credit. FY close: use Financial Books → Period Lock.</p>
          <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <select className="form-input" style={{ maxWidth: 180 }} value={vtype} onChange={(e) => setVtype(e.target.value)}>
              <option value="journal">Journal</option>
              <option value="contra">Contra</option>
            </select>
            <input type="date" className="form-input" style={{ maxWidth: 170 }} value={vdate} onChange={(e) => setVdate(e.target.value)} />
            <input className="form-input" style={{ flex: 1, minWidth: 220 }} placeholder="Voucher narration (optional)" value={narration} onChange={(e) => setNarration(e.target.value)} />
          </div>
          <datalist id="vch-coa-accounts">
            {accounts.map((a) => (
              <option key={a.id} value={(a.code ? a.code + ' — ' : '') + a.name} />
            ))}
          </datalist>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr><th>Account</th><th>Debit</th><th>Credit</th><th>Narration</th></tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.id}>
                  <td><input className="form-input" list="vch-coa-accounts" value={l.account} onChange={(e) => setLines((p) => p.map((x, j) => j === i ? { ...x, account: e.target.value, accountId: resolveAccountId(e.target.value) } : x))} /></td>
                  <td><input className="form-input" type="number" value={l.debit} onChange={(e) => setLines((p) => p.map((x, j) => j === i ? { ...x, debit: e.target.value, credit: '' } : x))} /></td>
                  <td><input className="form-input" type="number" value={l.credit} onChange={(e) => setLines((p) => p.map((x, j) => j === i ? { ...x, credit: e.target.value, debit: '' } : x))} /></td>
                  <td><input className="form-input" value={l.narration} onChange={(e) => setLines((p) => p.map((x, j) => j === i ? { ...x, narration: e.target.value } : x))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: 12, marginTop: 12, alignItems: 'center' }}>
            <button type="button" className="btn btn-secondary" onClick={addLine}>Add line</button>
            <span>Dr {dr.toFixed(2)} · Cr {cr.toFixed(2)} · {balanced ? '✓ Balanced' : '✗ Not balanced'}</span>
            <button type="button" className="btn btn-primary" onClick={saveJournal} disabled={!balanced}>Save voucher</button>
          </div>
        </div>
      )}
    </div>
  );
}
