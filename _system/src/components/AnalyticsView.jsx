/**
 * Analytics — month-wise sales chart + table (inspired by simple-invoicing).
 * Uses existing bills from store; no new dependencies beyond chart.js if present.
 */
import { useEffect, useMemo, useState, useRef } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { getAllBills, getProfile } from '../store';
import { formatCurrency } from '../utils';
import PageHeader from './PageHeader';

function fyBounds(fyLabel) {
  // "2026-27" → Apr 1 2026 – Mar 31 2027
  const m = String(fyLabel || '').match(/(\d{4})\s*[-/]\s*(\d{2,4})/);
  if (!m) {
    const y = new Date().getFullYear();
    const startY = new Date().getMonth() >= 3 ? y : y - 1;
    return { from: `${startY}-04-01`, to: `${startY + 1}-03-31`, label: `${startY}-${String(startY + 1).slice(-2)}` };
  }
  const startY = Number(m[1]);
  return { from: `${startY}-04-01`, to: `${startY + 1}-03-31`, label: `${startY}-${String(startY + 1).slice(-2)}` };
}

function monthKey(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
  return `${mon} ${String(y).slice(-2)}`;
}

const MONTH_ORDER = (from, to) => {
  const out = [];
  let d = new Date(from + 'T12:00:00');
  const end = new Date(to + 'T12:00:00');
  while (d <= end) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    d.setMonth(d.getMonth() + 1);
  }
  return out;
};

