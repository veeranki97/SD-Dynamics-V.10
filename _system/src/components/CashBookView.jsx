import { useState, useEffect, useMemo } from 'react';
import { Banknote, TrendingUp, TrendingDown, Wallet, ArrowLeftRight, Search, CalendarDays, Landmark } from 'lucide-react';
import { getAllReceipts, getAllBills, getAllExpenses, getProfile, getAllJournals, getAllAccounts } from '../store';
import { formatCurrency, belongsToProfile, localToday } from '../utils';
import { filterJournalsByProfile } from '../utils/ledger';
import { effectiveGlJournals } from '../utils/glPosting';
import { toast } from './Toast';
import PageHeader from './PageHeader';
import BankFeedView from './BankFeedView';

function openPrintHtml(html, title) {
  const t = String(title || 'Cash-Book').replace(/[/\\?%*:|"<>]/g, '-');
  let iframe = document.getElementById('sd-cashbook-print-frame');
  if (!iframe) {
    iframe = document.createElement('iframe');
    iframe.id = 'sd-cashbook-print-frame';
    document.body.appendChild(iframe);
  }
  iframe.style.cssText = 'position:fixed;left:0;top:0;width:210mm;height:297mm;opacity:0;z-index:-1;pointer-events:none;border:0';
  const prevTitle = document.title;
  try { document.title = t; } catch (_) {}
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    try { document.title = prevTitle; } catch (_) {}
    toast('Print frame unavailable', 'error');
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
  try { doc.title = t; } catch (_) {}
  const restore = () => { try { document.title = prevTitle; } catch (_) {} };
  setTimeout(() => {
    try {
      const win = iframe.contentWindow;
      if (win) {
        try { win.onafterprint = restore; } catch (_) {}
        win.focus();
        win.print();
      }
    } catch (e) {
      console.error(e);
      restore();
    }
    setTimeout(restore, 60000);
  }, 300);
}


/**
 * Chronological cash book with opening balance + running balance.
 * Opening balance stored in localStorage key freegstbill_cashbook_ob
 */
function exportCashCsv(rows) {
  const cols = ['date', 'type', 'name', 'ref', 'inflow', 'outflow', 'balance'];
  const lines = [cols.join(',')].concat((rows || []).map(r =>
    cols.map(c => {
      const s = r[c] == null ? '' : String(r[c]);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }).join(',')
  ));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = 'cash-book.csv';
  a.click();
}


function exportCashPdf({ title, subtitle, company, rows, mode, dayDate, closing }) {
  // Direct PDF download (jsPDF) — no print dialog
  import('jspdf').then(({ jsPDF }) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const mx = 12;
    let y = 14;
    const companyName = (company && (company.businessName || company.name)) || 'Business';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(String(companyName).slice(0, 60), pageW / 2, y, { align: 'center' });
    y += 6;
    doc.setFontSize(11);
    doc.text(String(subtitle || title || 'CASHBOOK LEDGER'), pageW / 2, y, { align: 'center' });
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(80);
    doc.text('Account: ' + (mode === 'daybook' ? 'Day Book' : 'Cash & Bank (1100 / 1210)'), mx, y);
    doc.text('Generated: ' + new Date().toLocaleString('en-IN'), pageW - mx, y, { align: 'right' });
    y += 4;
    if (closing != null) {
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(0);
      doc.text('Closing balance: ' + Number(closing).toLocaleString('en-IN', { minimumFractionDigits: 2 }), pageW - mx, y, { align: 'right' });
      y += 5;
    }
    doc.setDrawColor(30); doc.setLineWidth(0.3);
    doc.line(mx, y, pageW - mx, y);
    y += 6;
    const cols = [
      { k: 'date', h: 'Date', w: 22 },
      { k: 'name', h: 'Party / Particulars', w: 55 },
      { k: 'type', h: 'Type', w: 22 },
      { k: 'inflow', h: 'Money In', w: 28 },
      { k: 'outflow', h: 'Money Out', w: 28 },
      { k: 'balance', h: 'Running Bal', w: 28 },
    ];
    const drawHeader = () => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(40);
      let x = mx;
      cols.forEach(c => { doc.text(c.h, x, y); x += c.w; });
      y += 2;
      doc.setDrawColor(180); doc.setLineWidth(0.2);
      doc.line(mx, y, pageW - mx, y);
      y += 4;
    };
    drawHeader();
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(20);
    const fmt = (n) => (n == null || n === '' || Number(n) === 0) ? '—' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    (rows || []).forEach((r) => {
      if (y > pageH - 16) {
        doc.addPage();
        y = 14;
        drawHeader();
        doc.setFont('helvetica', 'normal');
      }
      let x = mx;
      const vals = [
        String(r.date || '').slice(0, 12),
        String(r.name || r.party || r.particulars || '').slice(0, 36),
        String(r.type || '').slice(0, 14),
        fmt(r.inflow),
        fmt(r.outflow),
        fmt(r.balance),
      ];
      vals.forEach((v, i) => {
        const align = i >= 3 ? { align: 'right' } : undefined;
        const tx = i >= 3 ? x + cols[i].w - 1 : x;
        doc.text(String(v), tx, y, align);
        x += cols[i].w;
      });
      y += 5;
    });
    y += 4;
    doc.setFontSize(7);
    doc.setTextColor(120);
    doc.text('Computer-generated from SD Dynamics · No signature required', pageW / 2, Math.min(y, pageH - 10), { align: 'center' });
    const fname = String(title || (mode === 'day' ? 'Day-Book' : 'Cash-Book')).replace(/[/\\?%*:|"<>]/g, '-') + '.pdf';
    doc.save(fname);
  }).catch((e) => {
    console.error(e);
    toast('PDF export failed', 'error');
  });
}


export default function CashBookView({ embedded = false } = {}) {
  const [receipts, setReceipts] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [bills, setBills] = useState([]);
  const [journals, setJournals] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [profile, setProfile] = useState({});
  const [ob, setOb] = useState(() => {
    try { return Number(localStorage.getItem('freegstbill_cashbook_ob') || 0); } catch { return 0; }
  });
  const [tab, setTab] = useState('ledger');
  const [searchText, setSearchText] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dayDate, setDayDate] = useState(() => (typeof localToday === 'function' ? localToday() : new Date().toISOString().slice(0, 10)));
  const [obDate, setObDate] = useState(() => {
    try { return localStorage.getItem('freegstbill_cashbook_ob_date') || '2024-04-01'; } catch { return '2024-04-01'; }
  });

  const obKeys = (p) => {
    const isPrim = !p || p.isPrimaryProfile !== false;
    const scope = String(p?.id || p?.profileId || p?.gstin || 'default').replace(/[^a-z0-9_-]/gi, '_');
    return isPrim
      ? { bal: 'freegstbill_cashbook_ob', date: 'freegstbill_cashbook_ob_date' }
      : { bal: `freegstbill_cashbook_ob_${scope}`, date: `freegstbill_cashbook_ob_date_${scope}` };
  };

  useEffect(() => {
    (async () => {
      try {
        const [r, e, b, p, j, acc] = await Promise.all([
          getAllReceipts(), getAllExpenses(), getAllBills(), getProfile(), getAllJournals().catch(() => []),
          getAllAccounts().catch(() => [])
        ]);
        setProfile(p || {});
        try {
          const ks = obKeys(p);
          setOb(Number(localStorage.getItem(ks.bal) || 0));
          setObDate(localStorage.getItem(ks.date) || '2024-04-01');
        } catch { /* ignore */ }
        setReceipts((r || []).filter(x => belongsToProfile(x, p)));
        setExpenses((e || []).filter(x => belongsToProfile(x, p)));
        setBills((b || []).filter(x => belongsToProfile(x, p)));
        setJournals(j || []);
        setAccounts(Array.isArray(acc) ? acc : []);
      } catch {
        toast('Failed to load cash book data', 'error');
      }
    })();
  }, []);

  const rows = useMemo(() => {
    // Single source of truth: Journal only (same as General Ledger).
    // Receipts/expenses without a journal no longer appear here — prevents
    // "cash book shows payment, ledger does not" drift.
    // Cash/Bank source of truth: journal lines on cash|bank accounts
    // (name match OR accountId mapped to CoA accountType cash/bank).
    const cashBankIds = new Set();
    (accounts || []).forEach(a => {
      const t = String(a.accountType || '').toLowerCase();
      if (t === 'cash' || t === 'bank') cashBankIds.add(a.id);
      if (a.code === '1100' || a.code === '1210') cashBankIds.add(a.id);
    });
    const isCashBankLine = (e) => {
      if (e.accountId && cashBankIds.has(e.accountId)) return true;
      const code = String(e.accountCode || '').trim();
      if (code === '1100' || code === '1210') return true;
      const acc = String(e.account || '').trim();
      if (/\b(charge|fee|interest|commission|loan|overdraft)\b/i.test(acc)) return false;
      return /^(cash|cash-in-hand|petty cash|bank|primary operating bank|cash\/bank)$/i.test(acc)
        || /^(1100|1210)\s*[—-]/i.test(acc);
    };
    const entries = [];
    const journalList = effectiveGlJournals(filterJournalsByProfile(journals || [], profile));
    journalList.forEach(j => {
      // activeGlJournals already drops reversed originals that have a reverse batch
      (j.entries || []).forEach(e => {
        if (!isCashBankLine(e)) return;
        const dr = Math.round((Number(e.debit) || 0) * 100) / 100;
        const cr = Math.round((Number(e.credit) || 0) * 100) / 100;
        if (dr < 0.005 && cr < 0.005) return;
        // P2: human document number only — never internal pay_/jnl_ hashes
        // Voucher no: receipts always prefer REC/ over linked invoice number
        let invRef = '';
        const isReceipt = j.sourceType === 'receipt' || j.refType === 'receipt' || j.refType === 'payment' || j.refType === 'advance'
          || (j.narration && /\bREC\//i.test(String(j.narration)));
        if (isReceipt) {
          invRef = j.receiptNumber || j.receiptNo || j.refLabel || '';
          if (!invRef && j.narration) {
            const mRec = String(j.narration).match(/\bREC\/[\d-]+\/\d+\b/i);
            if (mRec) invRef = mRec[0];
          }
        }
        if (!invRef) {
          invRef = j.refLabel || j.againstInvoice || j.invoiceNumber || '';
        }
        if (!invRef && j.refType === 'expense') invRef = j.narration || '';
        if (!invRef && j.refId && !/^pay_|^jnl_|^rcpt_/i.test(String(j.refId))) invRef = String(j.refId);
        if (!invRef && j.narration) {
          const m2 = String(j.narration).match(/\bREC\/[\d-]+\/\d+\b/i);
          if (m2) invRef = m2[0];
        }
        if (!invRef) invRef = (j.narration || '').split('—')[0].trim().slice(0, 40);
        entries.push({
          date: j.date,
          type: j.refType === 'payment-reversal' ? 'Reversal'
            : (j.sourceType === 'receipt' || j.refType === 'receipt' || j.refType === 'payment' || j.refType === 'advance') ? 'Receipt'
            : (j.sourceType === 'expense' || j.refType === 'expense') ? 'Expense'
            : (j.sourceType === 'purchase' || j.refType === 'purchase') ? 'Purchase'
            : (dr > 0 ? 'Inflow' : 'Outflow'),
          ref: invRef || j.narration || '',
          name: j.party || j.clientName || e.party || '',
          inflow: dr > 0 ? dr : 0,
          outflow: cr > 0 ? cr : 0,
        });
      });
    });
    entries.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    let bal = Number(ob) || 0;
    return entries
      .filter(e => !obDate || !e.date || e.date >= obDate)
      .map(e => {
        bal = bal + e.inflow - e.outflow;
        return { ...e, balance: bal };
      });
  }, [journals, accounts, profile, ob, obDate]);

  const saveOb = () => {
    const ks = obKeys(profile);
    localStorage.setItem(ks.bal, String(ob));
    localStorage.setItem(ks.date, obDate);
    toast('Opening balance saved', 'success');
  };

  const closing = rows.length ? rows[rows.length - 1].balance : Number(ob) || 0;
  const totalIn = rows.reduce((sum, row) => sum + (Number(row.inflow) || 0), 0);
  const totalOut = rows.reduce((sum, row) => sum + (Number(row.outflow) || 0), 0);
  const netMovement = totalIn - totalOut;
  const filteredRows = rows.filter(row => {
    const q = searchText.trim().toLowerCase();
    const matchesSearch = !q || [row.date, row.type, row.ref, row.name].some(value => String(value || '').toLowerCase().includes(q));
    const matchesType = typeFilter === 'all' || (typeFilter === 'in' ? row.inflow > 0 : typeFilter === 'out' ? row.outflow > 0 : row.type === typeFilter);
    return matchesSearch && matchesType;
  });
  const cashBookCardStyle = {
    background: 'var(--surface, #fff)', border: '1px solid var(--border, #e2e8f0)',
    borderRadius: 14, padding: '16px 18px', minWidth: 0, boxShadow: '0 2px 8px rgba(15,23,42,0.035)'
  };
  const cashBookLabelStyle = { color: 'var(--text-muted, #64748b)', fontSize: 12, fontWeight: 600, letterSpacing: '0.035em', textTransform: 'uppercase' };
  const cashBookValueStyle = { marginTop: 8, fontSize: 'clamp(18px, 2vw, 25px)', fontWeight: 750, letterSpacing: '-0.035em', color: 'var(--text-primary, #0f172a)', overflowWrap: 'anywhere' };
  const cashBookIconStyle = { width: 38, height: 38, borderRadius: 11, display: 'grid', placeItems: 'center', background: '#eff6ff', color: '#1d4ed8', flexShrink: 0 };

  return (
    <div className={embedded ? '' : 'page'}>
      {!embedded && (
        <PageHeader
          icon={<Banknote size={20} />}
          title="Cash Book"
          subtitle="Running balance from Journal (Bank/Cash) — receipts = money in, expenses/payments = money out. Same source as General Ledger."
        >
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportCashCsv(rows)}>Export CSV</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
            let company = 'SAI DURGA';
            try { const p = await getProfile(); company = p?.businessName || p?.name || company; } catch (_) {}
            if (tab === 'day') {
              const dayRows = rows.filter(r => r.date === dayDate);
              exportCashPdf({
                title: `Day-Book-${String(dayDate || '').slice(0, 10) || 'all'}`,
                subtitle: 'VOUCHER LOG (DAY BOOK)',
                company, rows: dayRows, mode: 'day', dayDate,
              });
            } else {
              exportCashPdf({ title: 'Cash Book', subtitle: 'CASHBOOK LEDGER', company, rows, mode: 'ledger', closing });
            }
          }}>{tab === 'day' ? 'Export Day Book PDF' : 'Export Cash Book PDF'}</button>
        </PageHeader>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, margin: '4px 0 14px' }}>
        <div style={{ display: 'flex', gap: 8, padding: 5, borderRadius: 12, background: 'var(--surface-muted, #f1f5f9)', width: 'fit-content', maxWidth: '100%' }}>
          <button type="button" className={`btn ${tab === 'ledger' ? 'btn-primary' : 'btn-secondary'}`} style={{ borderRadius: 9, minHeight: 36 }} onClick={() => setTab('ledger')}><Landmark size={15} style={{ marginRight: 7, verticalAlign: 'text-bottom' }} />Bank Ledger</button>
          <button type="button" className={`btn ${tab === 'day' ? 'btn-primary' : 'btn-secondary'}`} style={{ borderRadius: 9, minHeight: 36 }} onClick={() => setTab('day')}><CalendarDays size={15} style={{ marginRight: 7, verticalAlign: 'text-bottom' }} />Day Book</button>
          <button type="button" className={`btn ${tab === 'bankfeed' ? 'btn-primary' : 'btn-secondary'}`} style={{ borderRadius: 9, minHeight: 36 }} onClick={() => setTab('bankfeed')}>Bank Feed</button>
        </div>
        {embedded && tab !== 'bankfeed' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportCashCsv(rows)}>Export CSV</button>
            <button type="button" className="btn btn-primary btn-sm" onClick={async () => {
              let company = profile?.businessName || 'SAI DURGA';
              if (tab === 'day') {
                const dayRows = rows.filter(r => r.date === dayDate);
                exportCashPdf({ title: `Day-Book-${String(dayDate || '').slice(0, 10) || 'all'}`, subtitle: 'VOUCHER LOG (DAY BOOK)', company, rows: dayRows, mode: 'day', dayDate });
              } else {
                exportCashPdf({ title: 'Cash Book', subtitle: 'CASHBOOK LEDGER', company, rows, mode: 'ledger', closing });
              }
            }}>{tab === 'day' ? 'Export Day Book PDF' : 'Export Cash Book PDF'}</button>
          </div>
        )}
      </div>

      {tab === 'bankfeed' && (
        <div style={{ marginTop: 4 }}>
          <BankFeedView embedded />
        </div>
      )}

      {tab !== 'bankfeed' && (tab === 'ledger' ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 205px), 1fr))', gap: 10, marginBottom: 14 }}>
          <div style={cashBookCardStyle}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div><div style={cashBookLabelStyle}>Closing balance</div><div style={cashBookValueStyle}>{formatCurrency(closing)}</div><div style={{ color: 'var(--text-muted, #64748b)', fontSize: 12, marginTop: 5 }}>Balance after latest entry</div></div>
              <div style={cashBookIconStyle}><Wallet size={19} /></div>
            </div>
          </div>
          <div style={cashBookCardStyle}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div><div style={cashBookLabelStyle}>Total money in</div><div style={{ ...cashBookValueStyle, color: '#047857' }}>{formatCurrency(totalIn)}</div><div style={{ color: 'var(--text-muted, #64748b)', fontSize: 12, marginTop: 5 }}>Cash and bank debits</div></div>
              <div style={{ ...cashBookIconStyle, background: '#ecfdf5', color: '#047857' }}><TrendingUp size={19} /></div>
            </div>
          </div>
          <div style={cashBookCardStyle}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div><div style={cashBookLabelStyle}>Total money out</div><div style={{ ...cashBookValueStyle, color: '#b91c1c' }}>{formatCurrency(totalOut)}</div><div style={{ color: 'var(--text-muted, #64748b)', fontSize: 12, marginTop: 5 }}>Cash and bank credits</div></div>
              <div style={{ ...cashBookIconStyle, background: '#fef2f2', color: '#b91c1c' }}><TrendingDown size={19} /></div>
            </div>
          </div>
          <div style={cashBookCardStyle}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div><div style={cashBookLabelStyle}>Net movement</div><div style={{ ...cashBookValueStyle, color: netMovement >= 0 ? '#047857' : '#b91c1c' }}>{netMovement > 0 ? '+' : ''}{formatCurrency(netMovement)}</div><div style={{ color: 'var(--text-muted, #64748b)', fontSize: 12, marginTop: 5 }}>{rows.length} ledger {rows.length === 1 ? 'entry' : 'entries'}</div></div>
              <div style={{ ...cashBookIconStyle, background: '#f5f3ff', color: '#6d28d9' }}><ArrowLeftRight size={19} /></div>
            </div>
          </div>
        </div>
      ) : (() => {
        const dayRows = rows.filter(r => r.date === dayDate);
        const tin = dayRows.reduce((sum, row) => sum + (Number(row.inflow) || 0), 0);
        const tout = dayRows.reduce((sum, row) => sum + (Number(row.outflow) || 0), 0);
        const priorRows = rows.filter(row => row.date <= dayDate);
        const dayClosing = priorRows.length ? priorRows[priorRows.length - 1].balance : Number(ob) || 0;
        const cards = [
          { label: 'Money in · selected day', value: tin, color: '#047857', icon: <TrendingUp size={19} />, hint: `${dayRows.length} voucher${dayRows.length === 1 ? '' : 's'} on this date` },
          { label: 'Money out · selected day', value: tout, color: '#b91c1c', icon: <TrendingDown size={19} />, hint: 'Payments and expenses for this date' },
          { label: 'Net movement · selected day', value: tin - tout, color: tin - tout >= 0 ? '#047857' : '#b91c1c', icon: <ArrowLeftRight size={19} />, hint: `Closing balance: ${formatCurrency(dayClosing)}` },
        ];
        return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 205px), 1fr))', gap: 10, marginBottom: 14 }}>
          {cards.map(card => <div key={card.label} style={cashBookCardStyle}>
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div><div style={cashBookLabelStyle}>{card.label}</div><div style={{ ...cashBookValueStyle, color: card.color }}>{formatCurrency(card.value)}</div><div style={{ color: 'var(--text-muted, #64748b)', fontSize: 12, marginTop: 5 }}>{card.hint}</div></div>
              <div style={{ ...cashBookIconStyle, background: card.color === '#047857' ? '#ecfdf5' : card.color === '#b91c1c' ? '#fef2f2' : '#f5f3ff', color: card.color }}>{card.icon}</div>
            </div>
          </div>)}
        </div>;
      })())}

      {tab !== 'bankfeed' && tab === 'day' && (() => {
        const dayRows = rows.filter(r => r.date === dayDate);
        const tin = dayRows.reduce((s, r) => s + r.inflow, 0);
        const tout = dayRows.reduce((s, r) => s + r.outflow, 0);
        return (
          <div className="list-module-toolbar glass-panel mb-3" style={{ padding: '10px 14px', borderRadius: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div className="form-group" style={{ maxWidth: 240, marginBottom: 0 }}>
              <label className="form-label"><CalendarDays size={14} style={{ marginRight: 6, verticalAlign: 'text-bottom' }} />Report date</label>
              <input type="date" className="form-input" value={dayDate} onChange={e => setDayDate(e.target.value)} />
            </div>
            <span style={{ color: 'var(--text-muted, #64748b)', fontSize: 12 }}>Daily totals are shown above for the selected date.</span>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Type</th><th>Ref</th><th>Particulars</th>
                  <th className="text-end">In</th><th className="text-end">Out</th>
                </tr>
              </thead>
              <tbody>
                {dayRows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.type}</td>
                    <td>{r.ref}</td>
                    <td>{r.name}</td>
                    <td className="text-end">{r.inflow ? formatCurrency(r.inflow) : '—'}</td>
                    <td className="text-end">{r.outflow ? formatCurrency(r.outflow) : '—'}</td>
                  </tr>
                ))}
                {dayRows.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: 'center' }}>No vouchers this day</td></tr>
                )}
              </tbody>
            </table>
          </div>
        );
      })()}

      {tab !== 'bankfeed' && tab === 'ledger' && (
        <>
          <div className="list-module glass-panel" style={{
            display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center',
            padding: '0.65rem 1rem', marginBottom: '0.75rem',
          }}>
            <label className="form-label" style={{ margin: 0, whiteSpace: 'nowrap' }}>Opening balance (₹)</label>
            <input type="number" className="form-input" style={{ width: 140, margin: 0 }}
              value={ob} onChange={e => setOb(Number(e.target.value) || 0)} />
            <label className="form-label" style={{ margin: 0, whiteSpace: 'nowrap' }}>As of</label>
            <input type="date" className="form-input" style={{ width: 150, margin: 0 }}
              value={obDate} onChange={e => setObDate(e.target.value)} />
            <button type="button" className="btn btn-primary btn-sm" onClick={saveOb}>Save OB</button>
            <div style={{ marginLeft: 'auto', fontWeight: 700, fontSize: '0.95rem' }}>
              Closing: {formatCurrency(closing)}
            </div>
          </div>

          <div className="list-module glass-panel" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '12px 14px', marginBottom: 12, borderRadius: 12 }}>
            <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 180 }}>
              <Search size={16} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted, #64748b)' }} />
              <input type="search" className="form-input" placeholder="Search date, voucher, party or type…" aria-label="Search cash book entries" value={searchText} onChange={e => setSearchText(e.target.value)} style={{ width: '100%', paddingLeft: 36, margin: 0 }} />
            </div>
            <select className="form-input" aria-label="Filter cash book entries" value={typeFilter} onChange={e => setTypeFilter(e.target.value)} style={{ width: 'auto', minWidth: 155, margin: 0 }}>
              <option value="all">All movements</option>
              <option value="in">Money in</option>
              <option value="out">Money out</option>
              <option value="Receipt">Receipts</option>
              <option value="Expense">Expenses</option>
              <option value="Reversal">Reversals</option>
              <option value="Inflow">Other inflows</option>
              <option value="Outflow">Other outflows</option>
            </select>
            <span style={{ fontSize: 12, color: 'var(--text-muted, #64748b)', whiteSpace: 'nowrap' }}>Showing {filteredRows.length} of {rows.length}</span>
          </div>

          <div style={{ overflowX: 'auto', border: '1px solid var(--border, #e2e8f0)', borderRadius: 12, background: 'var(--surface, #fff)' }}>
            <table className="data-table" style={{ width: '100%', margin: 0 }}>
              <thead>
                <tr>
                  <th style={{ whiteSpace: 'nowrap' }}>Date</th><th>Type</th><th>Voucher / Ref</th><th>Party / Particulars</th>
                  <th className="text-end">Money in</th><th className="text-end">Money out</th><th className="text-end">Running balance</th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ background: '#f8fafc' }}>
                  <td colSpan={4}><strong>Opening balance</strong></td>
                  <td></td><td></td>
                  <td className="text-end"><strong>{formatCurrency(ob)}</strong></td>
                </tr>
                {filteredRows.map((r, i) => (
                  <tr key={i}>
                    <td>{r.date}</td>
                    <td>{r.type}</td>
                    <td>{r.ref}</td>
                    <td>{r.name}</td>
                    <td className="text-end" style={{ color: '#059669' }}>{r.inflow ? formatCurrency(r.inflow) : '—'}</td>
                    <td className="text-end" style={{ color: '#dc2626' }}>{r.outflow ? formatCurrency(r.outflow) : '—'}</td>
                    <td className="text-end"><strong>{formatCurrency(r.balance)}</strong></td>
                  </tr>
                ))}
                {filteredRows.length === 0 && (
                  <tr><td colSpan={7} style={{ textAlign: 'center', color: '#94a3b8', padding: '28px 12px' }}>{rows.length === 0 ? 'No movements after OB date' : 'No entries match your search or filter'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
