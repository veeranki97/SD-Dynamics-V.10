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
      const { drawUniversalDocHeader, drawUniversalDocFooter } = await import('../utils/printSettings');
      const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
      const pageW = 210;
      const mx = 14;
      const usableW = pageW - mx * 2;
      const fmtRs = (n) => 'Rs. ' + (Number(n) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      let y = drawUniversalDocHeader(doc, {
        profile: profile || {},
        title: 'AUDIT SUMMARY REPORT',
        subtitle: fy ? `FY ${fy}` : 'All Periods',
        pageW,
        marginX: mx,
        accentRgb: [30, 58, 138],
      });

      // KPI Summary Band
      const kpis = [
        ['Taxable Sales', fmtRs(taxable)],
        ['Output GST', fmtRs(tax)],
        ['Gross Turnover', fmtRs(gross)],
        ['Received', fmtRs(received)],
        ['Outstanding', fmtRs(outstanding)],
        ['Expenses', fmtRs(expTotal)],
      ];
      const kw = usableW / 3;
      kpis.forEach(([lbl, val], idx) => {
        const col = idx % 3;
        const row = Math.floor(idx / 3);
        const kx = mx + col * kw;
        const ky = y + row * 15;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.rect(kx + (col > 0 ? 1.5 : 0), ky, kw - (col > 0 ? 1.5 : 0) - 1.5, 13, 'FD');
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(100, 116, 139);
        doc.text(lbl.toUpperCase(), kx + 3.5, ky + 4.8);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(8.8); doc.setTextColor(15, 23, 42);
        doc.text(val, kx + 3.5, ky + 10.2);
      });
      y += 35;

      // Document Type Breakdown Table
      const list = (bills || []).filter(b => b && inFy(b.invoiceDate || b.data?.details?.invoiceDate));
      const groups = {};
      list.forEach((b) => {
        const key = String(b.invoiceType || 'tax-invoice').toLowerCase();
        if (!groups[key]) groups[key] = { label: key.replace(/-/g, ' ').replace(/\b\w/g, m => m.toUpperCase()), active: 0, cancelled: 0, activeVal: 0 };
        if (String(b.status || '').toLowerCase() === 'cancelled') groups[key].cancelled += 1;
        else { groups[key].active += 1; groups[key].activeVal += Number(b.totalAmount) || 0; }
      });

      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(30, 58, 138);
      doc.text('1. Document Register Summary', mx, y);
      y += 4;
      const dCols = [usableW * 0.42, usableW * 0.14, usableW * 0.14, usableW * 0.30];
      doc.setFillColor(241, 245, 249); doc.rect(mx, y, usableW, 7, 'FD');
      doc.setFontSize(7.6); doc.setTextColor(15, 23, 42);
      doc.text('Document Type', mx + 2, y + 4.8);
      doc.text('Active', mx + dCols[0] + dCols[1] - 2, y + 4.8, { align: 'right' });
      doc.text('Cancelled', mx + dCols[0] + dCols[1] + dCols[2] - 2, y + 4.8, { align: 'right' });
      doc.text('Active Value', mx + usableW - 2, y + 4.8, { align: 'right' });
      y += 7;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(7.6);
      Object.values(groups).forEach((g, i) => {
        if (i % 2 === 1) { doc.setFillColor(248, 250, 252); doc.rect(mx, y, usableW, 6.2, 'F'); }
        doc.setTextColor(15, 23, 42);
        doc.text(g.label, mx + 2, y + 4.3);
        doc.text(String(g.active), mx + dCols[0] + dCols[1] - 2, y + 4.3, { align: 'right' });
        doc.text(String(g.cancelled), mx + dCols[0] + dCols[1] + dCols[2] - 2, y + 4.3, { align: 'right' });
        doc.text(fmtRs(g.activeVal), mx + usableW - 2, y + 4.3, { align: 'right' });
        y += 6.2;
      });
      y += 8;

      // Cancelled Invoices Audit Trail
      const cancelledRows = list.filter(b => String(b.status || '').toLowerCase() === 'cancelled');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(30, 58, 138);
      doc.text(`2. Cancelled Documents Audit Trail (${cancelledRows.length})`, mx, y);
      y += 4;
      if (!cancelledRows.length) {
        doc.setFont('helvetica', 'italic'); doc.setFontSize(7.8); doc.setTextColor(100, 116, 139);
        doc.text('No cancelled documents in this period.', mx + 2, y + 4);
        y += 8;
      } else {
        doc.setFillColor(241, 245, 249); doc.rect(mx, y, usableW, 7, 'FD');
        doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(15, 23, 42);
        doc.text('Doc No.', mx + 2, y + 4.8);
        doc.text('Date', mx + 44, y + 4.8);
        doc.text('Client', mx + 72, y + 4.8);
        doc.text('Original Value', mx + usableW - 2, y + 4.8, { align: 'right' });
        y += 7;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.3);
        cancelledRows.slice(0, 25).forEach((b, i) => {
          if (y > 265) { doc.addPage(); y = 18; }
          if (i % 2 === 1) { doc.setFillColor(248, 250, 252); doc.rect(mx, y, usableW, 6, 'F'); }
          doc.setTextColor(15, 23, 42);
          doc.text(String(b.invoiceNumber || b.id || '').slice(0, 22), mx + 2, y + 4.1);
          doc.text(b.invoiceDate ? new Date(b.invoiceDate).toLocaleDateString('en-IN') : '-', mx + 44, y + 4.1);
          doc.text(String(b.clientName || '-').slice(0, 38), mx + 72, y + 4.1);
          doc.text(fmtRs(b.totalAmount), mx + usableW - 2, y + 4.1, { align: 'right' });
          y += 6;
        });
      }

      y += 6;
      doc.setFont('helvetica', 'italic'); doc.setFontSize(7.3); doc.setTextColor(100, 116, 139);
      doc.text('Cancelled invoices are retained for audit and excluded from active turnover. GSTR filings remain the statutory source.', mx, Math.min(y, 270));

      drawUniversalDocFooter(doc, { label: 'Audit Summary Report', pageW, marginX: mx });
      doc.save(`Audit-Summary${fy ? '-' + fy : ''}.pdf`);
      toast('Audit Summary PDF downloaded', 'success');
    } catch (e) {
      toast('Audit PDF failed: ' + (e?.message || 'error'), 'error');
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
