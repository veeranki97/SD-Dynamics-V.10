/**
 * AnalyticsView.jsx — Streamlined Service & Supply Analytics (no discount logic/columns).
 * Upgrades the existing implementation with profile scoping when available,
 * previous-period billing comparison, and clear separation of billing, receipts,
 * expenses, and purchase commitments.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Download, RotateCcw } from 'lucide-react';
import {
  getAllBills,
  getAllReceipts,
  getAllExpenses,
  getAllPurchases,
  getProfile,
} from '../store';
import { formatCurrency } from '../utils';
import PageHeader from './PageHeader';

function fyBounds(fyLabel) {
  const m = String(fyLabel || '').match(/(\d{4})\s*[-/]\s*(\d{2,4})/);
  if (!m) {
    const now = new Date();
    const y = now.getFullYear();
    const startY = now.getMonth() >= 3 ? y : y - 1;
    return {
      from: `${startY}-04-01`,
      to: `${startY + 1}-03-31`,
      label: `${startY}-${String(startY + 1).slice(-2)}`,
    };
  }
  const startY = Number(m[1]);
  return {
    from: `${startY}-04-01`,
    to: `${startY + 1}-03-31`,
    label: `${startY}-${String(startY + 1).slice(-2)}`,
  };
}

function shiftDateRangeBackOneYear(fromIso, toIso) {
  const shift = (iso) => {
    const d = new Date(`${String(iso || '').slice(0, 10)}T12:00:00`);
    if (Number.isNaN(d.getTime())) return '';
    d.setFullYear(d.getFullYear() - 1);
    return d.toISOString().slice(0, 10);
  };
  return { from: shift(fromIso), to: shift(toIso) };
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

function monthOrder(from, to) {
  const out = [];
  if (!from || !to) return out;
  let d = new Date(`${from}T12:00:00`);
  const end = new Date(`${to}T12:00:00`);
  if (Number.isNaN(d.getTime()) || Number.isNaN(end.getTime())) return out;
  let guard = 0;
  while (d <= end && guard < 48) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    d.setMonth(d.getMonth() + 1);
    guard += 1;
  }
  return out;
}

function matchesActiveProfile(record, profile) {
  if (!profile || !record || typeof record !== 'object') return true;
  const activeId = String(profile.id || profile.profileId || '').trim();
  const activeName = String(profile.businessName || profile.name || '').trim().toLowerCase();
  const recId = String(record.profileId || record.businessProfileId || '').trim();
  const recName = String(record.profileName || record.businessName || '').trim().toLowerCase();

  if (activeId && recId) return activeId === recId;
  if (activeName && recName) return activeName === recName;
  return true;
}

function isPurchaseCommitmentOnly(record) {
  const docType = String(record?.docType || record?.type || record?.kind || '').toLowerCase();
  const status = String(record?.status || '').toLowerCase();
  return /purchase.?order|\bpo\b|indent|requisition/.test(docType) && !/bill|invoice|tax/.test(status);
}

function normalizeMode(raw) {
  const s = String(raw || '').toLowerCase();
  if (/upi|gpay|phonepe|paytm|bhim/.test(s)) return 'UPI';
  if (/bank|neft|rtgs|imps|transfer|wire/.test(s)) return 'Bank Transfer';
  if (/cheque|chq/.test(s)) return 'Cheque';
  if (/card|pos|debit|credit/.test(s)) return 'Card';
  if (/cash/.test(s)) return 'Cash';
  return 'Other';
}

function HorizontalBarList({ rows, emptyText, accent = '#2563eb', money }) {
  if (!rows.length) {
    return <p style={{ color: 'var(--text-secondary, #64748b)', fontSize: 13, margin: 0 }}>{emptyText}</p>;
  }
  const max = Math.max(1, ...rows.map((r) => Number(r.value) || 0));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {rows.map((r) => {
        const val = Number(r.value) || 0;
        const widthPct = Math.max(2, Math.min(100, (val / max) * 100));
        return (
          <div key={r.key || r.label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {r.label}
                {r.sub && (
                  <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 400, color: 'var(--text-secondary, #64748b)' }}>
                    {r.sub}
                  </span>
                )}
              </span>
              <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                {money(val)}
              </span>
            </div>
            <div style={{ height: 7, borderRadius: 999, background: 'var(--bg-muted, #e2e8f0)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${widthPct}%`,
                  height: '100%',
                  borderRadius: 999,
                  background: r.color || accent,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AnalyticsView({ embedded = false } = {}) {
  const nowFy = fyBounds();
  const [fy, setFy] = useState(nowFy.label);
  const [from, setFrom] = useState(nowFy.from);
  const [to, setTo] = useState(nowFy.to);
  const [clientQuery, setClientQuery] = useState('');
  const [comparePriorYear, setComparePriorYear] = useState(true);
  const [tab, setTab] = useState('month'); // 'month' | 'items' | 'operations'
  const [chartMode, setChartMode] = useState('billing'); // 'billing' | 'cashflow' | 'gst'

  const [bills, setBills] = useState([]);
  const [receipts, setReceipts] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [profile, setProfile] = useState(null);

  const mainCanvasRef = useRef(null);
  const mainChartRef = useRef(null);
  const modeCanvasRef = useRef(null);
  const modeChartRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getAllBills().catch(() => []),
      getAllReceipts().catch(() => []),
      getAllExpenses().catch(() => []),
      getAllPurchases().catch(() => []),
      getProfile().catch(() => null),
    ]).then(([bList, rList, eList, pList, prof]) => {
      if (cancelled) return;
      setBills(Array.isArray(bList) ? bList : []);
      setReceipts(Array.isArray(rList) ? rList : []);
      setExpenses(Array.isArray(eList) ? eList : []);
      setPurchases(Array.isArray(pList) ? pList : []);
      setProfile(prof || null);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const b = fyBounds(fy);
    setFrom(b.from);
    setTo(b.to);
  }, [fy]);

  const inRange = (isoDate, rangeFrom = from, rangeTo = to) => {
    const dt = String(isoDate || '').slice(0, 10);
    if (!dt) return false;
    if (rangeFrom && dt < rangeFrom) return false;
    if (rangeTo && dt > rangeTo) return false;
    return true;
  };

  const filterBillsForRange = (rangeFrom, rangeTo) => {
    const q = clientQuery.trim().toLowerCase();
    return bills.filter((b) => {
      if (!matchesActiveProfile(b, profile)) return false;
      const st = String(b.status || '').toLowerCase();
      if (st === 'cancelled' || st === 'draft') return false;
      const typ = String(b.invoiceType || b.data?.invoiceType || 'tax-invoice');
      if (/challan|quotation|proforma|estimate/i.test(typ)) return false;
      const dt = b.invoiceDate || b.data?.details?.invoiceDate || b.date || '';
      if (!inRange(dt, rangeFrom, rangeTo)) return false;
      if (q) {
        const cname = String(b.clientName || b.data?.client?.name || '').toLowerCase();
        const cgstin = String(b.clientGstin || b.data?.client?.gstin || '').toLowerCase();
        if (!cname.includes(q) && !cgstin.includes(q)) return false;
      }
      return true;
    });
  };

  const scopedBills = useMemo(() => filterBillsForRange(from, to), [bills, from, to, clientQuery, profile]);
  const priorRange = useMemo(() => shiftDateRangeBackOneYear(from, to), [from, to]);
  const priorBills = useMemo(
    () => (comparePriorYear ? filterBillsForRange(priorRange.from, priorRange.to) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bills, priorRange.from, priorRange.to, clientQuery, profile, comparePriorYear]
  );

  const scopedReceipts = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    return receipts.filter((r) => {
      if (!matchesActiveProfile(r, profile)) return false;
      const dt = r.date || r.receiptDate || r.createdAt || '';
      if (!inRange(dt)) return false;
      if (q) {
        const pname = String(r.clientName || r.party || r.partyName || '').toLowerCase();
        if (!pname.includes(q)) return false;
      }
      return true;
    });
  }, [receipts, from, to, clientQuery, profile]);

  const scopedExpenses = useMemo(
    () =>
      expenses.filter((e) => {
        if (!matchesActiveProfile(e, profile)) return false;
        const st = String(e.status || '').toLowerCase();
        if (st === 'cancelled' || st === 'draft') return false;
        return inRange(e.date || e.expenseDate || '');
      }),
    [expenses, from, to, profile]
  );

  const scopedPurchaseBills = useMemo(
    () =>
      purchases.filter((p) => {
        if (!matchesActiveProfile(p, profile)) return false;
        if (isPurchaseCommitmentOnly(p)) return false;
        const st = String(p.status || '').toLowerCase();
        if (st === 'cancelled' || st === 'draft') return false;
        return inRange(p.date || p.poDate || p.invoiceDate || '');
      }),
    [purchases, from, to, profile]
  );

  const scopedPurchaseOrders = useMemo(
    () =>
      purchases.filter((p) => {
        if (!matchesActiveProfile(p, profile)) return false;
        if (!isPurchaseCommitmentOnly(p)) return false;
        const st = String(p.status || '').toLowerCase();
        if (st === 'cancelled' || st === 'draft') return false;
        return inRange(p.date || p.poDate || p.invoiceDate || '');
      }),
    [purchases, from, to, profile]
  );

  const monthRows = useMemo(() => {
    const keys = monthOrder(from, to);
    const priorKeys = monthOrder(priorRange.from, priorRange.to);
    const priorByIndex = {};
    priorKeys.forEach((pk, idx) => {
      priorByIndex[idx] = pk;
    });
    const priorTotalsByKey = {};
    priorBills.forEach((b) => {
      const dt = b.invoiceDate || b.data?.details?.invoiceDate || b.date || '';
      const k = monthKey(dt);
      if (!k) return;
      priorTotalsByKey[k] = (priorTotalsByKey[k] || 0) + (Number(b.totalAmount ?? b.data?.totals?.total ?? 0) || 0);
    });

    const map = Object.fromEntries(
      keys.map((k, idx) => [
        k,
        {
          key: k,
          label: monthLabel(k),
          invoices: 0,
          total: 0,
          priorTotal: comparePriorYear ? (priorTotalsByKey[priorByIndex[idx]] || 0) : 0,
          taxable: 0,
          gst: 0,
          received: 0,
          outflow: 0,
        },
      ])
    );

    scopedBills.forEach((b) => {
      const dt = b.invoiceDate || b.data?.details?.invoiceDate || b.date || '';
      const k = monthKey(dt);
      if (!k || !map[k]) return;
      const tot = Number(b.totalAmount ?? b.data?.totals?.total ?? 0) || 0;
      const tax = Number(b.data?.totals?.taxableAmount ?? b.data?.totals?.subtotal ?? tot) || 0;
      const gst =
        Number(b.data?.totals?.igst || 0) +
          Number(b.data?.totals?.cgst || 0) +
          Number(b.data?.totals?.sgst || 0) ||
        Math.max(0, tot - tax);
      map[k].invoices += 1;
      map[k].total += tot;
      map[k].taxable += tax;
      map[k].gst += gst;
    });

    scopedReceipts.forEach((r) => {
      const k = monthKey(r.date || r.receiptDate || r.createdAt || '');
      if (!k || !map[k]) return;
      map[k].received += Number(r.amount ?? r.totalAmount ?? 0) || 0;
    });

    scopedExpenses.forEach((e) => {
      const k = monthKey(e.date || e.expenseDate || '');
      if (!k || !map[k]) return;
      map[k].outflow += Number(e.amount ?? e.totalAmount ?? 0) || 0;
    });

    scopedPurchaseBills.forEach((p) => {
      const k = monthKey(p.date || p.poDate || p.invoiceDate || '');
      if (!k || !map[k]) return;
      map[k].outflow += Number(p.totalAmount ?? p.grandTotal ?? p.amount ?? 0) || 0;
    });

    return keys.map((k) => {
      const r = map[k];
      const avg = r.invoices ? r.total / r.invoices : 0;
      return { ...r, avg };
    });
  }, [scopedBills, priorBills, scopedReceipts, scopedExpenses, scopedPurchaseBills, from, to, priorRange, comparePriorYear]);

  const itemRows = useMemo(() => {
    const map = {};
    scopedBills.forEach((b) => {
      const items = b.data?.items || b.items || [];
      items.forEach((it) => {
        const name = String(it.name || it.description || 'Service / Supply Item').trim() || 'Service / Supply Item';
        const hsn = String(it.hsn || it.sac || '').trim();
        const key = `${name}__${hsn}`;
        if (!map[key]) {
          map[key] = { key, name, hsn, qty: 0, taxable: 0, amount: 0, lines: 0 };
        }
        const qty = Number(it.quantity ?? it.qty) || 0;
        const rate = Number(it.rate) || 0;
        const lineAmt = Number(it.amount) || qty * rate;
        const taxRate = Number(it.taxPercent ?? it.gstRate) || 0;
        const taxable =
          b.data?.totals?.taxInclusive && taxRate > 0 ? lineAmt / (1 + taxRate / 100) : lineAmt;
        map[key].qty += qty;
        map[key].taxable += taxable;
        map[key].amount += lineAmt;
        map[key].lines += 1;
      });
    });
    return Object.values(map).sort((a, b) => b.amount - a.amount);
  }, [scopedBills]);

  const summary = useMemo(() => {
    const billedTotal = monthRows.reduce((s, r) => s + r.total, 0);
    const priorBilledTotal = monthRows.reduce((s, r) => s + r.priorTotal, 0);
    const taxableTotal = monthRows.reduce((s, r) => s + r.taxable, 0);
    const gstCollected = monthRows.reduce((s, r) => s + r.gst, 0);
    const receivedTotal = scopedReceipts.reduce((s, r) => s + (Number(r.amount ?? r.totalAmount ?? 0) || 0), 0);
    const expenseTotal = scopedExpenses.reduce((s, e) => s + (Number(e.amount ?? e.totalAmount ?? 0) || 0), 0);
    const purchaseBillTotal = scopedPurchaseBills.reduce((s, p) => s + (Number(p.totalAmount ?? p.grandTotal ?? p.amount ?? 0) || 0), 0);
    const poCommitmentTotal = scopedPurchaseOrders.reduce((s, p) => s + (Number(p.totalAmount ?? p.grandTotal ?? p.amount ?? 0) || 0), 0);
    const invoiceCount = monthRows.reduce((s, r) => s + r.invoices, 0);
    const collectionRatePct = billedTotal > 0 ? Math.min(100, (receivedTotal / billedTotal) * 100) : 0;
    const growthPct = priorBilledTotal > 0 ? ((billedTotal - priorBilledTotal) / priorBilledTotal) * 100 : null;
    return {
      billedTotal,
      priorBilledTotal,
      taxableTotal,
      gstCollected,
      receivedTotal,
      expenseTotal,
      purchaseBillTotal,
      poCommitmentTotal,
      invoiceCount,
      collectionRatePct,
      growthPct,
    };
  }, [monthRows, scopedReceipts, scopedExpenses, scopedPurchaseBills, scopedPurchaseOrders]);

  const topClients = useMemo(() => {
    const map = {};
    scopedBills.forEach((b) => {
      const name = String(b.clientName || b.data?.client?.name || 'Client').trim() || 'Client';
      if (!map[name]) map[name] = { label: name, value: 0, count: 0 };
      map[name].value += Number(b.totalAmount ?? b.data?.totals?.total ?? 0) || 0;
      map[name].count += 1;
    });
    return Object.values(map)
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
      .map((c) => ({ ...c, sub: `${c.count} inv` }));
  }, [scopedBills]);

  const salesByState = useMemo(() => {
    const homeState = String(profile?.state || '').trim();
    const map = {};
    scopedBills.forEach((b) => {
      const st =
        String(
          b.data?.details?.placeOfSupply ||
            b.data?.client?.state ||
            b.clientState ||
            homeState ||
            'Unspecified'
        ).trim() || 'Unspecified';
      if (!map[st]) map[st] = { label: st, value: 0 };
      map[st].value += Number(b.data?.totals?.taxableAmount ?? b.data?.totals?.subtotal ?? b.totalAmount ?? 0) || 0;
    });
    return Object.values(map).sort((a, b) => b.value - a.value).slice(0, 8);
  }, [scopedBills, profile]);

  const expenseCategories = useMemo(() => {
    const map = {};
    scopedExpenses.forEach((e) => {
      const cat = String(e.category || e.expenseCategory || 'General Expense').trim() || 'General Expense';
      if (!map[cat]) map[cat] = { label: cat, value: 0, color: '#dc2626' };
      map[cat].value += Number(e.amount ?? e.totalAmount ?? 0) || 0;
    });
    return Object.values(map).sort((a, b) => b.value - a.value).slice(0, 8);
  }, [scopedExpenses]);

  const supplierOutflow = useMemo(() => {
    const map = {};
    scopedPurchaseBills.forEach((p) => {
      const sup = String(p.vendorName || p.supplierName || 'Supplier').trim() || 'Supplier';
      if (!map[sup]) map[sup] = { label: sup, value: 0, color: '#0891b2' };
      map[sup].value += Number(p.totalAmount ?? p.grandTotal ?? p.amount ?? 0) || 0;
    });
    return Object.values(map).sort((a, b) => b.value - a.value).slice(0, 8);
  }, [scopedPurchaseBills]);

  const paymentModes = useMemo(() => {
    const map = {};
    scopedReceipts.forEach((r) => {
      const mode = normalizeMode(r.mode || r.paymentMode || r.method);
      map[mode] = (map[mode] || 0) + (Number(r.amount ?? r.totalAmount ?? 0) || 0);
    });
    const palette = {
      'Bank Transfer': '#2563eb',
      UPI: '#7c3aed',
      Cash: '#16a34a',
      Cheque: '#d97706',
      Card: '#0891b2',
      Other: '#64748b',
    };
    return Object.entries(map)
      .filter(([, amt]) => amt > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([label, value]) => ({ label, value, color: palette[label] || '#2563eb' }));
  }, [scopedReceipts]);

  // Main chart (Month-wise Billing / Cash Flow / GST)
  useEffect(() => {
    let destroyed = false;
    (async () => {
      if (!mainCanvasRef.current || tab !== 'month') return;
      try {
        const { Chart, registerables } = await import('chart.js');
        Chart.register(...registerables);
        if (mainChartRef.current) {
          mainChartRef.current.destroy();
          mainChartRef.current = null;
        }
        if (destroyed) return;

        const labels = monthRows.map((r) => r.label);
        let datasets = [];

        if (chartMode === 'cashflow') {
          datasets = [
            {
              type: 'bar',
              label: 'Cash Received',
              data: monthRows.map((r) => r.received),
              backgroundColor: '#16a34a',
              borderRadius: 4,
              yAxisID: 'y',
            },
            {
              type: 'bar',
              label: 'Expenses & Purchase Bills',
              data: monthRows.map((r) => r.outflow),
              backgroundColor: '#dc2626',
              borderRadius: 4,
              yAxisID: 'y',
            },
            {
              type: 'line',
              label: 'Billed Total',
              data: monthRows.map((r) => r.total),
              borderColor: '#2563eb',
              backgroundColor: '#2563eb',
              tension: 0.35,
              yAxisID: 'y',
            },
          ];
        } else if (chartMode === 'gst') {
          datasets = [
            {
              type: 'bar',
              label: 'Taxable Value',
              data: monthRows.map((r) => r.taxable),
              backgroundColor: '#2563eb',
              borderRadius: 4,
              yAxisID: 'y',
            },
            {
              type: 'bar',
              label: 'GST Collected',
              data: monthRows.map((r) => r.gst),
              backgroundColor: '#7c3aed',
              borderRadius: 4,
              yAxisID: 'y',
            },
          ];
        } else {
          datasets = [
            {
              type: 'bar',
              label: 'Total Billed',
              data: monthRows.map((r) => r.total),
              backgroundColor: '#2563eb',
              borderRadius: 4,
              yAxisID: 'y',
            },
            ...(comparePriorYear
              ? [
                  {
                    type: 'bar',
                    label: 'Prior FY Billed',
                    data: monthRows.map((r) => r.priorTotal),
                    backgroundColor: '#94a3b8',
                    borderRadius: 4,
                    yAxisID: 'y',
                  },
                ]
              : []),
            {
              type: 'line',
              label: 'Avg Invoice Value',
              data: monthRows.map((r) => r.avg),
              borderColor: '#c2410c',
              backgroundColor: '#c2410c',
              tension: 0.35,
              yAxisID: 'y1',
            },
          ];
        }

        const hasSecondaryAxis = datasets.some((d) => d.yAxisID === 'y1');
        mainChartRef.current = new Chart(mainCanvasRef.current, {
          type: 'bar',
          data: { labels, datasets },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            scales: {
              y: {
                position: 'left',
                beginAtZero: true,
                ticks: { callback: (v) => `₹${Number(v).toLocaleString('en-IN')}` },
              },
              ...(hasSecondaryAxis
                ? {
                    y1: {
                      position: 'right',
                      beginAtZero: true,
                      grid: { drawOnChartArea: false },
                      ticks: { callback: (v) => `₹${Number(v).toLocaleString('en-IN')}` },
                    },
                  }
                : {}),
            },
          },
        });
      } catch (e) {
        console.warn('[Analytics main chart]', e);
      }
    })();

    return () => {
      destroyed = true;
      if (mainChartRef.current) {
        mainChartRef.current.destroy();
        mainChartRef.current = null;
      }
    };
  }, [monthRows, tab, chartMode, comparePriorYear]);

  // Secondary chart in Operations tab (Collection Modes)
  useEffect(() => {
    let destroyed = false;
    (async () => {
      if (!modeCanvasRef.current || tab !== 'operations' || !paymentModes.length) return;
      try {
        const { Chart, registerables } = await import('chart.js');
        Chart.register(...registerables);
        if (modeChartRef.current) {
          modeChartRef.current.destroy();
          modeChartRef.current = null;
        }
        if (destroyed) return;
        modeChartRef.current = new Chart(modeCanvasRef.current, {
          type: 'doughnut',
          data: {
            labels: paymentModes.map((m) => m.label),
            datasets: [
              {
                data: paymentModes.map((m) => m.value),
                backgroundColor: paymentModes.map((m) => m.color),
                borderWidth: 1,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'right' } },
          },
        });
      } catch (e) {
        console.warn('[Analytics mode chart]', e);
      }
    })();

    return () => {
      destroyed = true;
      if (modeChartRef.current) {
        modeChartRef.current.destroy();
        modeChartRef.current = null;
      }
    };
  }, [tab, paymentModes]);

  const exportCsv = () => {
    const sections = [
      ['MONTH-WISE BILLING & CASH'],
      ['Month', 'Invoices', 'Taxable Value', 'GST Collected', 'Total Billed', 'Prior FY Billed', 'Cash Received', 'Avg Invoice Value'],
      ...monthRows.map((r) => [
        r.label,
        r.invoices,
        r.taxable.toFixed(2),
        r.gst.toFixed(2),
        r.total.toFixed(2),
        r.priorTotal.toFixed(2),
        r.received.toFixed(2),
        r.avg.toFixed(2),
      ]),
      [],
      ['SERVICES & SUPPLY ITEMS'],
      ['Service / Supply Item', 'HSN / SAC', 'Qty', 'Taxable Value', 'Total Amount', 'Lines'],
      ...itemRows.map((r) => [r.name, r.hsn, r.qty, r.taxable.toFixed(2), r.amount.toFixed(2), r.lines]),
      [],
      ['CLIENTS, GST & OUTFLOW'],
      ['Section', 'Name', 'Amount'],
      ...topClients.map((c) => ['Top Client', c.label, c.value.toFixed(2)]),
      ...salesByState.map((s) => ['State Billing', s.label, s.value.toFixed(2)]),
      ...paymentModes.map((m) => ['Payment Mode', m.label, m.value.toFixed(2)]),
      ...expenseCategories.map((e) => ['Expense Category', e.label, e.value.toFixed(2)]),
      ...supplierOutflow.map((p) => ['Supplier Bill Outflow', p.label, p.value.toFixed(2)]),
    ];
    if (summary.poCommitmentTotal > 0) {
      sections.push(['PO Commitments (Non-Expense)', 'Purchase Orders in Period', summary.poCommitmentTotal.toFixed(2)]);
    }

    const csv = sections.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics-${fy || 'period'}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const resetFilters = () => {
    const b = fyBounds(fy);
    setFrom(b.from);
    setTo(b.to);
    setClientQuery('');
  };

  const fyOptions = [];
  const currentYear = new Date().getFullYear();
  for (let y = currentYear - 3; y <= currentYear + 1; y++) {
    fyOptions.push(`${y}-${String(y + 1).slice(-2)}`);
  }

  return (
    <div className={embedded ? '' : 'page'}>
      {!embedded && (
        <PageHeader
          icon={<BarChart3 size={20} />}
          title="Analytics"
          subtitle="Service and supply billing, collections, GST, and cost performance."
        >
          <button type="button" className="btn btn-secondary btn-sm" onClick={exportCsv}>
            <Download size={14} /> Export CSV
          </button>
        </PageHeader>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14, alignItems: 'flex-end' }}>
        <div>
          <label className="form-label">Financial Year</label>
          <select className="form-input" value={fy} onChange={(e) => setFy(e.target.value)} style={{ minWidth: 120 }}>
            {fyOptions.map((o) => (
              <option key={o} value={o}>{o}</option>
            ))}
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
        <div>
          <label className="form-label">Client / GSTIN</label>
          <input
            type="text"
            className="form-input"
            placeholder="Filter client or GSTIN…"
            value={clientQuery}
            onChange={(e) => setClientQuery(e.target.value)}
            style={{ minWidth: 190 }}
          />
        </div>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, paddingBottom: 7, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={comparePriorYear}
            onChange={(e) => setComparePriorYear(e.target.checked)}
          />
          Compare prior FY
        </label>
        <button type="button" className="btn btn-secondary" onClick={resetFilters}>
          <RotateCcw size={14} /> Reset
        </button>
        {embedded && (
          <button type="button" className="btn btn-secondary" onClick={exportCsv} style={{ marginLeft: 'auto' }}>
            <Download size={14} /> Export CSV
          </button>
        )}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
          gap: 10,
          marginBottom: 14,
        }}
      >
        <div className="glass-panel" style={{ padding: 12 }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', fontWeight: 700, textTransform: 'uppercase' }}>
            Total Billed
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>{formatCurrency(summary.billedTotal)}</div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', marginTop: 2 }}>
            {summary.invoiceCount} inv · Taxable {formatCurrency(summary.taxableTotal)}
            {comparePriorYear && summary.growthPct != null && (
              <span> · {summary.growthPct >= 0 ? `+${summary.growthPct.toFixed(1)}%` : `${summary.growthPct.toFixed(1)}%`} YoY</span>
            )}
          </div>
        </div>

        <div className="glass-panel" style={{ padding: 12 }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', fontWeight: 700, textTransform: 'uppercase' }}>
            Period Receipts
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4, color: '#16a34a' }}>
            {formatCurrency(summary.receivedTotal)}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', marginTop: 2 }}>
            Collection ratio {summary.collectionRatePct.toFixed(0)}% vs billed
          </div>
        </div>

        <div className="glass-panel" style={{ padding: 12 }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', fontWeight: 700, textTransform: 'uppercase' }}>
            GST Collected
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4, color: '#7c3aed' }}>
            {formatCurrency(summary.gstCollected)}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', marginTop: 2 }}>
            Output GST on billed invoices
          </div>
        </div>

        <div className="glass-panel" style={{ padding: 12 }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', fontWeight: 700, textTransform: 'uppercase' }}>
            Expenses & Purchase Bills
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4, color: '#dc2626' }}>
            {formatCurrency(summary.expenseTotal + summary.purchaseBillTotal)}
          </div>
          <div style={{ fontSize: 11, color: 'var(--text-secondary, #64748b)', marginTop: 2 }}>
            Exp {formatCurrency(summary.expenseTotal)} · Pur Bills {formatCurrency(summary.purchaseBillTotal)}
            {summary.poCommitmentTotal > 0 ? ` · POs ${formatCurrency(summary.poCommitmentTotal)}` : ''}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 14,
          alignItems: 'center',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: 8,
            background: 'var(--surface-muted, #f1f5f9)',
            padding: 4,
            borderRadius: 10,
          }}
        >
          {[
            { id: 'month', label: 'Month-wise Billing' },
            { id: 'items', label: 'Services & Supply Items' },
            { id: 'operations', label: 'Clients, GST & Outflow' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              className={`btn ${tab === t.id ? 'btn-primary' : 'btn-secondary'}`}
              style={{ borderRadius: 8 }}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'month' && (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {[
              { id: 'billing', label: 'Billing & Avg' },
              { id: 'cashflow', label: 'Receipts vs Outflow' },
              { id: 'gst', label: 'Taxable vs GST' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${chartMode === m.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setChartMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'month' && (
        <>
          <div className="glass-panel" style={{ padding: 16, marginBottom: 16, height: 320 }}>
            <canvas ref={mainCanvasRef} />
          </div>
          <div className="table-scroll">
            <table className="data-table" style={{ width: '100%', minWidth: 740 }}>
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Invoices</th>
                  <th>Taxable Value</th>
                  <th>GST Collected</th>
                  <th>Total Billed</th>
                  {comparePriorYear && <th>Prior FY</th>}
                  <th>Period Receipts</th>
                  <th>Avg Invoice Value</th>
                </tr>
              </thead>
              <tbody>
                {monthRows.map((r) => (
                  <tr key={r.key}>
                    <td>{r.label}</td>
                    <td>{r.invoices}</td>
                    <td>{formatCurrency(r.taxable)}</td>
                    <td>{formatCurrency(r.gst)}</td>
                    <td>{formatCurrency(r.total)}</td>
                    {comparePriorYear && <td>{formatCurrency(r.priorTotal)}</td>}
                    <td>{formatCurrency(r.received)}</td>
                    <td>{formatCurrency(r.avg)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'items' && (
        <div className="table-scroll">
          <table className="data-table" style={{ width: '100%', minWidth: 640 }}>
            <thead>
              <tr>
                <th>Service / Supply Item</th>
                <th>HSN / SAC</th>
                <th>Qty</th>
                <th>Taxable Value</th>
                <th>Total Amount</th>
                <th>Lines</th>
              </tr>
            </thead>
            <tbody>
              {itemRows.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center' }}>
                    No service or supply items in selected range
                  </td>
                </tr>
              )}
              {itemRows.slice(0, 60).map((r) => (
                <tr key={r.key}>
                  <td>{r.name}</td>
                  <td>{r.hsn || '—'}</td>
                  <td>{r.qty}</td>
                  <td>{formatCurrency(r.taxable)}</td>
                  <td>{formatCurrency(r.amount)}</td>
                  <td>{r.lines}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'operations' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 14,
          }}
        >
          <div className="glass-panel" style={{ padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 14 }}>Top Clients by Billing</h3>
            <HorizontalBarList
              rows={topClients}
              emptyText="No client billing in this period."
              accent="#2563eb"
              money={formatCurrency}
            />
          </div>

          <div className="glass-panel" style={{ padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 14 }}>Collection Modes</h3>
            {paymentModes.length ? (
              <div style={{ height: 220 }}>
                <canvas ref={modeCanvasRef} />
              </div>
            ) : (
              <p style={{ color: 'var(--text-secondary, #64748b)', fontSize: 13, margin: 0 }}>
                No receipts recorded in this period.
              </p>
            )}
          </div>

          <div className="glass-panel" style={{ padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 14 }}>Taxable Billing by State</h3>
            <HorizontalBarList
              rows={salesByState}
              emptyText="No state breakdown available."
              accent="#7c3aed"
              money={formatCurrency}
            />
          </div>

          <div className="glass-panel" style={{ padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 14 }}>Expenses by Category</h3>
            <HorizontalBarList
              rows={expenseCategories}
              emptyText="No expenses in this period."
              accent="#dc2626"
              money={formatCurrency}
            />
          </div>

          <div className="glass-panel" style={{ padding: 16 }}>
            <h3 style={{ margin: '0 0 12px', fontSize: 14 }}>Purchase Bills by Supplier</h3>
            <HorizontalBarList
              rows={supplierOutflow}
              emptyText="No supplier purchase bills in this period."
              accent="#0891b2"
              money={formatCurrency}
            />
            {summary.poCommitmentTotal > 0 && (
              <p style={{ margin: '10px 0 0', fontSize: 11.5, color: 'var(--text-secondary, #64748b)' }}>
                Open/tracked PO commitments in period: <strong>{formatCurrency(summary.poCommitmentTotal)}</strong> (kept separate from expense outflow).
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}