export default function AnalyticsView() {
  const nowFy = fyBounds();
  const [fy, setFy] = useState(nowFy.label);
  const [from, setFrom] = useState(nowFy.from);
  const [to, setTo] = useState(nowFy.to);
  const [bills, setBills] = useState([]);
  const [tab, setTab] = useState('month'); // month | product
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const list = await getAllBills();
        if (!cancelled) setBills(Array.isArray(list) ? list : []);
      } catch {
        if (!cancelled) setBills([]);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const b = fyBounds(fy);
    setFrom(b.from);
    setTo(b.to);
  }, [fy]);

  const scoped = useMemo(() => {
    return bills.filter((b) => {
      const st = String(b.status || '').toLowerCase();
      if (st === 'cancelled' || st === 'draft') return false;
      const typ = String(b.invoiceType || b.data?.invoiceType || 'tax-invoice');
      if (/challan|quotation|proforma|estimate/i.test(typ)) return false;
      const dt = (b.invoiceDate || b.data?.details?.invoiceDate || '').slice(0, 10);
      if (!dt) return false;
      return dt >= from && dt <= to;
    });
  }, [bills, from, to]);

  const monthRows = useMemo(() => {
    const keys = MONTH_ORDER(from, to);
    const map = Object.fromEntries(keys.map((k) => [k, {
      key: k, invoices: 0, total: 0, taxable: 0, gst: 0, discount: 0,
    }]));
    scoped.forEach((b) => {
      const dt = (b.invoiceDate || b.data?.details?.invoiceDate || '').slice(0, 10);
      const k = monthKey(dt);
      if (!k || !map[k]) return;
      const tot = Number(b.totalAmount ?? b.data?.totals?.total ?? 0) || 0;
      const tax = Number(b.data?.totals?.taxableAmount ?? b.data?.totals?.subtotal ?? tot) || 0;
      const gst = Number(b.data?.totals?.igst || 0) + Number(b.data?.totals?.cgst || 0) + Number(b.data?.totals?.sgst || 0)
        || Math.max(0, tot - tax);
      const disc = Number(b.data?.totals?.totalDiscount || 0) || 0;
      map[k].invoices += 1;
      map[k].total += tot;
      map[k].taxable += tax;
      map[k].gst += gst;
      map[k].discount += disc;
    });
    return keys.map((k) => {
      const r = map[k];
      const avg = r.invoices ? r.total / r.invoices : 0;
      return { ...r, avg, label: monthLabel(k) };
    });
  }, [scoped, from, to]);

  const productRows = useMemo(() => {
    const map = {};
    scoped.forEach((b) => {
      const items = b.data?.items || b.items || [];
      items.forEach((it) => {
        const name = String(it.name || it.description || 'Item').trim() || 'Item';
        if (!map[name]) map[name] = { name, qty: 0, amount: 0, invoices: 0 };
        const qty = Number(it.quantity) || 0;
        const amt = Number(it.amount) || (qty * (Number(it.rate) || 0));
        map[name].qty += qty;
        map[name].amount += amt;
        map[name].invoices += 1;
      });
    });
    return Object.values(map).sort((a, b) => b.amount - a.amount).slice(0, 50);
  }, [scoped]);

  // Chart.js optional
  useEffect(() => {
    let destroyed = false;
    (async () => {
      if (!canvasRef.current || tab !== 'month') return;
      try {
        const { Chart, registerables } = await import('chart.js');
        Chart.register(...registerables);
        if (chartRef.current) {
          chartRef.current.destroy();
          chartRef.current = null;
        }
        if (destroyed) return;
        chartRef.current = new Chart(canvasRef.current, {
          type: 'bar',
          data: {
            labels: monthRows.map((r) => r.label),
            datasets: [
              {
                type: 'bar',
                label: 'Total Sales',
                data: monthRows.map((r) => r.total),
                backgroundColor: '#2563eb',
                borderRadius: 4,
                yAxisID: 'y',
              },
              {
                type: 'line',
                label: 'Avg Invoice Value',
                data: monthRows.map((r) => r.avg),
                borderColor: '#c2410c',
                backgroundColor: '#c2410c',
                tension: 0.35,
                yAxisID: 'y1',
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
              y: { position: 'left', ticks: { callback: (v) => `₹${v}` } },
              y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { callback: (v) => `₹${v}` } },
            },
          },
        });
      } catch (e) {
        console.warn('[Analytics]', e);
      }
    })();
    return () => {
      destroyed = true;
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
  }, [monthRows, tab]);

  const exportCsv = () => {
    const rows = tab === 'month'
      ? [['Month', 'Invoices', 'Total Sales', 'Taxable Value', 'GST Collected', 'Discount Given', 'Avg Invoice Value'],
        ...monthRows.map((r) => [r.label, r.invoices, r.total.toFixed(2), r.taxable.toFixed(2), r.gst.toFixed(2), r.discount.toFixed(2), r.avg.toFixed(2)])]
      : [['Product', 'Qty', 'Amount', 'Lines'],
        ...productRows.map((r) => [r.name, r.qty, r.amount.toFixed(2), r.invoices])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = tab === 'month' ? 'analytics-month-wise.csv' : 'analytics-product-wise.csv';
    a.click();
  };

  const fyOptions = [];
  const base = new Date().getFullYear();
  for (let y = base - 2; y <= base + 1; y++) {
    fyOptions.push(`${y}-${String(y + 1).slice(-2)}`);
  }

  return (
    <div className="page">
      <PageHeader
        icon={<BarChart3 size={20} />}
        title="Analytics"
        subtitle="Sales, product and performance across any date range."
      >
        <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
          <Download size={14} /> Export CSV
        </button>
      </PageHeader>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'flex-end' }}>
        <div>
          <label className="form-label">Financial year</label>
          <select className="form-input" value={fy} onChange={(e) => setFy(e.target.value)} style={{ minWidth: 120 }}>
            {fyOptions.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label">From</label>
          <input type="date" className="form-input" value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div>
          <label className="form-label">To</label>
          <input type="date" className="form-input" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        <button type="button" className="btn btn-secondary" onClick={() => { const b = fyBounds(fy); setFrom(b.from); setTo(b.to); }}>Reset</button>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, background: 'var(--surface-muted, #f1f5f9)', padding: 4, borderRadius: 10, width: 'fit-content' }}>
        {[
          { id: 'month', label: 'Month-wise Sales' },
          { id: 'product', label: 'Product-wise Sales' },
        ].map((t) => (
          <button key={t.id} type="button"
            className={`btn ${tab === t.id ? 'btn-primary' : 'btn-secondary'}`}
            style={{ borderRadius: 8 }}
            onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>

      {tab === 'month' && (
        <>
          <div className="glass-panel" style={{ padding: 16, marginBottom: 16, height: 320 }}>
            <canvas ref={canvasRef} />
          </div>
          <div className="table-scroll">
            <table className="data-table" style={{ width: '100%', minWidth: 720 }}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Invoices</th>
                  <th>Total Sales</th>
                  <th>Taxable Value</th>
                  <th>GST Collected</th>
                  <th>Discount Given</th>
                  <th>Avg Invoice Value</th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td>{r.invoices}</td>
                    <td>{formatCurrency(r.total)}</td>
                    <td>{formatCurrency(r.taxable)}</td>
                    <td>{formatCurrency(r.gst)}</td>
                    <td>{formatCurrency(r.discount)}</td>
                    <td>{formatCurrency(r.avg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'product' && (
        <div className="table-scroll">
          <table className="data-table" style={{ width: '100%', minWidth: 480 }}>
            <thead>
              <tr>
                <th>Product / Service</th>
                <th>Qty</th>
                <th>Amount</th>
                <th>Line hits</th>
              </tr>
            </thead>
            <tbody>
              {productRows.length === 0 && (
                <tr><td colSpan={4} style={{ textAlign: 'center' }}>No product lines in range</td></tr>
              )}
              {productRows.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{r.qty}</td>
                  <td>{formatCurrency(r.amount)}</td>
                  <td>{r.invoices}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
