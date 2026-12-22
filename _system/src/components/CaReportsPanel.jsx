// Premium CA Reports Panel: AP Aging, Retention & GST Holdback Tracker, TDS Summary (26AS/26Q), and Cash Flow Statement.
import { useState, useEffect, useMemo } from 'react';
import { getAllBills, getAllPurchases, getAllExpenses, getAllReceipts, getAllJournals, getProfile } from '../store';
import { formatCurrency, belongsToProfile } from '../utils';
import { filterJournalsByProfile } from '../utils/ledger';
import { effectiveGlJournals } from '../utils/glPosting';
import { isReceivableDocument } from '../utils/revenueFilter';
import { downloadCsv, downloadExcel, downloadTablePdf } from '../utils/exportData';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const daysBetween = (dateStr) => {
  if (!dateStr) return 0;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
};

export default function CaReportsPanel({ from = '', to = '' }) {
  const [sub, setSub] = useState('ap-aging'); // ap-aging | retention | tds | cashflow
  const [profile, setProfile] = useState(null);
  const [bills, setBills] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [journals, setJournals] = useState([]);

  useEffect(() => {
    Promise.all([
      getProfile().catch(() => null),
      getAllBills().catch(() => []),
      getAllPurchases().catch(() => []),
      getAllExpenses().catch(() => []),
      getAllReceipts().catch(() => []),
      getAllJournals().catch(() => []),
    ]).then(([p, b, pur, e, r, j]) => {
      setProfile(p || null);
      setBills((b || []).filter(x => belongsToProfile(x, p)));
      setPurchases((pur || []).filter(x => belongsToProfile(x, p)));
      setExpenses((e || []).filter(x => belongsToProfile(x, p)));
      setReceipts((r || []).filter(x => belongsToProfile(x, p)));
      setJournals(effectiveGlJournals(filterJournalsByProfile(j || [], p)));
    });
  }, []);

  const inRange = (dt) => {
    const s = String(dt || '').slice(0, 10);
    if (!s) return true;
    if (from && s < from) return false;
    if (to && s > to) return false;
    return true;
  };

  // ---- 1. AP Aging ----
  const apRows = useMemo(() => {
    return (purchases || []).filter(p => {
      if (String(p.status || '').toLowerCase() === 'cancelled') return false;
      const tot = Number(p.totalAmount ?? p.total ?? 0) || 0;
      const paid = Number(p.paidAmount ?? 0) || 0;
      return tot - paid > 0.5;
    }).map(p => {
      const tot = Number(p.totalAmount ?? p.total ?? 0) || 0;
      const paid = Number(p.paidAmount ?? 0) || 0;
      const due = r2(tot - paid);
      const dStr = p.dueDate || p.date || p.billDate || '';
      const age = daysBetween(dStr);
      const bucket = age <= 30 ? '0-30d' : age <= 60 ? '31-60d' : age <= 90 ? '61-90d' : '90+d';
      return {
        billNo: p.invoiceNumber || p.billNumber || p.id,
        vendor: p.vendorName || p.supplierName || '—',
        gstin: p.vendorGstin || p.gstin || '—',
        date: String(p.date || p.billDate || '').slice(0, 10),
        total: r2(tot),
        paid: r2(paid),
        due,
        age,
        bucket,
      };
    }).sort((a, b) => b.age - a.age);
  }, [purchases]);

  const apTotals = useMemo(() => {
    const b = { '0-30d': 0, '31-60d': 0, '61-90d': 0, '90+d': 0, total: 0 };
    apRows.forEach(r => { b[r.bucket] = r2(b[r.bucket] + r.due); b.total = r2(b.total + r.due); });
    return b;
  }, [apRows]);

  // ---- 2. Retention & GST Holdback Tracker ----
  const retentionRows = useMemo(() => {
    return (bills || []).filter(b => isReceivableDocument(b) && inRange(b.invoiceDate)).map(b => {
      const total = Number(b.totalAmount) || 0;
      const tax = Number(b.taxAmount ?? b.data?.totals?.totalTax ?? 0) || 0;
      const pays = Array.isArray(b.payments) ? b.payments.filter(p => p && !p.reversed && p.status !== 'reversed') : [];
      const cashReceived = r2(pays.filter(p => p.mode !== 'tds-adjustment').reduce((s, p) => s + (Number(p.amount) || 0), 0));
      const tdsDeducted = r2(pays.reduce((s, p) => s + (Number(p.tdsAmount) || 0), 0));
      const retentionHeld = r2(pays.reduce((s, p) => s + (Number(p.retentionAmount) || 0), 0));
      const totalSettled = pays.length ? r2(pays.reduce((s, p) => s + (Number(p.amount) || 0), 0)) : r2(Number(b.paidAmount) || 0);
      const stillOpen = r2(Math.max(0, total - totalSettled));
      return {
        invoiceNumber: b.invoiceNumber || b.id,
        client: b.clientName || b.data?.client?.name || '—',
        date: String(b.invoiceDate || '').slice(0, 10),
        total: r2(total),
        gst: r2(tax),
        cashReceived,
        tdsDeducted,
        retentionHeld,
        stillOpen,
        likelyGstHold: stillOpen > 0.5 && tax > 0.5 && Math.abs(stillOpen - tax) <= Math.max(10, tax * 0.05),
      };
    }).filter(r => r.stillOpen > 0.5 || r.retentionHeld > 0.01 || r.tdsDeducted > 0.01);
  }, [bills, from, to]);

  // ---- 3. TDS Summary (26AS Receivable & 26Q Payable) ----
  const tdsData = useMemo(() => {
    const receivable = [];
    const payable = [];
    (journals || []).forEach(j => {
      if (!inRange(j.date)) return;
      const lines = Array.isArray(j.lines) ? j.lines : (Array.isArray(j.entries) ? j.entries : []);
      lines.forEach(l => {
        const acc = String(l.account || '').toLowerCase();
        const dr = Number(l.debit) || 0;
        const cr = Number(l.credit) || 0;
        if (/tds\s*receivable|tds\s*asset|26as/.test(acc) && dr > 0.01) {
          receivable.push({ date: String(j.date || '').slice(0, 10), party: l.party || j.party || '—', narration: j.narration || '', amount: r2(dr) });
        }
        if (/tds\s*payable/.test(acc) && cr > 0.01) {
          payable.push({ date: String(j.date || '').slice(0, 10), party: l.party || j.party || '—', narration: j.narration || '', amount: r2(cr) });
        }
      });
    });
    // Also surface vendor TDS captured directly on Purchase Bills
    (purchases || []).filter(p => inRange(p.date || p.billDate) && Number(p.tdsAmount) > 0.01).forEach(p => {
      const amt = r2(p.tdsAmount);
      if (!payable.some(x => x.narration.includes(String(p.invoiceNumber || p.billNumber || p.id)))) {
        payable.push({ date: String(p.date || p.billDate || '').slice(0, 10), party: p.vendorName || p.supplierName || '—', narration: `Bill ${p.invoiceNumber || p.billNumber || p.id}${p.tdsSection ? ' · u/s ' + p.tdsSection : ''}`, amount: amt });
      }
    });
    return {
      receivable,
      payable,
      totalRec: r2(receivable.reduce((s, x) => s + x.amount, 0)),
      totalPay: r2(payable.reduce((s, x) => s + x.amount, 0)),
    };
  }, [journals, purchases, from, to]);

  // ---- 4. Cash Flow Statement (Cash/Bank GL + Operating Breakdown) ----
  const cashFlow = useMemo(() => {
    const isCashBank = (acc = '', id = '') => {
      const s = String(acc || '').toLowerCase();
      if (/\b(charge|fee|interest|commission|loan|overdraft)\b/.test(s)) return false;
      return id === 'acc_1210' || id === 'acc_1100' || id === 'acc_bank' || id === 'acc_cash' || /\bbank\b|\bcash\b/.test(s);
    };
    let opening = 0;
    let inflows = 0;
    let outflows = 0;
    let operatingIn = 0;
    let operatingOut = 0;
    let financingNet = 0;
    let investingNet = 0;
    const movements = [];

    (journals || []).forEach(j => {
      const dt = String(j.date || '').slice(0, 10);
      const lines = Array.isArray(j.lines) ? j.lines : (Array.isArray(j.entries) ? j.entries : []);
      let delta = 0;
      lines.forEach(l => {
        if (isCashBank(l.account, l.accountId)) {
          delta += (Number(l.debit) || 0) - (Number(l.credit) || 0);
        }
      });
      if (Math.abs(delta) < 0.01) return;
      if (from && dt && dt < from) {
        opening += delta;
        return;
      }
      if (to && dt && dt > to) return;
      const src = String(j.sourceType || j.type || '').toLowerCase();
      const narr = String(j.narration || '').toLowerCase();
      if (/capital|loan|owner|equity|drawing/.test(src + ' ' + narr)) {
        financingNet += delta;
      } else if (/asset|machinery|vehicle|equipment|computer/.test(narr)) {
        investingNet += delta;
      } else {
        if (delta > 0) operatingIn += delta;
        else operatingOut += Math.abs(delta);
      }
      if (delta > 0) inflows += delta;
      else outflows += Math.abs(delta);
      movements.push({ date: dt, narration: j.narration || j.sourceType || 'Entry', inAmt: delta > 0 ? r2(delta) : 0, outAmt: delta < 0 ? r2(Math.abs(delta)) : 0 });
    });

    const netOperating = r2(operatingIn - operatingOut);
    const netChange = r2(inflows - outflows);
    return {
      opening: r2(opening),
      operatingIn: r2(operatingIn),
      operatingOut: r2(operatingOut),
      netOperating,
      investingNet: r2(investingNet),
      financingNet: r2(financingNet),
      inflows: r2(inflows),
      outflows: r2(outflows),
      netChange,
      closing: r2(opening + netChange),
      movements: movements.slice(-25).reverse(),
      receiptCount: (receipts || []).filter(r => !r.isReversed && r.status !== 'reversed' && inRange(r.date)).length,
      expenseCount: (expenses || []).filter(e => inRange(e.date)).length,
    };
  }, [journals, receipts, expenses, from, to]);

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {[
          { k: 'ap-aging', l: 'AP Aging (Payables)' },
          { k: 'retention', l: 'Retention & GST Holdbacks' },
          { k: 'tds', l: 'TDS Summary (26AS / 26Q)' },
          { k: 'cashflow', l: 'Cash Flow Statement' },
        ].map(t => (
          <button key={t.k} type="button" className={`btn btn-sm ${sub === t.k ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setSub(t.k)}>
            {t.l}
          </button>
        ))}
      </div>

      {sub === 'ap-aging' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 }}>
            {[['0-30d', '0–30 Days'], ['31-60d', '31–60 Days'], ['61-90d', '61–90 Days'], ['90+d', '90+ Days'], ['total', 'Total AP Due']].map(([k, lbl]) => (
              <div key={k} className="glass-panel" style={{ padding: '10px 12px' }}>
                <div style={{ fontSize: 11, color: '#64748b' }}>{lbl}</div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem', color: k === '90+d' && apTotals[k] > 0 ? '#dc2626' : undefined }}>{formatCurrency(apTotals[k])}</div>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadCsv('ap-aging.csv', apRows, ['billNo', 'vendor', 'gstin', 'date', 'total', 'paid', 'due', 'age', 'bucket'])}>CSV</button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadExcel('ap-aging.xlsx', apRows, ['billNo', 'vendor', 'gstin', 'date', 'total', 'paid', 'due', 'age', 'bucket'], 'AP Aging')}>Excel</button>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadTablePdf('AP Aging (Vendor Payables)', apRows, ['billNo', 'vendor', 'gstin', 'date', 'total', 'paid', 'due', 'age', 'bucket'], 'ap-aging.pdf')}>PDF</button>
          </div>
          <table className="data-table" style={{ width: '100%' }}>
            <thead><tr><th>Bill No</th><th>Vendor</th><th>GSTIN</th><th>Date</th><th className="text-end">Total</th><th className="text-end">Paid</th><th className="text-end">Due</th><th className="text-end">Days</th><th>Bucket</th></tr></thead>
            <tbody>
              {apRows.map((r, i) => (
                <tr key={i}>
                  <td>{r.billNo}</td><td>{r.vendor}</td><td style={{ fontFamily: 'monospace', fontSize: 11 }}>{r.gstin}</td><td>{r.date}</td>
                  <td className="text-end">{formatCurrency(r.total)}</td><td className="text-end">{formatCurrency(r.paid)}</td>
                  <td className="text-end" style={{ fontWeight: 600 }}>{formatCurrency(r.due)}</td><td className="text-end">{r.age}</td><td>{r.bucket}</td>
                </tr>
              ))}
              {!apRows.length && <tr><td colSpan={9} style={{ textAlign: 'center', color: '#94a3b8' }}>No unpaid vendor bills.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {sub === 'retention' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 8 }}>
            <span className="text-muted" style={{ fontSize: 12 }}>Tracks open invoices, TDS deducted, retention held &amp; likely GST holdbacks ({profile?.businessName || 'Active Company'}).</span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadCsv('retention-gst-holdbacks.csv', retentionRows, ['invoiceNumber', 'client', 'date', 'total', 'gst', 'cashReceived', 'tdsDeducted', 'retentionHeld', 'stillOpen', 'likelyGstHold'])}>CSV</button>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadExcel('retention-gst-holdbacks.xlsx', retentionRows, ['invoiceNumber', 'client', 'date', 'total', 'gst', 'cashReceived', 'tdsDeducted', 'retentionHeld', 'stillOpen', 'likelyGstHold'], 'Retention')}>Excel</button>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadTablePdf('Retention & GST Holdbacks', retentionRows, ['invoiceNumber', 'client', 'date', 'total', 'gst', 'cashReceived', 'tdsDeducted', 'retentionHeld', 'stillOpen'], 'retention-gst-holdbacks.pdf')}>PDF</button>
            </div>
          </div>
          <table className="data-table" style={{ width: '100%' }}>
            <thead><tr><th>Invoice</th><th>Client</th><th>Date</th><th className="text-end">Total</th><th className="text-end">GST</th><th className="text-end">Cash Recd</th><th className="text-end">TDS</th><th className="text-end">Retention</th><th className="text-end">Still Open</th></tr></thead>
            <tbody>
              {retentionRows.map((r, i) => (
                <tr key={i} style={r.likelyGstHold ? { background: '#fffbeb' } : undefined}>
                  <td>{r.invoiceNumber}{r.likelyGstHold ? <span title="Open balance closely matches invoice GST" style={{ marginLeft: 6, fontSize: 10, padding: '1px 5px', borderRadius: 4, background: '#fef3c7', color: '#92400e', fontWeight: 600 }}>GST?</span> : null}</td>
                  <td>{r.client}</td><td>{r.date}</td>
                  <td className="text-end">{formatCurrency(r.total)}</td><td className="text-end">{formatCurrency(r.gst)}</td>
                  <td className="text-end">{formatCurrency(r.cashReceived)}</td><td className="text-end">{formatCurrency(r.tdsDeducted)}</td>
                  <td className="text-end">{formatCurrency(r.retentionHeld)}</td><td className="text-end" style={{ fontWeight: 600 }}>{formatCurrency(r.stillOpen)}</td>
                </tr>
              ))}
              {!retentionRows.length && <tr><td colSpan={9} style={{ textAlign: 'center', color: '#94a3b8' }}>No open balances, TDS, or retention holdbacks in selected period.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {sub === 'tds' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10, marginBottom: 12 }}>
            <div className="glass-panel" style={{ padding: 12 }}>
              <div style={{ fontSize: 12, color: '#64748b' }}>TDS Receivable (Form 26AS / AIS Claim)</div>
              <div style={{ fontWeight: 700, fontSize: '1.25rem', color: '#059669' }}>{formatCurrency(tdsData.totalRec)}</div>
            </div>
            <div className="glass-panel" style={{ padding: 12 }}>
              <div style={{ fontSize: 12, color: '#64748b' }}>TDS Payable (Form 26Q Liability)</div>
              <div style={{ fontWeight: 700, fontSize: '1.25rem', color: '#dc2626' }}>{formatCurrency(tdsData.totalPay)}</div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
            <div className="glass-panel" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong>TDS Receivable (Deducted by Clients)</strong>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadCsv('tds-receivable-26as.csv', tdsData.receivable, ['date', 'party', 'narration', 'amount'])}>CSV</button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadExcel('tds-receivable-26as.xlsx', tdsData.receivable, ['date', 'party', 'narration', 'amount'], 'TDS 26AS')}>Excel</button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadTablePdf('TDS Receivable (26AS / AIS)', tdsData.receivable, ['date', 'party', 'narration', 'amount'], 'tds-receivable-26as.pdf')}>PDF</button>
                </div>
              </div>
              <table className="data-table" style={{ width: '100%' }}>
                <thead><tr><th>Date</th><th>Party</th><th>Narration</th><th className="text-end">Amount</th></tr></thead>
                <tbody>
                  {tdsData.receivable.map((x, i) => <tr key={i}><td>{x.date}</td><td>{x.party}</td><td style={{ fontSize: 12 }}>{x.narration}</td><td className="text-end">{formatCurrency(x.amount)}</td></tr>)}
                  {!tdsData.receivable.length && <tr><td colSpan={4} style={{ color: '#94a3b8' }}>No TDS Receivable entries yet.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="glass-panel" style={{ padding: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
                <strong>TDS Payable (Deducted from Vendors)</strong>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadCsv('tds-payable-26q.csv', tdsData.payable, ['date', 'party', 'narration', 'amount'])}>CSV</button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadExcel('tds-payable-26q.xlsx', tdsData.payable, ['date', 'party', 'narration', 'amount'], 'TDS 26Q')}>Excel</button>
                  <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadTablePdf('TDS Payable (Form 26Q)', tdsData.payable, ['date', 'party', 'narration', 'amount'], 'tds-payable-26q.pdf')}>PDF</button>
                </div>
              </div>
              <table className="data-table" style={{ width: '100%' }}>
                <thead><tr><th>Date</th><th>Party</th><th>Narration</th><th className="text-end">Amount</th></tr></thead>
                <tbody>
                  {tdsData.payable.map((x, i) => <tr key={i}><td>{x.date}</td><td>{x.party}</td><td style={{ fontSize: 12 }}>{x.narration}</td><td className="text-end">{formatCurrency(x.amount)}</td></tr>)}
                  {!tdsData.payable.length && <tr><td colSpan={4} style={{ color: '#94a3b8' }}>No TDS Payable entries yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {sub === 'cashflow' && (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 10, marginBottom: 14 }}>
            <div className="glass-panel" style={{ padding: 12 }}><div style={{ fontSize: 11, color: '#64748b' }}>Opening Cash &amp; Bank</div><div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{formatCurrency(cashFlow.opening)}</div></div>
            <div className="glass-panel" style={{ padding: 12 }}><div style={{ fontSize: 11, color: '#64748b' }}>Operating Cash Flow</div><div style={{ fontWeight: 700, fontSize: '1.1rem', color: cashFlow.netOperating >= 0 ? '#059669' : '#dc2626' }}>{formatCurrency(cashFlow.netOperating)}</div></div>
            <div className="glass-panel" style={{ padding: 12 }}><div style={{ fontSize: 11, color: '#64748b' }}>Investing Cash Flow</div><div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{formatCurrency(cashFlow.investingNet)}</div></div>
            <div className="glass-panel" style={{ padding: 12 }}><div style={{ fontSize: 11, color: '#64748b' }}>Financing Cash Flow</div><div style={{ fontWeight: 700, fontSize: '1.1rem' }}>{formatCurrency(cashFlow.financingNet)}</div></div>
            <div className="glass-panel" style={{ padding: 12 }}><div style={{ fontSize: 11, color: '#64748b' }}>Closing Cash &amp; Bank</div><div style={{ fontWeight: 700, fontSize: '1.1rem', color: '#1d4ed8' }}>{formatCurrency(cashFlow.closing)}</div></div>
          </div>
          <div className="glass-panel" style={{ padding: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
              <strong>Recent Cash &amp; Bank Movements ({cashFlow.receiptCount} receipts · {cashFlow.expenseCount} expenses in range)</strong>
              <div style={{ display: 'flex', gap: 4 }}>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadCsv('cash-flow.csv', cashFlow.movements, ['date', 'narration', 'inAmt', 'outAmt'])}>CSV</button>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadExcel('cash-flow.xlsx', cashFlow.movements, ['date', 'narration', 'inAmt', 'outAmt'], 'Cash Flow')}>Excel</button>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => downloadTablePdf('Cash Flow Movements', cashFlow.movements, ['date', 'narration', 'inAmt', 'outAmt'], 'cash-flow.pdf')}>PDF</button>
              </div>
            </div>
            <table className="data-table" style={{ width: '100%' }}>
              <thead><tr><th>Date</th><th>Narration</th><th className="text-end">Inflow</th><th className="text-end">Outflow</th></tr></thead>
              <tbody>
                {cashFlow.movements.map((m, i) => (
                  <tr key={i}>
                    <td>{m.date}</td><td>{m.narration}</td>
                    <td className="text-end" style={{ color: m.inAmt ? '#059669' : undefined }}>{m.inAmt ? formatCurrency(m.inAmt) : '—'}</td>
                    <td className="text-end" style={{ color: m.outAmt ? '#dc2626' : undefined }}>{m.outAmt ? formatCurrency(m.outAmt) : '—'}</td>
                  </tr>
                ))}
                {!cashFlow.movements.length && <tr><td colSpan={4} style={{ color: '#94a3b8' }}>No bank/cash journal movements in selected period.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
