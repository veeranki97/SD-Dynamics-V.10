import { useState, useEffect, useMemo } from 'react';
import { getAllBills, getAllReceipts, saveBill, saveReceipt, getProfile } from '../store';
import { formatCurrency, belongsToProfile } from '../utils';
import { isReceivableDocument } from '../utils/revenueFilter';
import { downloadCsv } from '../utils/exportData';
import { toast } from './Toast';

/**
 * Real payment reconciliation: unapplied advances / overpayments vs open invoices.
 * Match allocates advance onto an open bill (oldest first optional).
 */
export default function PaymentReconView() {
  const [bills, setBills] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [client, setClient] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => {
    Promise.all([getAllBills(), getAllReceipts(), getProfile().catch(() => null)]).then(([b, r, prof]) => {
      setBills((b || []).filter(x => belongsToProfile(x, prof)));
      setReceipts((r || []).filter(x => belongsToProfile(x, prof)));
    }).catch(() => toast('Load failed', 'error'));
  };
  useEffect(() => { load(); }, []);

  const names = useMemo(() => [...new Set(bills.map(b => b.clientName).filter(Boolean))].sort(), [bills]);
  const mine = useMemo(() => bills.filter(b => !client || b.clientName === client), [bills, client]);

  const advances = useMemo(() => {
    // Overpaid tax invoices + advance receipts not fully applied
    const fromBills = mine.filter(b => (b.paidAmount || 0) > (b.totalAmount || 0) + 0.01)
      .map(b => ({
        id: b.id,
        kind: 'overpay',
        clientName: b.clientName,
        label: b.invoiceNumber,
        credit: (b.paidAmount || 0) - (b.totalAmount || 0),
        bill: b,
      }));
    const fromReceipts = (receipts || [])
      .filter(r => (r.paymentType === 'advance' || !r.againstInvoice) && (!client || r.clientName === client))
      .filter(r => !(r.appliedAmount >= (r.amount || 0) - 0.01))
      .map(r => ({
        id: r.id,
        kind: 'advance',
        clientName: r.clientName,
        label: r.receiptNo || r.id,
        credit: (Number(r.amount) || 0) - (Number(r.appliedAmount) || 0),
        receipt: r,
      }));
    return [...fromBills, ...fromReceipts].filter(x => x.credit > 0.01);
  }, [mine, receipts, client]);

  const open = useMemo(() => mine.filter(b => {
    // CA: only tax-invoice AR — exclude DC, QUO, PI, CN, cancelled, converted
    if (!isReceivableDocument(b)) return false;
    const due = (b.totalAmount || 0) - (b.paidAmount || 0) - (Number(b.cnApplied) || 0);
    const st = String(b.status || '').toLowerCase();
    return due > 0.01 && (st === 'unpaid' || st === 'partial' || st === 'overdue' || st === '');
  }).sort((a, b) => String(a.data?.details?.invoiceDate || a.invoiceDate || '').localeCompare(String(b.data?.details?.invoiceDate || b.invoiceDate || ''))), [mine]);

  const applyCredit = async (creditRow, openBill) => {
    const due = Math.max(0, (openBill.totalAmount || 0) - (openBill.paidAmount || 0) - (Number(openBill.cnApplied) || 0));
    const use = Math.round(Math.min(creditRow.credit, due) * 100) / 100;
    if (use <= 0) return;
    setBusy(true);
    try {
      const entry = {
        id: 'adj_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        amount: use,
        date: new Date().toISOString().slice(0, 10),
        mode: 'adjustment',
        noBank: true,
        note: `Recon from ${creditRow.label}`,
        recordedAt: new Date().toISOString(),
      };
      const nextPayments = [...(openBill.payments || []), entry];
      const newPaid = Math.round(((openBill.paidAmount || 0) + use) * 100) / 100;
      const nextStatus = newPaid >= (openBill.totalAmount || 0) - 0.01 ? 'paid' : 'partial';
      await saveBill({ ...openBill, paidAmount: newPaid, status: nextStatus, payments: nextPayments }, { overwrite: true });

      if (creditRow.kind === 'overpay' && creditRow.bill) {
        const src = creditRow.bill;
        const srcPaid = Math.max(0, Math.round(((src.paidAmount || 0) - use) * 100) / 100);
        await saveBill({ ...src, paidAmount: srcPaid, status: srcPaid >= (src.totalAmount || 0) - 0.01 ? 'paid' : (srcPaid > 0.01 ? 'partial' : 'unpaid') }, { overwrite: true });
      } else if (creditRow.kind === 'advance' && creditRow.receipt) {
        const r = creditRow.receipt;
        const prevApplied = Number(r.appliedAmount) || 0;
        const nextApplied = Math.min(Number(r.amount) || 0, Math.round((prevApplied + use) * 100) / 100);
        await saveReceipt({ ...r, appliedAmount: nextApplied });
      }
      toast(`Applied ${formatCurrency(use)} to ${openBill.invoiceNumber}`, 'success');
      load();
    } catch (e) {
      toast(e.message || 'Apply failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page dashboard-container">
      <div className="page-header" style={{ marginBottom: 8 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 2 }}>Payment Reconciliation</h1>
          <p className="page-subtitle" style={{ margin: 0 }}>Match unapplied credit to open invoices</p>
        </div>
      </div>
      <p className="page-subtitle">Match unapplied advances & overpayments to open tax invoices only (DC / QUO / PI excluded).</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 16 }}>
        <select className="form-input" style={{ maxWidth: 320 }} value={client} onChange={e => setClient(e.target.value)}>
        <option value="">All clients</option>
        {names.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
          downloadCsv('Payment-Recon-Open-Invoices.csv', open, [
            { key: 'invoiceNumber', label: 'Invoice' },
            { key: 'clientName', label: 'Client' },
            { key: 'status', label: 'Status' },
            { key: 'totalAmount', label: 'Total' },
            { key: 'paidAmount', label: 'Paid' },
            { key: 'due', label: 'Due', get: (b) => (b.totalAmount || 0) - (b.paidAmount || 0) },
          ]);
        }}>Export open CSV</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
          downloadCsv('Payment-Recon-Unapplied-Credit.csv', advances, [
            { key: 'label', label: 'Ref' },
            { key: 'clientName', label: 'Client' },
            { key: 'kind', label: 'Kind' },
            { key: 'credit', label: 'Credit' },
          ]);
        }}>Export credit CSV</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div className="glass-panel p-4">
          <h3>Unapplied credit</h3>
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {advances.map(a => (
              <li key={a.id} style={{ padding: '8px 0', borderBottom: '1px solid #e2e8f0' }}>
                <strong>{a.label}</strong> · {a.clientName}
                <div style={{ color: '#059669' }}>{formatCurrency(a.credit)}</div>
                <div style={{ fontSize: 12, color: '#64748b' }}>{a.kind}</div>
              </li>
            ))}
            {advances.length === 0 && <li style={{ color: '#94a3b8' }}>None</li>}
          </ul>
        </div>
        <div className="glass-panel p-4">
          <h3>Open invoices</h3>
          <ul style={{ listStyle: 'none', padding: 0 }}>
            {open.map(b => {
              const due = (b.totalAmount || 0) - (b.paidAmount || 0);
              return (
                <li key={b.id} style={{ padding: '8px 0', borderBottom: '1px solid #e2e8f0' }}>
                  <strong>{b.invoiceNumber}</strong> · due {formatCurrency(due)}
                  <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                    {advances.filter(a => a.clientName === b.clientName).map(a => (
                      <button key={a.id} type="button" className="btn btn-sm btn-secondary" disabled={busy}
                        onClick={() => applyCredit(a, b)}>
                        Apply from {a.label}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
            {open.length === 0 && <li style={{ color: '#94a3b8' }}>None</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
