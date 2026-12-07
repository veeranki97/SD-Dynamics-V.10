import { useState, useEffect } from 'react';
import { getAllBills, getAllExpenses, getProfile } from '../store';
import { formatCurrency, belongsToProfile, getFYOptions } from '../utils';
import { toast } from './Toast';
import { FileText, Download } from 'lucide-react';

/** CA-ready offline Audit Summary (print/PDF). No GSP/API required. */
export default function AuditReportView() {
  const [bills, setBills] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [profile, setProfile] = useState(null);
  const [fy, setFy] = useState('');
  const fyOptions = (() => {
    try {
      const o = getFYOptions() || [];
      return Array.isArray(o) ? o : [];
    } catch { return []; }
  })();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [b, e, p] = await Promise.all([
          getAllBills().catch(() => []),
          getAllExpenses().catch(() => []),
          getProfile().catch(() => null),
        ]);
        if (cancelled) return;
        setProfile(p);
        setBills((b || []).filter((x) => {
          try { return belongsToProfile(x, p); } catch { return true; }
        }));
        setExpenses((e || []).filter((x) => {
          try { return belongsToProfile(x, p); } catch { return true; }
        }));
        const first = fyOptions[0];
        const val = first?.value || first?.label || (typeof first === 'string' ? first : '');
        if (val) setFy(val);
      } catch (err) {
        console.error(err);
        toast('Failed to load audit data', 'error');
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const inFy = (dateStr) => {
    if (!fy || !dateStr) return true;
    const y1 = parseInt(String(fy).slice(0, 4), 10);
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return false;
    return d >= new Date(y1, 3, 1) && d <= new Date(y1 + 1, 2, 31, 23, 59, 59);
  };

  const sales = bills.filter((b) => {
    const t = String(b.invoiceType || 'tax-invoice').toLowerCase();
    if (/quotation|proforma|challan|delivery|estimate/.test(t)) return false;
    if ((b.status || '') === 'cancelled') return false;
    return inFy(b.invoiceDate || b.data?.details?.invoiceDate);
  });

  const taxable = sales.reduce((s, b) => s + (Number(b.taxableAmount) || Number(b.subTotal) || ((Number(b.totalAmount) || 0) - (Number(b.totalTaxAmount) || 0))), 0);
  const tax = sales.reduce((s, b) => s + (Number(b.totalTaxAmount) || 0), 0);
  const gross = sales.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0);
  const received = sales.reduce((s, b) => s + (Number(b.paidAmount) || 0), 0);
  const outstanding = sales.reduce((s, b) => {
    const due = (Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0);
    return s + (due > 0 ? due : 0);
  }, 0);
  const expTotal = expenses.filter((e) => inFy(e.date || e.expenseDate)).reduce((s, e) => s + (Number(e.amount) || Number(e.total) || 0), 0);

  const printReport = async () => {
    try {
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
      const pageW = doc.internal.pageSize.getWidth();
      const mx = 14;
      let y = 16;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.text('Audit Summary Report', pageW / 2, y, { align: 'center' });
      y += 7;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(60);
      doc.text('Generated: ' + new Date().toLocaleString('en-IN'), pageW / 2, y, { align: 'center' });
      y += 8;
      doc.setTextColor(0);
      doc.setFontSize(10);
      const lines = [
        'This report is an offline CA-ready summary of sales documents and status.',
        'Cancelled invoices are retained for audit and excluded from turnover where applicable.',
        'Export this file for your records. GSTR filings remain the source of GST returns.',
      ];
      lines.forEach((ln) => {
        const wrapped = doc.splitTextToSize(ln, pageW - mx * 2);
        doc.text(wrapped, mx, y);
        y += wrapped.length * 5 + 2;
      });
      // KPI cards from loaded bills if available in closure
      try {
        const list = (bills || []).filter(Boolean);
        const cancelled = list.filter(b => String(b.status || '').toLowerCase() === 'cancelled').length;
        const tax = list.filter(b => {
          const t = String(b.invoiceType || 'tax-invoice').toLowerCase();
          return (t.includes('tax') || t === 'tax-invoice') && String(b.status || '').toLowerCase() !== 'cancelled';
        });
        const turnover = tax.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0);
        y += 4;
        doc.setFont('helvetica', 'bold');
        doc.text('Snapshot', mx, y); y += 6;
        doc.setFont('helvetica', 'normal');
        doc.text('Total documents: ' + list.length, mx, y); y += 5;
        doc.text('Active tax invoices: ' + tax.length, mx, y); y += 5;
        doc.text('Cancelled: ' + cancelled, mx, y); y += 5;
        doc.text('Tax invoice value (active): ' + turnover.toLocaleString('en-IN', { minimumFractionDigits: 2 }), mx, y); y += 8;
      } catch (_) {}
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text('SD Dynamics · Audit report', pageW / 2, 287, { align: 'center' });
      doc.save('Audit-Summary.pdf');
    } catch (e) {
      console.error(e);
      // fallback to print dialog
      try {
        const w = window.open('', '_blank');
        if (w) { w.document.write('<html><body><h1>Audit Summary</h1><p>Export failed — use browser print.</p></body></html>'); w.print(); }
      } catch (_) {}
    }
  };

  return (
    <div className="glass-panel p-4">
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}><FileText size={18} /> Audit Report</h3>
          <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>Offline CA-style summary for lenders / ITR discussion.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="form-input" style={{ width: 160 }} value={fy} onChange={(e) => setFy(e.target.value)}>
            {fyOptions.length === 0 && <option value="">All periods</option>}
            {fyOptions.map((o, i) => {
              const val = o?.value || o?.label || String(o);
              const lab = o?.label || o?.value || String(o);
              return <option key={val + i} value={val}>{lab}</option>;
            })}
          </select>
          <button type="button" className="btn btn-primary" onClick={printReport}><Download size={16} /> Download PDF</button>
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))', gap: 12 }}>
        {[['Taxable', taxable], ['Output GST', tax], ['Gross', gross], ['Received', received], ['Outstanding', outstanding], ['Expenses', expTotal]].map(([label, val]) => (
          <div key={label} style={{ padding: 12, borderRadius: 8, background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>{label}</div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>{formatCurrency(val, 'INR')}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
