import { useState, useEffect, useMemo } from 'react';
import DashboardCharts from './DashboardCharts';
import DashboardHomeExtras from './DashboardHomeExtras';
import DashboardHomeLayout from './DashboardHomeLayout';
import SmartInsightsStrip from './SmartInsightsStrip';
import TopCreateMenu from './TopCreateMenu';
import { FileText, Trash2, Plus, IndianRupee, Receipt, Edit3, TrendingUp, Search, Copy, X, CheckCircle, Clock, AlertTriangle, MessageCircle, Mail, StickyNote, Send, Package, Download, Printer, Bell, Moon, Sun, LogOut, Calendar, ShoppingCart } from 'lucide-react';
import HelpButton from './HelpButton';
import { apiFetch, getAllBills, getAllWorkOrders, deleteBill, saveBill, getAllProducts, saveProduct, getProfile, getAllClients, getStockAlertSettings, saveReceipt, deleteReceipt, reverseReceipt, getAllReceipts, saveJournal, getAllJournals, getNextInvoiceNumber, logActivity, getAllPurchases } from '../store';
import { journalFromPayment, journalReversePayment } from '../utils/ledger';
import { isGlEngineOn } from '../utils/glClient';
import { formatCurrency, INVOICE_TYPES, getFYOptions, numberToWords, belongsToProfile, parseMoney } from '../utils';
import { isRevenueDocument, isCreditNote, isCancelled, revenueSignedAmount } from '../utils/revenueFilter';
import { openWhatsAppShare } from '../utils/share';
import { sharePdfOnWhatsApp } from '../utils/whatsappPdfShare';
import PageHeader from './PageHeader';
import OnlineStatusDot from './OnlineStatusDot';
import BackupStatusPill from './BackupStatusPill';
import { getChartPrefs, setChartPrefs } from '../utils/chartPrefs';
import { toast } from './Toast';
import { sendMailSmart, loadEmailTemplates, resolveEmailTemplate, promptForEmail } from '../utils/openMail';
import ActionMenu from './ActionMenu';
import { createSesFollowUpFromBill } from '../utils/sesTasks';
import { runWorkflowRules } from './WorkflowRulesView';
import { billsToSdCsv, downloadSdExport } from '../utils/sdExport';
import { confirmAction, promptAction } from './ConfirmModal';
import { buildVectorInvoicePdf, getPrintSettings } from '../utils/printSettings';

// v1.10.13 — `bg` values switched from opaque tints (#fffbeb / #f5f3ff /
// etc.) to translucent alpha versions of the accent color. Reason:
// prior hex backgrounds were LIGHT-MODE ONLY. In dark mode the status
// pills appeared as pale rectangles on the dark row background — the
// user reported "NEW ISSUE IN CASE OF DARK MODE". rgba() with 12%
// alpha lets the underlying row bg show through and works in both
// themes.

const resolveBillTotal = (bill) => {
  const a = parseMoney(bill?.totalAmount);
  if (a > 0.005) return a;
  const tot = bill?.data?.totals || {};
  const b = parseMoney(tot.grandTotal ?? tot.total ?? tot.invoiceTotal);
  if (b > 0.005) return b;
  return parseMoney(bill?.grandTotal);
};
const resolveAlreadyPaid = (bill) => {
  const fromPayments = (bill?.payments || []).reduce((s, p) => s + (parseMoney(p.amount) || 0), 0);
  if (fromPayments > 0.005) return Math.round(fromPayments * 100) / 100;
  return parseMoney(bill?.paidAmount);
};
const isReceivableDueType = (t) => {
  // Only true receivable invoices track Due Date & Overdue days (Zoho / Tally / ERPNext standard).
  const s = String(t || 'tax-invoice').toLowerCase().replace(/[\s_]+/g, '-');
  if (!s || s === 'invoice') return true;
  if (/quotation|estimate|proforma|challan|delivery|credit/.test(s)) return false;
  return true;
};
const docNoun = (t) => {
  const s = String(t || 'tax-invoice').toLowerCase();
  if (/quotation|estimate/.test(s)) return 'quotation';
  if (/proforma/.test(s)) return 'proforma';
  if (/challan|delivery/.test(s)) return 'delivery challan';
  if (/credit/.test(s)) return 'credit note';
  if (/debit/.test(s)) return 'debit note';
  return 'invoice';
};
const isPaymentDocType = (t) => {
  // Tax invoices + Proforma (advance). Not quotation / DC / credit / debit notes.
  const s = String(t || 'tax-invoice').toLowerCase().replace(/[\s_]+/g, '-');
  if (!s || s === 'invoice') return true;
  if (s.includes('proforma') || s.includes('estimate')) return true;
  if (s.includes('quotation') || s.includes('challan') || s.includes('delivery') || s.includes('credit') || s.includes('debit')) return false;
  return s === 'tax-invoice' || s.includes('tax-invoice') || (s.includes('tax') && !s.includes('credit'));
};
/** True only if document can still accept a bank/cash receipt (not converted / cancelled). */
const canRecordPayment = (bill) => {
  if (!bill) return false;
  const st = String(bill.status || '').toLowerCase();
  if (st === 'converted' || st === 'cancelled') return false;
  if (bill.convertedToInvoiceId || bill.data?.convertedToInvoiceId || bill.data?.convertedLocked) return false;
  return isPaymentDocType(bill.invoiceType || bill.data?.invoiceType);
};

const STATUS_CONFIG = {
  unpaid:  { label: 'Unpaid',  icon: Clock,          color: '#f59e0b', bg: 'rgba(245, 158, 11, 0.14)' },
  converted:{ label: 'Converted', icon: CheckCircle, color: '#64748b', bg: 'rgba(100,116,139,0.14)' },
  partial: { label: 'Partial', icon: Clock,          color: '#8b5cf6', bg: 'rgba(139, 92, 246, 0.14)' },
  paid:    { label: 'Paid',    icon: CheckCircle,    color: '#059669', bg: 'rgba(5, 150, 105, 0.14)'  },
  overdue: { label: 'Overdue', icon: AlertTriangle,  color: '#dc2626', bg: 'rgba(220, 38, 38, 0.14)'  },
  cancelled: { label: 'Cancelled', icon: X, color: '#64748b', bg: 'rgba(100, 116, 139, 0.14)' },
  // Quotation-only pipeline (no AR / sales until Accepted → convert)
  draft:    { label: 'Draft',    icon: Clock,         color: '#64748b', bg: 'rgba(100,116,139,0.14)' },
  sent:     { label: 'Sent',     icon: Clock,         color: '#2563eb', bg: 'rgba(37,99,235,0.14)' },
  accepted: { label: 'Accepted', icon: CheckCircle,   color: '#059669', bg: 'rgba(5,150,105,0.14)' },
};

// v1.10.6 — audit L4: was a local copy of getFYOptions. Now imported
// from ../utils so a bugfix touches one file, not five.

// v1.10.9 — Payment Receipt modal. Renders a printable receipt for a
// specific payment against a specific invoice. Print button uses
// window.print() and the CSS injected on mount hides everything else so
// only the receipt shows on paper.
function ReceiptModal({ target, onClose }) {
  const { bill, payment, remaining } = target;
  const currency = bill.currency || bill.data?.invoiceOptions?.currency || 'INR';
  const businessName = bill.data?.profile?.businessName || 'Your Business';
  const businessAddress = bill.data?.profile?.address || '';
  const businessGstin = bill.data?.profile?.gstin || '';
  const businessPhone = bill.data?.profile?.phone || '';
  const businessEmail = bill.data?.profile?.email || '';
  const clientName = bill.data?.client?.name || bill.clientName || 'Client';
  const clientAddress = bill.data?.client?.address || '';
  const clientPhone = bill.data?.client?.phone || '';
  const receiptNo = payment.receiptNo || payment.againstInvoice || bill.invoiceNumber || `REC-${String(payment.id || '').replace('pay_', '').slice(-8).toUpperCase()}`;
  const paymentModeLabel = {
    'bank-transfer': 'Bank Transfer', 'upi': 'UPI', 'cash': 'Cash',
    'cheque': 'Cheque', 'card': 'Card', 'other': 'Other',
  }[payment.mode] || payment.mode;

  const doPrint = () => {
    let styleEl = document.getElementById('fgsb-receipt-print-css');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'fgsb-receipt-print-css';
      styleEl.textContent = `
        @media print {
          body * { visibility: hidden !important; }
          .fgsb-receipt-page, .fgsb-receipt-page * { visibility: visible !important; }
          .fgsb-receipt-page { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; background: #fff !important; color: #000 !important; }
          .fgsb-receipt-noprint { display: none !important; }
          @page { size: A5; margin: 12mm; }
        }
      `;
      document.head.appendChild(styleEl);
    }
    window.print();
  };


  const cancelInvoice = async (bill) => {
    if (bill.status === 'cancelled') {
      toast('Already cancelled', 'info');
      return;
    }
    const paid = Number(bill.paidAmount || bill.paid || 0) || 0;
    if (paid > 0.009) {
      toast('Cannot cancel: invoice has payments (₹' + paid.toLocaleString('en-IN') + '). Reverse receipts first.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Cancel this invoice?',
      message: `Invoice ${bill.invoiceNumber} will be marked Cancelled (kept for audit; not deleted).`,
      confirmLabel: 'Cancel invoice',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await saveBill({ ...bill, status: 'cancelled', paidAmount: 0 }, { overwrite: true });
      try {
        /* logActivity: static import */
        await logActivity({ entityType: 'invoice', entityId: bill.invoiceNumber || bill.id, action: 'cancel' });
      } catch { /* */ }
      toast('Invoice cancelled', 'success');
      try { await loadBills(); } catch { window.location.reload(); }
    } catch (e) {
      toast(e.message || 'Cancel failed', 'error');
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 560 }}>
        <div className="fgsb-receipt-noprint" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h3 className="section-title" style={{ margin: 0 }}>Payment Receipt</h3>
          <button className="icon-btn" onClick={onClose} title="Close"><X size={18} /></button>
        </div>
        <div className="fgsb-receipt-page" style={{
          background: '#fff', color: '#111', padding: '1.5rem 1.75rem',
          border: '1px solid #e5e7eb', borderRadius: 6, fontFamily: 'Helvetica, Arial, sans-serif',
        }}>
          <div style={{ textAlign: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
            <div style={{ fontSize: '1.3rem', fontWeight: 700, letterSpacing: '0.05em' }}>{businessName}</div>
            {businessAddress && <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: 3 }}>{businessAddress}</div>}
            <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: 3 }}>
              {businessGstin && <>GSTIN: <strong>{businessGstin}</strong> · </>}
              {businessPhone && <>Ph: {businessPhone} · </>}
              {businessEmail}
            </div>
          </div>
          <div style={{ textAlign: 'center', fontSize: '1.05rem', fontWeight: 700, letterSpacing: '0.08em', marginBottom: '0.75rem' }}>
            PAYMENT RECEIPT
          </div>
          <table style={{ width: '100%', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
            <tbody>
              <tr><td style={{ padding: '3px 0', color: '#475569' }}>Receipt No.</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{receiptNo}</td></tr>
              <tr><td style={{ padding: '3px 0', color: '#475569' }}>Payment Date</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{payment.date ? new Date(payment.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}</td></tr>
              <tr><td style={{ padding: '3px 0', color: '#475569' }}>Against Invoice</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{bill.invoiceNumber}</td></tr>
              <tr><td style={{ padding: '3px 0', color: '#475569' }}>Payment Mode</td><td style={{ textAlign: 'right', fontWeight: 600 }}>{paymentModeLabel}</td></tr>
              {payment.note && <tr><td style={{ padding: '3px 0', color: '#475569' }}>Ref / Note</td><td style={{ textAlign: 'right' }}>{payment.note}</td></tr>}
            </tbody>
          </table>
          <div style={{ border: '1px solid #cbd5e1', borderRadius: 4, padding: '0.75rem', marginBottom: '0.75rem' }}>
            <div style={{ fontSize: '0.75rem', color: '#475569' }}>Received with thanks from</div>
            <div style={{ fontSize: '1rem', fontWeight: 700, marginTop: 3 }}>{clientName}</div>
            {clientAddress && <div style={{ fontSize: '0.72rem', color: '#475569' }}>{clientAddress}</div>}
            {clientPhone && <div style={{ fontSize: '0.72rem', color: '#475569' }}>Ph: {clientPhone}</div>}
          </div>
          <div style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: 4, padding: '0.75rem', marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: '0.85rem', color: '#334155' }}>Amount Received</span>
              <span style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a' }}>{formatCurrency(payment.amount, currency)}</span>
            </div>
            {currency === 'INR' && (
              <div style={{ fontSize: '0.75rem', color: '#475569', marginTop: 4, fontStyle: 'italic' }}>
                In words: {numberToWords(Number(payment.amount) || 0)}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: '#334155', marginBottom: '1rem' }}>
            <span>Invoice Total: <strong>{formatCurrency(Number(bill.totalAmount) || 0, currency)}</strong></span>
            <span>Total Paid: <strong>{formatCurrency(Number(bill.paidAmount) || 0, currency)}</strong></span>
            {/* v1.10.22 — surface overpayments explicitly. Was previously
                clamped to zero via Math.max, silently swallowing the
                "customer paid extra by ₹X" case. */}
            <span>
              {remaining < -0.005
                ? <>Overpaid: <strong style={{ color: '#059669' }}>{formatCurrency(Math.abs(remaining), currency)}</strong></>
                : <>Balance: <strong style={{ color: remaining > 0.005 ? '#dc2626' : '#059669' }}>{formatCurrency(Math.max(0, remaining), currency)}</strong></>}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2rem', fontSize: '0.75rem', color: '#475569' }}>
            <div><div style={{ borderTop: '1px solid #94a3b8', paddingTop: 4, minWidth: 140, textAlign: 'center' }}>Customer Signature</div></div>
            <div><div style={{ borderTop: '1px solid #94a3b8', paddingTop: 4, minWidth: 140, textAlign: 'center' }}>For {businessName}</div></div>
          </div>
          <div style={{ fontSize: '0.68rem', color: '#94a3b8', textAlign: 'center', marginTop: '0.75rem' }}>
            This is a computer-generated receipt. Recorded on {new Date(payment.recordedAt || Date.now()).toLocaleString('en-IN')}.
          </div>
        </div>
        <div className="fgsb-receipt-noprint" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.75rem' }}>
          <button className="btn btn-secondary" onClick={onClose}>Close</button>
          <button className="btn btn-primary" onClick={doPrint}><Printer size={16} /> Print Receipt</button>
        </div>
      </div>
    </div>
  );
}


function exportInvoicesCsv(bills) {
  const cols = ['invoiceNumber','invoiceDate','clientName','status','totalAmount','paidAmount','totalTaxAmount','workOrderId','currency'];
  const lines = [cols.join(',')].concat((bills || []).map(b => cols.map(c => {
    let v = b[c];
    if (c === 'invoiceDate') v = b.data?.details?.invoiceDate || b.invoiceDate || '';
    if (c === 'clientName') v = b.clientName || b.data?.client?.name || '';
    if (c === 'workOrderId') v = b.workOrderId || b.data?.workOrderId || '';
    if (c === 'status') v = b.status || 'unpaid';
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
  a.download = 'invoices-export.csv';
  a.click();
}

export default function Dashboard({ onNew, onEdit, onDuplicate, onConvert, onOpenProducts, activeProfile, listMode = false, onOpenSearch, onOpenNotifs, notifCount = 0, darkMode = false, onToggleTheme, onLogout }) {
  // v1.10.64 — requested (#55, @sangwanmail-eng): "An invoice belonging to one
  // company should not appear under the other."
  //
  // Bills and the active business load independently, so filtering at load
  // time would race — whichever arrived second would be ignored. Instead the
  // raw list is held and the visible list derived, which stays correct when
  // either changes, including when the user switches business from the
  // header without a reload.
  //
  // Anything that cannot be attributed to a business is SHOWN, never hidden.
  // See belongsToProfile() in utils.js for why that matters here.
  const [allBills, setBills] = useState([]);
  const [workOrderMap, setWorkOrderMap] = useState({}); // id -> display number
  const [profileState, setProfileState] = useState(null);

  // v1.10.65 — requested (#58 item 1, @sangwanmail-eng): "Dashboard should
  // refresh automatically after company switch."
  //
  // It did not, because the dashboard fetched the business ONCE when it
  // mounted. Switching business from the header updated the app, but this
  // screen never heard about it and kept showing the previous company's
  // invoices until a manual reload.
  //
  // The live value is now passed in as a prop, so a switch re-filters
  // immediately. The locally fetched copy stays as a fallback for the first
  // paint, before the prop has arrived.
  const profile = activeProfile ?? profileState;

  const bills = useMemo(
    () => allBills.filter(b => belongsToProfile(b, profile)),
    [allBills, profile],
  );
  const [purchasesList, setPurchasesList] = useState([]);
  const [filtered, setFiltered] = useState([]);
  // v1.10.66 (#64 item 3) — the headline cards are computed from `bills`, the
  // list already narrowed to the active business. They used to be summed in
  // loadBills() from the raw server response, so Total Invoiced, Tax Collected,
  // Outstanding and the invoice count added up EVERY company's invoices while
  // the table underneath showed only one.
  const stats = useMemo(() => {
    const byCurrency = {};
    const byMonth = {};
    const byClient = {};
    const aging = { notDue: 0, d0_30: 0, d31_60: 0, d61_90: 0, d90p: 0 };
    const today = new Date();
    today.setHours(0,0,0,0);
    for (const b of bills) {
      if ((b.invoiceType || '').toLowerCase().includes('proforma') || (b.invoiceType || '').toLowerCase().includes('quotation')) continue;
      const cur = b.currency || b.data?.invoiceOptions?.currency || 'INR';
      if (!byCurrency[cur]) byCurrency[cur] = { total: 0, tax: 0, unpaid: 0, received: 0 };
      // Skip cancelled for KPIs
      if ((b.status || '') === 'cancelled') continue;
      byCurrency[cur].total += Number(b.totalAmount) || 0;
      byCurrency[cur].tax += Number(b.totalTaxAmount) || 0;
      // Total Received = sum of all paid amounts (partial + full). Prior bug only
      // counted paidAmount when status !== 'paid', so fully paid invoices showed ₹0.
      const paid = Number(b.paidAmount) || 0;
      byCurrency[cur].received = (byCurrency[cur].received || 0) + paid;
      const due = Math.max(0, (Number(b.totalAmount) || 0) - paid - (Number(b.cnApplied) || 0));
      if (b.status !== 'paid' && b.status !== 'credit-adjusted' && b.status !== 'credit-balance' && due > 0.01) {
        byCurrency[cur].unpaid += due;
        const dueDate = b.data?.details?.dueDate || b.dueDate || b.data?.details?.invoiceDate;
        if (dueDate) {
          const dd = new Date(dueDate);
          const days = Math.floor((today - dd) / 86400000);
          if (days < 0) aging.notDue += due;
          else if (days <= 30) aging.d0_30 += due;
          else if (days <= 60) aging.d31_60 += due;
          else if (days <= 90) aging.d61_90 += due;
          else aging.d90p += due;
        } else aging.d0_30 += due;
      }
      const idate = b.data?.details?.invoiceDate || b.invoiceDate || '';
      if (idate.length >= 7) {
        const m = idate.slice(0, 7);
        byMonth[m] = (byMonth[m] || 0) + (b.totalAmount || 0);
      }
      const cn = b.clientName || b.data?.client?.name || 'Unknown';
      byClient[cn] = (byClient[cn] || 0) + (b.totalAmount || 0);
    }
    const monthKeys = Object.keys(byMonth).sort().slice(-6);
    const topClients = Object.entries(byClient).sort((a,b) => b[1]-a[1]).slice(0, 5).map(([name, amount]) => ({ name, amount }));
    const bySite = {};
    const byState = {};
    bills.forEach(b => {
      if ((b.invoiceType || 'tax-invoice') !== 'tax-invoice' || b.status === 'cancelled') return;
      const site = b.data?.site || b.data?.details?.site || 'Unassigned';
      bySite[site] = (bySite[site] || 0) + (Number(b.totalAmount) || 0);
      const st = b.data?.client?.state || b.data?.details?.placeOfSupply || 'Unknown';
      byState[st] = (byState[st] || 0) + (Number(b.totalAmount) || 0);
    });
    const topSites = Object.entries(bySite).sort((a,b) => b[1]-a[1]).slice(0, 6).map(([name, amount]) => ({ name, amount }));
    const salesByState = Object.entries(byState).sort((a,b) => b[1]-a[1]).slice(0, 8).map(([name, amount]) => ({ name, amount }));
    let gstC = 0, gstS = 0, gstI = 0;
    const gstByMonth = {}; // { '2026-04': { cgst, sgst, igst } } — chart only
    bills.forEach(b => {
      const typ = String(b.invoiceType || 'tax-invoice').toLowerCase();
      if (!isRevenueDocument(b) && !isCreditNote(b)) return;
      if (b.status === 'cancelled') return;
      const t = b.data?.totals || {};
      const c = Number(t.cgst) || 0;
      const s = Number(t.sgst) || Number(t.utgst) || 0;
      const ig = Number(t.igst) || 0;
      if (c || s || ig) {
        gstC += c; gstS += s; gstI += ig;
      } else if (b.totalTaxAmount) {
        // Unknown split: put full tax under IGST so chart is not empty
        gstI += Number(b.totalTaxAmount) || 0;
      }
      const idate = b.data?.details?.invoiceDate || b.invoiceDate || '';
      if (idate.length >= 7) {
        const m = idate.slice(0, 7);
        if (!gstByMonth[m]) gstByMonth[m] = { cgst: 0, sgst: 0, igst: 0 };
        gstByMonth[m].cgst += c;
        gstByMonth[m].sgst += s;
        if (c || s || ig) gstByMonth[m].igst += ig;
        else if (b.totalTaxAmount) gstByMonth[m].igst += Number(b.totalTaxAmount) || 0;
      }
    });
    const gstBreakdown = { cgst: gstC, sgst: gstS, igst: gstI };
    return { byCurrency, count: bills.length, byMonth, monthKeys, topClients, topSites, salesByState, aging, gstBreakdown, gstByMonth };
  }, [bills]);

  const secondaryKpis = useMemo(() => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    let monthSales = 0;
    for (const b of bills) {
      const st = String(b.status || '').toLowerCase();
      if (st === 'cancelled' || st === 'converted') continue;
      const idate = String(b.data?.details?.invoiceDate || b.invoiceDate || b.date || '');
      if (idate.slice(0, 7) !== ym) continue;
      monthSales += revenueSignedAmount(b);
    }
    const drafts = bills.filter((b) => {
      const st = String(b.status || '').toLowerCase();
      if (st === 'draft') return true;
      if (Number(b.docstatus) === 0 && !['unpaid', 'partial', 'paid', 'overdue', 'cancelled', 'converted', 'sent', 'accepted'].includes(st)) return true;
      return false;
    }).length;
    const openInv = bills.filter((b) => {
      if (!isRevenueDocument(b)) return false;
      const st = String(b.status || '').toLowerCase();
      if (st === 'paid' || st === 'cancelled' || st === 'credit-adjusted' || st === 'credit-balance') return false;
      return ((Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0) - (Number(b.cnApplied) || 0)) > 1;
    }).length;
    let monthPurchases = 0;
    const byMonthPurchases = {};
    for (const p of (purchasesList || [])) {
      if (String(p.status || '').toLowerCase() === 'cancelled') continue;
      const d = String(p.date || p.billDate || p.invoiceDate || '').slice(0, 7);
      const amt = Number(p.totalAmount ?? p.grandTotal ?? p.amount ?? 0) || 0;
      if (d) byMonthPurchases[d] = (byMonthPurchases[d] || 0) + amt;
      if (d === ym) monthPurchases += amt;
    }
    return { monthSales, monthPurchases, drafts, openInv, byMonthPurchases, currentYm: ym };
  }, [bills, purchasesList]);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  

  const [fyFilter, setFyFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // KPI card → Invoices: apply filters from session (survives remount)
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('sd_invoice_list_filters');
      if (!raw) return;
      sessionStorage.removeItem('sd_invoice_list_filters');
      const f = JSON.parse(raw);
      if (f.typeFilter) setTypeFilter(f.typeFilter);
      if (f.statusFilter) setStatusFilter(f.statusFilter);
      if (f.dateFrom != null) setDateFrom(f.dateFrom);
      if (f.dateTo != null) setDateTo(f.dateTo);
      if (f.fyFilter) setFyFilter(f.fyFilter);
    } catch (_) {}
  }, []);

  // Bulk-selection state. Stores a Set of bill IDs (not the bills themselves)
  // so we don't hold stale references when the underlying bill is edited
  // elsewhere. Cleared whenever filters change so the user doesn't accidentally
  // bulk-act on bills they can no longer see.
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  // v1.9.4 — column picker. Persist to localStorage. Default set matches
  // the pre-v1.9.4 hardcoded columns so no visual change on upgrade.
  const [visibleColumns, setVisibleColumns] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('gst_dashboardColumns') || 'null');
      if (saved && typeof saved === 'object') return saved;
    } catch { /* ignore */ }
    return {
      date: true, invoice: true, type: true, client: true, amount: true,
      status: true, actions: true, printed: false, currency: false, dueDate: true, daysOverdue: true, workOrder: true,
    };
  });
  const [showColumnPicker, setShowColumnPicker] = useState(false);
  useEffect(() => {
    try { localStorage.setItem('gst_dashboardColumns', JSON.stringify(visibleColumns)); } catch { /* ignore */ }
  }, [visibleColumns]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [revisionModal, setRevisionModal] = useState(null); // { invoiceNumber, rows }
  const [revisionLoading, setRevisionLoading] = useState(false);
  const [paymentModal, setPaymentModal] = useState(null);
  // v1.10.9 — receipt modal state. Opens automatically after
  // recordPayment succeeds; can also be opened via openReceiptFor(...)
  // for reprints.
  const [receiptTarget, setReceiptTarget] = useState(null); // { bill, payment, remaining }

  // v1.10.13 — full-edit payment modal. { bill, idx, form: { amount, date, mode, note } }
  const [editPaymentModal, setEditPaymentModal] = useState(null);
  const [paymentInput, setPaymentInput] = useState({ amount: '', tds: '', charges: '', date: '', mode: 'bank-transfer', note: '' });
  const [showRemindAll, setShowRemindAll] = useState(false);
  const [clients, setClients] = useState([]);
  const [lowStockProducts, setLowStockProducts] = useState([]);
  const [dashRange, setDashRange] = useState(() => (getChartPrefs()?.dateRange || '12M'));

  // v1.10.4 — audit M14. getFYOptions is date-based (only changes across
  // April-1 boundary); memoize with an empty dep so we run it once per
  // component mount, not on every render.
  const fyOptions = useMemo(() => getFYOptions(), []);

  const loadBills = async () => {
    try {
      const data = await getAllBills();
      try {
        const pur = await getAllPurchases();
        setPurchasesList(Array.isArray(pur) ? pur : (pur?.items || []));
      } catch { setPurchasesList([]); }
      try {
        const wos = await getAllWorkOrders().catch(() => []);
        const map = {};
        (wos || []).forEach(w => {
          const label = w.woNumber || w.number || w.title || w.id;
          if (w.id) map[w.id] = label;
          if (w.woNumber) map[w.woNumber] = w.woNumber;
        });
        setWorkOrderMap(map);
      } catch { /* ignore */ }
      const today = new Date().toISOString().split('T')[0];

      // v1.10.41 — Orphaned-payment reconciliation. Reported: user
      // recorded a payment in an older version — the receipt file
      // exists on disk (Receipts page shows it) but the bill's
      // paidAmount stayed at 0 and Dashboard showed the invoice as
      // Overdue with PAID = "—". Root cause was cross-file data
      // drift: receipts persist in data/receipts/*.json with a
      // billId reference; bills persist in data/bills/*.json with
      // their own payments[] array. If a save regression or stale
      // editingBill overwrite ever emptied the bill's payments,
      // the receipt survived but the linkage was lost.
      //
      // Reconciliation: for every receipt with a bill reference,
      // check if the bill's payments array contains a matching
      // entry (by receiptNo or by amount+date+mode). If not, merge
      // it back and re-save the bill. Runs once per Dashboard mount,
      // catches this whole class of orphaned-payment bugs
      // retroactively, and silently no-ops in the healthy case.
      let reconciled = 0;
      try {
        const receipts = await getAllReceipts().catch(() => []);
        const receiptsByBillKey = new Map();
        for (const r of receipts) {
          const key = r.billId || r.againstInvoice;
          if (!key) continue;
          if (!receiptsByBillKey.has(key)) receiptsByBillKey.set(key, []);
          receiptsByBillKey.get(key).push(r);
        }
        const reconcileWrites = [];
        for (const bill of data) {
          if (isCancelled(bill) || bill.is_deleted || bill.deleted) continue;
          // v1.10.66 (#64) — only a receipt from the business that raised the
          // invoice may repair it. Two businesses can share an invoice number,
          // and matching on the number alone posted one company's payment onto
          // the other company's invoice every time the Dashboard opened.
          // Receipts saved before businesses were separated carry no business
          // and still match, as before.
          const rcpts = (receiptsByBillKey.get(bill.id) || receiptsByBillKey.get(bill.invoiceNumber) || [])
            .filter(r => belongsToProfile(bill, { gstin: r.ownerGstin, businessName: r.ownerName }));
          if (!rcpts.length) continue;
          const currentPayments = Array.isArray(bill.payments) ? bill.payments : [];
          const missing = rcpts.filter(r => {
            // Match by receiptNo (post-v1.10.10 payments store the receipt no),
            // OR by amount+date signature for pre-v1.10.10 payments.
            return !currentPayments.some(p =>
              (r.receiptNo && p.receiptNo === r.receiptNo)
              || (Math.abs((Number(p.amount) || 0) - (Number(r.amount) || 0)) < 0.005
                  && p.date === r.date
                  && (p.mode || '').toLowerCase() === (r.paymentMode || '').toLowerCase().replace(' ', '-'))
            );
          });
          if (!missing.length) continue;
          const modeMap = { 'Bank Transfer': 'bank-transfer', 'UPI': 'upi', 'Cash': 'cash', 'Cheque': 'cheque', 'Card': 'card', 'Other': 'other' };
          const merged = [...currentPayments, ...missing.map(r => ({
            id: r.id || ('pay_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
            amount: Number(r.amount) || 0,
            date: r.date,
            mode: modeMap[r.paymentMode] || (r.paymentMode || 'other').toLowerCase().replace(' ', '-'),
            note: r.note || (r.receiptNo ? `Reconciled from receipt ${r.receiptNo}` : 'Reconciled from orphaned receipt'),
            recordedAt: r.recordedAt || new Date().toISOString(),
            receiptNo: r.receiptNo,
          }))];
          const totalPaid = merged.reduce((s, p) => s + (Number(p.amount) || 0), 0);
          const billTotal = Number(bill.totalAmount) || 0;
          const nextStatus = totalPaid >= billTotal && billTotal > 0
            ? 'paid'
            : (totalPaid > 0 ? 'partial' : 'unpaid');
          // Mutate the in-memory bill so setBills(data) below shows the
          // reconciled value immediately; also queue the server write.
          bill.payments = merged;
          bill.paidAmount = totalPaid;
          bill.status = nextStatus;
          reconciled += missing.length;
          reconcileWrites.push(saveBill(bill, { overwrite: true }).catch(() => null));
        }
        if (reconcileWrites.length) await Promise.allSettled(reconcileWrites);
      } catch { /* non-fatal — worst case, user still sees orphaned state */ }
      if (reconciled > 0) {
        toast(`Reconciled ${reconciled} orphaned payment${reconciled === 1 ? '' : 's'} against ${reconciled === 1 ? 'its' : 'their'} invoice${reconciled === 1 ? '' : 's'}`, 'success', 6000);
      }

      // Auto-detect overdue: if due date passed and not paid, mark as overdue.
      // Previously this did sequential `await saveBill(bill)` inside a for-loop,
      // which (a) made N round-trips serialised and (b) silently stopped on the
      // first failure. Now we collect dirty bills and save them concurrently via
      // allSettled so one slow save can't block the rest.
      // Auto-detect overdue ONLY for receivable invoices (never Quotations, Proformas, DCs, or Credit Notes).
      const dirty = data.filter(bill => {
        if (!isReceivableDueType(bill.invoiceType || bill.data?.invoiceType)) return false;
        const dueDate = bill.data?.details?.dueDate;
        const st = String(bill.status || '').toLowerCase();
        return dueDate && dueDate < today && !['paid', 'overdue', 'cancelled', 'converted', 'accepted', 'draft'].includes(st);
      });
      if (dirty.length > 0) {
        const updates = dirty.map(bill => { bill.status = 'overdue'; return saveBill(bill, { overwrite: true }); });
        await Promise.allSettled(updates);
      }

      // Headline totals are derived from the business-filtered list (`stats`).
      setBills(data);
    } catch {
      toast('Failed to load invoices', 'error');
    }
  };

  useEffect(() => {
    loadBills();
    getProfile().then(p => setProfileState(p)).catch(() => {});
    getAllClients().then(c => setClients(c)).catch(() => {});
    // Pull the stock-alert config alongside products so the Dashboard's
    // low-stock card honours the user's threshold + on/off preference.
    Promise.all([
      getAllProducts().catch(() => []),
      getStockAlertSettings().catch(() => ({ enabled: true, threshold: 5 })),
    ]).then(([prods, cfg]) => {
      if (cfg?.enabled === false) { setLowStockProducts([]); return; }
      const threshold = Number(cfg?.threshold ?? 5);
      setLowStockProducts(prods.filter(p => (p.stock ?? 0) <= threshold));
    });
  }, []);

  useEffect(() => {
    let result = bills;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const qNum = q.replace(/[,₹\s]/g, '');
      result = result.filter(b => {
        const items = Array.isArray(b.data?.items) ? b.data.items : [];
        const itemHay = items.map(it => `${it.name || ''} ${it.description || ''} ${it.hsn || it.sac || ''}`).join(' ');
        const hay = [
          b.clientName, b.data?.client?.name,
          b.invoiceNumber, b.id,
          b.clientGstin, b.data?.client?.gstin,
          b.data?.client?.phone, b.data?.client?.email, b.data?.client?.state,
          b.status, b.invoiceType,
          b.site, b.data?.details?.site,
          b.workOrderNo, b.data?.details?.workOrderNo, b.data?.details?.poNumber,
          b.invoiceDate, b.data?.details?.dueDate,
          b.data?.customNotes, b.data?.internalNote,
          String(b.totalAmount ?? ''),
          String(b.paidAmount ?? ''),
          itemHay,
        ].map(x => String(x || '').toLowerCase()).join(' ');
        return hay.includes(q) || (qNum.length >= 2 && /^\d+(\.\d+)?$/.test(qNum) && hay.replace(/[,₹\s]/g, '').includes(qNum));
      });
    }
    if (typeFilter !== 'all' && typeFilter !== 'receivable') {
      result = result.filter(b => (b.invoiceType || 'tax-invoice') === typeFilter);
    } else if (typeFilter === 'receivable') {
      // Align with dashboard Outstanding KPI (revenue docs with open balance)
      result = result.filter(b => {
        const t = String(b.invoiceType || 'tax-invoice').toLowerCase();
        if (/proforma|quotation|estimate|delivery|challan|credit/.test(t)) return false;
        return true; // tax-invoice, debit-note, bill-of-supply, etc.
      });
    }
    if (statusFilter === 'open') {
      // Outstanding / awaiting payment = unpaid + partial + overdue
      result = result.filter(b => {
        const st = String(b.status || 'unpaid').toLowerCase();
        const bal = (Number(b.totalAmount) || 0) - (Number(b.paidAmount) || 0) - (Number(b.cnApplied) || 0);
        return bal > 0.5 && (st === 'unpaid' || st === 'partial' || st === 'overdue' || st === '');
      });
    } else if (statusFilter !== 'all') {
      result = result.filter(b => (b.status || 'unpaid') === statusFilter);
    }
    if (fyFilter !== 'all') {
      const fy = fyOptions.find(f => f.value === fyFilter);
      if (fy) result = result.filter(b => b.invoiceDate >= fy.from && b.invoiceDate <= fy.to);
    }
    if (dateFrom) result = result.filter(b => b.invoiceDate >= dateFrom);
    if (dateTo) result = result.filter(b => b.invoiceDate <= dateTo);
    setFiltered(result);
  }, [bills, search, typeFilter, statusFilter, fyFilter, dateFrom, dateTo]);

  const typeCounts = useMemo(() => {
    const counts = { all: 0, 'tax-invoice': 0, proforma: 0, quotation: 0, 'credit-note': 0, 'debit-note': 0, 'delivery-challan': 0 };
    const norm = (raw) => {
      const s = String(raw || 'tax-invoice').toLowerCase();
      if (/proforma|estimate/.test(s)) return 'proforma';
      if (/quot/.test(s)) return 'quotation';
      if (/credit/.test(s)) return 'credit-note';
      if (/debit/.test(s)) return 'debit-note';
      if (/challan|delivery/.test(s)) return 'delivery-challan';
      if (/tax|invoice|bill-of-supply/.test(s)) return 'tax-invoice';
      return s;
    };
    for (const b of bills || []) {
      if (String(b.status || '').toLowerCase() === 'cancelled') continue; // optional: still count cancelled under type
      const t = norm(b.invoiceType || b.data?.invoiceType);
      counts[t] = (counts[t] || 0) + 1;
      counts.all += 1;
    }
    return counts;
  }, [bills]);


  const handleDelete = async (bill) => {
    const noun = docNoun(bill.invoiceType || bill.data?.invoiceType);
    const NounCap = noun.charAt(0).toUpperCase() + noun.slice(1);
    // No hard delete for GST documents — cancel keeps number + audit trail
    if ((bill.status || '') === 'cancelled') {
      toast(`${NounCap} is already cancelled`, 'info');
      return;
    }
    const paid = Number(bill.paidAmount || bill.paid || 0) || 0;
    if (paid > 0.009) {
      toast(`Cannot cancel: ${noun} has payments (₹` + paid.toLocaleString('en-IN') + '). Reverse receipts first.', 'error');
      return;
    }
    const ok = await confirmAction({
      title: `Cancel this ${noun}?`,
      message: `${NounCap} ${bill.invoiceNumber} will be marked Cancelled (kept for audit). Numbers are never reused.${noun === 'invoice' ? ' Stock will be restored for linked products.' : ''}`,
      confirmLabel: `Cancel ${noun}`,
      tone: 'warning',
    });
    if (!ok) return;
    try {
      if (bill.data?.items && isReceivableDueType(bill.invoiceType || bill.data?.invoiceType)) {
        const products = await getAllProducts();
        for (const item of bill.data.items) {
          if (!item.productId) continue;
          const product = products.find(p => p.id === item.productId);
          if (!product) continue;
          await saveProduct({ ...product, stock: (product.stock || 0) + (item.quantity || 0) });
        }
      }
      const updated = { ...bill, status: 'cancelled', cancelledAt: new Date().toISOString() };
      await saveBill(updated, { overwrite: true });
      toast(`${NounCap} cancelled. Number retained.`, 'success');
      loadBills();
    } catch (e) {
      toast(e?.message || 'Failed to cancel', 'error');
    }
  };

  const handleView = (bill) => {
    if (bill.data) onEdit(bill);
    else toast('No editable data saved for this invoice', 'warning');
  };

  const executeRecordPayment = async (bill, { amount, date, mode, note, source = 'manual' }) => {
    // Converted PI/DC must not take a second bank receipt — cash already on advance / tax invoice.
    if (!canRecordPayment(bill)) {
      throw new Error('Cannot record payment on a converted or locked document. Pay the Tax Invoice instead.');
    }
    // Merge payment onto LATEST stored bill so we never rewrite line items on a
    // finalized invoice. Server: "Only payment fields (paidAmount, payments, status) may change."
    let base = bill;
    try {
      const all = await getAllBills();
      const id = bill?.id;
      const inv = bill?.invoiceNumber;
      const found = (all || []).find(
        (b) => (id && b.id === id) || (inv && b.invoiceNumber === inv),
      );
      if (found) base = found;
    } catch (_) { /* use list copy */ }

    const billTotal = (typeof resolveBillTotal === 'function' ? resolveBillTotal(base) : parseMoney(base.totalAmount));
    let receiptNoSeq = '';
    try { receiptNoSeq = await getNextInvoiceNumber('REC', { explicitPrefix: true }); }
    catch { receiptNoSeq = 'REC/' + String(Date.now()).slice(-6); }
    const payId = 'pay_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const paymentEntry = {
      id: payId,
      amount,
      date: date || new Date().toISOString().split('T')[0],
      mode: mode || 'bank-transfer',
      note: note || '',
      recordedAt: new Date().toISOString(),
      receiptNo: receiptNoSeq,
      againstInvoice: base.invoiceNumber || base.id,
    };
    const priorPayments = Array.isArray(base.payments) ? base.payments.slice() : [];
    const payments = [...priorPayments, paymentEntry];
    const totalPaid = Math.round(payments.reduce((s, p) => s + (Number(p.amount) || 0), 0) * 100) / 100;
    const isConverted = String(base.status || '').toLowerCase() === 'converted'
      || !!(base.convertedToInvoiceId || base.data?.convertedToInvoiceId || base.data?.convertedLocked);
    let nextStatus;
    if (isConverted) nextStatus = 'converted';
    else if (totalPaid + 0.01 >= billTotal && billTotal > 0) nextStatus = 'paid';
    else if (totalPaid > 0) nextStatus = 'partial';
    else nextStatus = (base.status === 'overdue' ? 'overdue' : 'unpaid');

    const updatedBill = {
      ...base,
      payments,
      paidAmount: totalPaid,
      status: nextStatus,
    };

    try {
      await saveBill(updatedBill, { overwrite: true, force: true });
      try {
        await logActivity({
          entityType: 'invoice',
          entityId: base.invoiceNumber || base.id,
          action: nextStatus === 'paid' ? 'payment_paid' : 'payment',
          diff: {
            amount,
            paidAmount: totalPaid,
            status: nextStatus,
            receiptNo: paymentEntry.receiptNo,
            mode: paymentEntry.mode,
          },
        });
      } catch { /* ignore */ }
    } catch (e1) {
      const msg = String(e1?.message || e1 || '');
      if (/locked|payment fields|final/i.test(msg)) {
        try {
          await saveBill(updatedBill, { overwrite: true, force: true });
        } catch (e2) {
          throw new Error(
            (e2?.message || msg) +
            ' (payment-only update). If this continues, open the invoice once and Save without changing lines, then record payment again.',
          );
        }
      } else {
        throw e1;
      }
    }

    try {
      await saveReceipt({
        id: paymentEntry.id,
        date: paymentEntry.date,
        receiptNo: paymentEntry.receiptNo,
        clientName: base.data?.client?.name || base.clientName || '',
        clientAddress: base.data?.client?.address || '',
        amount: paymentEntry.amount,
        paymentMode: paymentEntry.mode,
        referenceNo: paymentEntry.note || '',
        againstInvoice: base.invoiceNumber || base.id || '',
        invoiceNumber: base.invoiceNumber || '',
        invoiceType: base.invoiceType || base.data?.invoiceType || '',
        mode: paymentEntry.mode,
        note: paymentEntry.note || '',
        currency: base.currency || base.data?.invoiceOptions?.currency || 'INR',
        source,
        billId: base.id,
        ownerGstin: profile?.gstin || '',
        ownerName: profile?.businessName || '',
        profileId: profile?.id || '',
      });
    } catch { /* non-fatal */ }

    try {
      const isAdvanceApply = /advance\s*apply|from convert|_fromConvert/i.test(String(paymentEntry.note || ''))
        || paymentEntry.mode === 'advance-apply';
      const jnl = isAdvanceApply
        ? null
        : journalFromPayment(base, amount, paymentEntry.mode, {
            receiptNo: paymentEntry.receiptNo,
            paymentId: paymentEntry.id,
            againstInvoice: base.invoiceNumber || base.id,
            note: paymentEntry.note,
          });
      if (jnl) {
        jnl.againstInvoice = base.invoiceNumber || base.id;
        jnl.invoiceNumber = base.invoiceNumber || base.id;
        jnl.receiptNo = paymentEntry.receiptNo;
        jnl.refId = base.invoiceNumber || base.id;
        await saveJournal(jnl);
      }
    } catch (e) {
      console.warn('[ledger] payment journal failed', e);
    }
    return { updatedBill, paymentEntry, totalPaid, billTotal };
  };
  const changeStatus = async (bill, newStatus) => {
    const alreadyPaid = (bill.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0)
      || Number(bill.paidAmount) || 0;
    const billTotal = Number(bill.totalAmount) || 0;
    const outstanding = Math.max(0, billTotal - alreadyPaid - (Number(bill.cnApplied) || 0));
    const today = new Date().toISOString().split('T')[0];
    let updated = { ...bill, status: newStatus };

    // Paid / Partial — formal payment + journal + sequential REC (never status-only for partial)
    if (newStatus === 'paid' || newStatus === 'partial') {
      let postAmt = 0;
      if (newStatus === 'paid') {
        postAmt = outstanding;
        updated.paidAmount = billTotal;
      } else {
        let raw = null;
        try {
          raw = await promptAction({
            title: 'Partial payment amount',
            message: `Outstanding: ${formatCurrency(outstanding, bill.currency || 'INR')}. Enter amount received.`,
            placeholder: String(outstanding || ''),
            confirmLabel: 'Record payment',
          });
        } catch { raw = null; }
        postAmt = parseMoney(raw);
        if (!isFinite(postAmt) || postAmt <= 0) {
          toast('Partial payment cancelled — amount required for ledger', 'warning');
          return;
        }
        if (postAmt > outstanding + 0.05) {
          toast(`Amount ₹${postAmt.toFixed(2)} exceeds outstanding ₹${outstanding.toFixed(2)}`, 'error');
          return;
        }
        updated.paidAmount = Math.min(billTotal, alreadyPaid + postAmt);
        updated.status = (updated.paidAmount + 0.01 >= billTotal) ? 'paid' : 'partial';
      }
      if (postAmt > 0.005) {
        await executeRecordPayment(updated, {
          amount: postAmt,
          date: today,
          mode: 'bank-transfer',
          note: newStatus === 'paid' ? 'Marked paid' : 'Partial payment',
          source: 'status-change',
        });
      } else {
        await saveBill(updated, { overwrite: true });
      }
    
    
    } else if (newStatus === 'unpaid' || newStatus === 'pending') {
      const proceed = await confirmAction({
        title: 'Mark unpaid and issue reversal voucher(s)?',
        message: 'Keeps original receipt & payment history intact for audit, marks them Reversed, posts linked Reversal Voucher(s) (RV/...) + reversing journals, and sets paid amount to ₹0.',
        confirmLabel: 'Reverse & mark unpaid',
        tone: 'warning',
      }).catch(() => false);
      if (!proceed) return;

      const reasonInput = await promptAction({
        title: 'Reason for reversing receipt(s)',
        message: 'Recorded permanently on the Reversal Voucher (RV/...) for CA audit trail.',
        defaultValue: 'Marked unpaid by user',
        confirmLabel: 'Issue Reversal',
        tone: 'warning',
      });
      if (reasonInput === null) return;
      const revReason = String(reasonInput).trim() || 'Marked unpaid by user';

      const priorPayments = Array.isArray(bill.payments) ? [...bill.payments] : [];
      const priorPaid = Number(bill.paidAmount) || priorPayments
        .filter(p => p && !p.reversed && p.status !== 'reversed')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);

      // 1. Soft-reverse receipts FIRST (issues RV/... voucher + reverses GL journal + marks bill.payments row reversed)
      let receiptsCleared = 0;
      const reversedReceiptIds = new Set();
      let lastUpdatedBill = null;
      try {
        const receipts = await getAllReceipts().catch(() => []);
        const inv = String(bill.invoiceNumber || '');
        const bid = String(bill.id || '');
        const idsToReverse = new Set();
        for (const r of (receipts || [])) {
          if (!r || r.isReversed || r.isReversal || r.status === 'reversed' || r.voucherType === 'reversal') continue;
          const key = String(r.billId || r.againstInvoice || '');
          if (r.id && key && (key === bid || key === inv)) idsToReverse.add(String(r.id));
        }
        for (const p of priorPayments) {
          if (p && p.id && !p.reversed && p.status !== 'reversed') idsToReverse.add(String(p.id));
        }
        for (const rid of idsToReverse) {
          try {
            const rvRes = await reverseReceipt(rid, revReason);
            if (rvRes && rvRes.bill) lastUpdatedBill = rvRes.bill;
            reversedReceiptIds.add(rid);
            receiptsCleared++;
          } catch (e) { console.warn('reverse receipt', e); }
        }
      } catch (e) { console.warn('receipt reverse', e); }

      // Preserve payment history (mark reversed instead of wiping bill.payments = [])
      const nowIso = new Date().toISOString();
      const basePayments = lastUpdatedBill && Array.isArray(lastUpdatedBill.payments) ? lastUpdatedBill.payments : priorPayments;
      const preservedPayments = basePayments.map(p => (
        !p || p.reversed || p.status === 'reversed'
          ? p
          : { ...p, reversed: true, status: 'reversed', reversedAt: nowIso, reversalReason: revReason }
      ));
      updated.paidAmount = 0;
      updated.payments = preservedPayments;
      updated.status = 'unpaid';
      if (updated.data && typeof updated.data === 'object') {
        updated.data = { ...updated.data, payments: preservedPayments, paidAmount: 0 };
      }
      try {
        await saveBill(updated, { overwrite: true });
      } catch (e) {
        toast('Could not update invoice status', 'error');
        return;
      }

      let reversed = reversedReceiptIds.size;
      try {
        const glOn = await isGlEngineOn().catch(() => false);
        const journals = await getAllJournals().catch(() => []);
        const inv = String(bill.invoiceNumber || '');
        const bid = String(bill.id || '');
        const related = (journals || []).filter(j => {
          if (!j || j.glEngine === true || j.refType === 'payment-reversal' || j.isReversed || j.isReversal) return false;
          if (!['payment', 'advance', 'receipt'].includes(String(j.refType || j.sourceType || ''))) return false;
          if ((journals || []).some(x => x && x.reversesId === j.id)) return false;
          const id = String(j.id || '');
          return (
            String(j.refId || '') === bid || String(j.refId || '') === inv
            || String(j.againstInvoice || '') === inv
            || String(j.invoiceNumber || '') === inv
            || (bid && id.includes(bid))
          );
        });

        for (const j of related) {
          try {
            const rev = journalReversePayment(j);
            if (rev && rev.entries && rev.entries.length) {
              await saveJournal(rev);
              reversed++;
            }
          } catch (e) { console.warn('reverse one journal', e); }
        }

        // Legacy-only fallback when GL engine is OFF and no matching journal existed
        if (!glOn && reversed === 0 && (priorPayments.length > 0 || priorPaid > 0.01)) {
          const toReverse = priorPayments.length
            ? priorPayments
            : [{ amount: priorPaid, mode: 'bank-transfer', date: new Date().toISOString().split('T')[0], id: 'manual' }];
          for (const p of toReverse) {
            const amt = parseMoney(p.amount);
            if (amt < 0.01) continue;
            const isCash = String(p.mode || '').toLowerCase().includes('cash');
            const party = bill.clientName || bill.data?.client?.name || '';
            const srcType = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
            const isAdv = srcType.includes('proforma') || srcType.includes('quot');
            const creditAcc = isAdv ? 'Advance from Customers' : 'Sundry Debtors';
            const rev = {
              id: 'jnl_rev_direct_' + (p.id || Date.now()) + '_' + Math.random().toString(36).slice(2, 6),
              date: new Date().toISOString().split('T')[0],
              narration: isAdv
                ? `Reversal of Advance Receipt against ${inv}`
                : `Reversal of Receipt against ${inv}`,
              refType: 'payment-reversal',
              refId: bid || inv,
              againstInvoice: inv,
              party,
              clientName: party,
              entries: [
                { account: isCash ? 'Cash' : 'Bank', debit: 0, credit: amt, party },
                { account: creditAcc, debit: amt, credit: 0, party },
              ],
            };
            try {
              await saveJournal(rev);
              reversed++;
            } catch (e) { console.warn('direct reverse failed', e); }
          }
        }

        // Optimistic UI — paid total becomes ₹0 while preserving reversed payment history
        setBills(prev => (prev || []).map(b =>
          (b.id === bill.id || b.invoiceNumber === bill.invoiceNumber)
            ? { ...b, status: 'unpaid', paidAmount: 0, payments: preservedPayments }
            : b
        ));

        if (reversed > 0) {
          toast(`Marked unpaid (₹0). Reversed ${reversed} journal(s).${receiptsCleared ? ` Cleared ${receiptsCleared} receipt(s).` : ''}`, 'success');
        } else {
          toast(`Marked unpaid (₹0).${receiptsCleared ? ` Cleared ${receiptsCleared} receipt(s).` : ' No payment journals found to reverse.'}`, 'info');
        }
      } catch (e) {
        console.warn('[ledger] unpaid reversal failed', e);
        toast('Marked unpaid (₹0) but journal reverse failed — check Books → Journals', 'warning');
      }
      await loadBills();
      return; // avoid second "Marked as unpaid" toast below

} else if (newStatus === 'cancelled') {
      const paid = Number(bill.paidAmount || bill.paid || 0) || 0;
      if (paid > 0.009) {
        toast('Cannot cancel: invoice has payments (₹' + paid.toLocaleString('en-IN') + '). Reverse receipts first.', 'error');
        return;
      }
      const proceed = await confirmAction({
        title: 'Cancel this invoice?',
        message: 'Invoice will be marked Cancelled (kept for audit).',
        confirmLabel: 'Mark Cancelled',
        tone: 'warning',
      }).catch(() => false);
      if (!proceed) return;
      updated = { ...bill, status: 'cancelled' };
      try {
        await saveBill(updated, { overwrite: true });
      } catch (e) {
        toast(e?.message || 'Could not cancel invoice', 'error');
        return;
      }
      toast('Invoice cancelled', 'success');
      loadBills();
      return;
    } else {
      try {
        await saveBill(updated, { overwrite: true });
      } catch (e) {
        toast(e?.message || 'Status update failed', 'error');
        return;
      }
    }
    toast(`Marked as ${STATUS_CONFIG[updated.status]?.label || updated.status}`, 'info');
    loadBills();
  };

  
  const openRevisions = async (bill) => {
    const inv = bill.invoiceNumber || bill.id;
    setRevisionLoading(true);
    setRevisionModal({ invoiceNumber: inv, rows: [] });
    try {
      const res = await fetch(`/api/invoice-revisions?invoice=${encodeURIComponent(inv)}`);
      const rows = res.ok ? await res.json() : [];
      setRevisionModal({ invoiceNumber: inv, rows: Array.isArray(rows) ? rows : [] });
    } catch {
      setRevisionModal({ invoiceNumber: inv, rows: [], error: 'Could not load revisions' });
    } finally {
      setRevisionLoading(false);
    }
  };

const openPaymentModal = (bill) => {
    if ((bill.status || '') === 'cancelled') {
      toast('Cannot add payment to a cancelled invoice', 'warning');
      return;
    }
    const rem = Math.max(0, Math.round((resolveBillTotal(bill) - resolveAlreadyPaid(bill) - (Number(bill.cnApplied) || 0)) * 100) / 100);
    setPaymentModal(bill);
    setPaymentInput({ amount: rem > 0 ? String(rem) : '', tds: '', charges: '', date: new Date().toISOString().split('T')[0], mode: 'bank-transfer', note: '' });
  };

  const recordPayment = async () => {
    const netCash = parseMoney(paymentInput.amount);
    const tdsAmt = Math.max(0, parseMoney(paymentInput.tds) || 0);
    const chargesAmt = Math.max(0, parseMoney(paymentInput.charges) || 0);
    const totalSettled = Math.round((Math.max(0, netCash || 0) + tdsAmt + chargesAmt) * 100) / 100;
    if (!isFinite(netCash) || netCash < 0 || totalSettled <= 0) {
      toast('Enter a positive payment amount (or TDS adjustment)', 'warning'); return;
    }
    const bill = paymentModal;
    const billTotal = resolveBillTotal(bill);
    const alreadyPaid = resolveAlreadyPaid(bill);
    const outstanding = Math.max(0, Math.round((billTotal - alreadyPaid - (Number(bill.cnApplied) || 0)) * 100) / 100);
    if (totalSettled > outstanding + 0.05) {
      toast(
        `Total settled ₹${totalSettled.toFixed(2)} (Cash + TDS + Charges) exceeds outstanding ₹${outstanding.toFixed(2)}. Entry rejected.`,
        'error'
      );
      return;
    }
    try {
      let updatedBill = bill;
      let paymentEntry = null;
      let totalPaid = alreadyPaid;
      if (netCash > 0.009) {
        const res = await executeRecordPayment(
          { ...bill, totalAmount: billTotal, paidAmount: alreadyPaid },
          {
            amount: netCash,
            date: paymentInput.date,
            mode: paymentInput.mode,
            note: [paymentInput.note, tdsAmt > 0 ? `TDS ₹${tdsAmt.toFixed(2)}` : '', chargesAmt > 0 ? `Charges ₹${chargesAmt.toFixed(2)}` : ''].filter(Boolean).join(' · '),
            source: 'auto-from-payment',
          },
        );
        updatedBill = res.updatedBill;
        paymentEntry = res.paymentEntry;
        totalPaid = res.totalPaid;
      }
      // Record non-cash TDS / Bank Charges adjustment cleanly so Bank == netCash & Invoice marks Paid
      const adjTotal = Math.round((tdsAmt + chargesAmt) * 100) / 100;
      if (adjTotal > 0.009) {
        const adjId = 'jnl_tds_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5);
        const nowIso = new Date().toISOString();
        const adjEntry = {
          id: 'adj_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 5),
          receiptNo: adjId,
          amount: adjTotal,
          date: paymentInput.date,
          mode: 'tds-adjustment',
          note: [tdsAmt > 0 ? `TDS deducted ₹${tdsAmt.toFixed(2)}` : '', chargesAmt > 0 ? `Bank charges ₹${chargesAmt.toFixed(2)}` : '', paymentInput.note].filter(Boolean).join(' · '),
          recordedAt: nowIso,
        };
        const nextPays = [...(updatedBill.payments || []), adjEntry];
        totalPaid = Math.round(nextPays.reduce((s, p) => (!p || p.reversed || p.status === 'reversed' ? s : s + (Number(p.amount) || 0)), 0) * 100) / 100;
        const nextStatus = totalPaid >= billTotal - 0.05 ? 'paid' : 'partial';
        updatedBill = { ...updatedBill, paidAmount: totalPaid, status: nextStatus, payments: nextPays };
        await saveBill(updatedBill, { overwrite: true });
        try {
          const lines = [
            ...(tdsAmt > 0 ? [{ account: 'TDS Receivable', debit: tdsAmt, credit: 0, party: bill.clientName || '' }] : []),
            ...(chargesAmt > 0 ? [{ account: 'Bank Charges', debit: chargesAmt, credit: 0 }] : []),
            { account: '1300 — Sundry Debtors', accountId: 'acc_1300', debit: 0, credit: adjTotal, party: bill.clientName || '' },
          ];
          await apiFetch('/api/journals?overwrite=1', {
            method: 'POST',
            body: JSON.stringify({
              id: adjId, sourceType: 'manual_journal', sourceId: adjId, type: 'journal',
              date: paymentInput.date,
              narration: `TDS/Bank charges for ${bill.invoiceNumber || bill.id} (${bill.clientName || ''})`,
              lines, entries: lines, createdAt: nowIso,
            }),
          });
        } catch (je) {
          console.warn('[recordPayment TDS journal]', je);
        }
        if (!paymentEntry) paymentEntry = adjEntry;
      }
      toast(
        adjTotal > 0
          ? `Payment recorded: ${formatCurrency(netCash, bill.currency)} bank + ${formatCurrency(adjTotal, bill.currency)} TDS/charges`
          : `Payment of ${formatCurrency(netCash, bill.currency)} recorded`,
        'success'
      );
      setPaymentModal(null);
      setReceiptTarget({ bill: updatedBill, payment: paymentEntry, remaining: Math.max(0, billTotal - totalPaid) });
      loadBills();
    } catch (e) {
      console.error('[recordPayment]', e);
      toast(e?.message || 'Could not record payment', 'error');
    }
  };

  // v1.10.9 — Reprint / view an existing payment's receipt.
  const openReceiptFor = (bill, payment) => {
    const totalPaid = (bill.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    // v1.10.22 — signed remaining; see setReceiptTarget above for context.
    setReceiptTarget({ bill, payment, remaining: Number(bill.totalAmount || 0) - totalPaid });
  };

  // v1.10.10 — Delete/Edit a specific payment BY INDEX.
  // Prior code used `p.id === paymentId`, but legacy payments (recorded
  // before v1.10.9 which added `pay_<base36>` ids) don't have ids —
  // `(p.id || '') === undefined` matched EVERY legacy row, so editing
  // one silently edited none (or all). Now the caller passes the row
  // index directly. Modern rows still have ids for the receipt modal
  // to reference, but mutation is index-based.
  const deletePaymentAt = async (bill, idx) => {
    const target = (bill.payments || [])[idx];
    if (!target || target.reversed || target.status === 'reversed') {
      toast('This payment is already reversed.', 'info');
      return;
    }
    if (!await confirmAction({
      title: 'Reverse this payment?',
      message: 'Issues a Reversal Voucher (RV/...) and reverses the Cash/Bank journal entry. Original payment history is preserved for audit.',
      confirmLabel: 'Reverse payment',
      tone: 'warning',
    })) return;
    const reasonInput = await promptAction({
      title: 'Reason for reversing payment',
      message: 'Recorded permanently on the Reversal Voucher (RV/...) for audit trail.',
      defaultValue: 'Payment reversed',
      confirmLabel: 'Issue Reversal',
      tone: 'warning',
    });
    if (reasonInput === null) return;
    const revReason = String(reasonInput).trim() || 'Payment reversed';

    let rvInfo = null;
    try {
      let receiptIdToReverse = target?.id || null;
      if (!receiptIdToReverse && target?.receiptNo) {
        const allRcpts = await getAllReceipts().catch(() => []);
        const hit = (allRcpts || []).find(r =>
          r.receiptNo === target.receiptNo || r.receiptNumber === target.receiptNo
        );
        if (hit?.id) receiptIdToReverse = hit.id;
      }
      if (receiptIdToReverse) {
        rvInfo = await reverseReceipt(receiptIdToReverse, revReason);
      }
    } catch { /* fallback to marking payment row reversed directly */ }

    const nowIso = new Date().toISOString();
    const payments = (bill.payments || []).map((p, i) => (
      i === idx
        ? {
            ...p,
            reversed: true,
            status: 'reversed',
            reversedAt: nowIso,
            reversalReason: revReason,
            reversalVoucherNumber: rvInfo?.reversalVoucher?.receiptNumber || p.reversalVoucherNumber || '',
          }
        : p
    ));
    const totalPaid = payments.reduce((s, p) => (
      !p || p.reversed || p.status === 'reversed' ? s : s + (Number(p.amount) || 0)
    ), 0);
    const total = Number(bill.totalAmount) || 0;
    const updated = {
      ...bill,
      payments,
      paidAmount: Math.round(totalPaid * 100) / 100,
      status: totalPaid >= total - 0.01 && total > 0 ? 'paid' : (totalPaid > 0.01 ? 'partial' : 'unpaid'),
    };
    await saveBill(updated, { overwrite: true });
    toast(
      rvInfo?.reversalVoucher?.receiptNumber
        ? `Payment reversed · Voucher ${rvInfo.reversalVoucher.receiptNumber}`
        : 'Payment reversed & ledger updated',
      'success'
    );
    setPaymentModal(updated);
    loadBills();
  };

  // v1.10.13 — reported: "receipt edit option edit only enables to add
  // notes to that should give option to edit the amount too because by
  // mistake if wrong amount entered, customer without delete can edit
  // directly". Now opens a proper edit modal (see editPaymentModal
  // state + JSX below) that lets the user change amount, date, mode,
  // and note together — with the same "cannot exceed outstanding"
  // guard that recordPayment already enforces.
  const editPaymentAt = (bill, idx) => {
    const target = (bill.payments || [])[idx];
    if (!target) return;
    setEditPaymentModal({
      bill, idx,
      form: {
        amount: String(target.amount || ''),
        date: target.date || new Date().toISOString().split('T')[0],
        mode: target.mode || 'bank-transfer',
        note: target.note || '',
      },
    });
  };

  const saveEditedPayment = async () => {
    if (!editPaymentModal) return;
    const { bill, idx, form } = editPaymentModal;
    const newAmount = parseFloat(form.amount);
    if (!isFinite(newAmount) || newAmount <= 0) {
      toast('Enter a positive amount', 'warning'); return;
    }
    // Check the new total doesn't exceed the invoice unless user confirms.
    const others = (bill.payments || []).filter((_, i) => i !== idx);
    const othersSum = others.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const newTotal = othersSum + newAmount;
    const billTotal = Number(bill.totalAmount) || 0;
    if (newTotal > billTotal + 0.01) {
      const ok = await confirmAction({
        title: 'Save as overpayment?',
        message: `This edit brings the total received (${formatCurrency(newTotal, bill.currency)}) above the invoice total (${formatCurrency(billTotal, bill.currency)}).`,
        confirmLabel: 'Save overpayment',
        tone: 'warning',
      });
      if (!ok) return;
    }
    const target = (bill.payments || [])[idx];
    const withId = target.id || ('pay_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));
    const payments = (bill.payments || []).map((p, i) => i === idx
      ? { ...p, id: withId, amount: newAmount, date: form.date, mode: form.mode, note: form.note }
      : p);
    const totalPaid = payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const status = totalPaid >= billTotal && billTotal > 0 ? 'paid' : (totalPaid > 0 ? 'partial' : 'unpaid');
    const updated = { ...bill, payments, paidAmount: totalPaid, status };
    await saveBill(updated, { overwrite: true });
    // Also update the linked Receipt record so the Receipts page + GL stay in sync.
    try {
      await saveReceipt({
        id: withId,
        date: form.date,
        receiptNo: target.receiptNo || `REC/${String(withId).slice(-6)}`,
        clientName: bill.data?.client?.name || bill.clientName || '',
        clientAddress: bill.data?.client?.address || '',
        amount: newAmount,
        paymentMode: form.mode,
        referenceNo: form.note || '',
        againstInvoice: bill.invoiceNumber || bill.id || '',
        invoiceNumber: bill.invoiceNumber || '',
        invoiceType: bill.invoiceType || bill.data?.invoiceType || '',
        note: form.note || '',
        currency: bill.currency || bill.data?.invoiceOptions?.currency || 'INR',
        source: 'auto-from-payment',
        billId: bill.id,
        ownerGstin: profile?.gstin || '',
        ownerName: profile?.businessName || '',
      });
    } catch { /* non-fatal */ }
    toast('Payment updated', 'success');
    setPaymentModal(updated);
    setEditPaymentModal(null);
    loadBills();
  };

  // ---- Bulk operations ----
  // All bulk handlers fan out concurrently via Promise.allSettled so one
  // failure can't strand the rest. After every bulk action we refresh the
  // bills list and clear the selection.
  const toggleSelect = (id) => setSelectedIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleSelectAllVisible = () => setSelectedIds(prev => {
    const allVisible = filtered.every(b => prev.has(b.id));
    if (allVisible) {
      // Deselect only the visible ones, leave any off-screen selections alone
      const next = new Set(prev);
      filtered.forEach(b => next.delete(b.id));
      return next;
    }
    const next = new Set(prev);
    filtered.forEach(b => next.add(b.id));
    return next;
  });
  const clearSelection = () => setSelectedIds(new Set());
  const getSelectedBills = () => bills.filter(b => selectedIds.has(b.id));

  const bulkMarkStatus = async (newStatus) => {
    let sel = getSelectedBills();
    if (sel.length === 0) return;
    if (newStatus === 'paid') {
      const payOk = sel.filter(b => canRecordPayment(b));
      const skipped = sel.length - payOk.length;
      if (payOk.length === 0) {
        toast('Mark paid applies to open tax invoices and proforma only (not converted / quotation / DC)', 'error');
        return;
      }
      if (skipped > 0) toast(`Skipped ${skipped} non-tax document(s)`, 'info');
      sel = payOk;
    }
    if (!await confirmAction({
      title: `Mark ${sel.length} invoice${sel.length !== 1 ? 's' : ''} as ${newStatus}?`,
      message: newStatus === 'paid'
        ? 'A synthetic payment will be recorded for each so payment history + cashflow stay consistent.'
        : 'The status change is reversible — you can flip it back any time.',
      confirmLabel: `Mark as ${newStatus}`,
    })) return;
    setBulkBusy(true);
    try {
      // Bulk mark-paid must push synthetic payments per bill so payment
       // history and cashflow stay consistent — see changeStatus above for
       // the same fix on the single-row path (P1 #18).
      const nowIso = new Date().toISOString();
      const today = nowIso.slice(0, 10);
      const pendingReceipts = [];
      const updates = sel.map(b => {
        const patch = { ...b, status: newStatus };
        if (newStatus === 'paid') {
          patch.paidAmount = b.totalAmount || 0;
          const already = (b.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
          const outstanding = Math.max(0, Number(b.totalAmount) - already);
          if (outstanding > 0) {
            const payId = 'pay_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
            patch.payments = [...(b.payments || []), {
              id: payId,
              amount: outstanding, date: today, mode: 'bank-transfer',
              note: 'Marked paid (bulk)', recordedAt: nowIso,
            }];
            pendingReceipts.push({
              id: payId,
              date: today,
              clientName: b.data?.client?.name || b.clientName || '',
              amount: outstanding,
              paymentMode: 'bank-transfer',
              mode: 'bank-transfer',
              againstInvoice: b.invoiceNumber || b.id || '',
              invoiceNumber: b.invoiceNumber || '',
              invoiceType: b.invoiceType || b.data?.invoiceType || '',
              note: 'Marked paid (bulk)',
              billId: b.id,
              ownerGstin: profile?.gstin || '',
              ownerName: profile?.businessName || '',
            });
          }
        }
        return saveBill(patch, { overwrite: true });
      });
      const results = await Promise.allSettled(updates);
      if (pendingReceipts.length) {
        await Promise.allSettled(pendingReceipts.map(r => saveReceipt(r)));
      }
      const failed = results.filter(r => r.status === 'rejected').length;
      if (failed > 0) toast(`${sel.length - failed} updated, ${failed} failed`, 'warning');
      else toast(`Marked ${sel.length} as ${newStatus}`, 'success');
      clearSelection();
      loadBills();
    } catch (err) { toast('Bulk update failed: ' + err.message, 'error'); }
    setBulkBusy(false);
  };

  const bulkDelete = async () => {
    const sel = getSelectedBills();
    if (sel.length === 0) return;
    if (!await confirmAction({
      title: `Delete ${sel.length} invoice${sel.length !== 1 ? 's' : ''}?`,
      message: 'The invoices will be moved to Trash for 30 days. The PDF copies in Saved Invoices/ stay untouched.',
      confirmLabel: `Delete ${sel.length}`,
      tone: 'danger',
    })) return;
    setBulkBusy(true);
    try {
      const paidOnes = sel.filter(b => (Number(b.paidAmount || b.paid || 0) || 0) > 0.009);
      if (paidOnes.length) {
        toast(paidOnes.length + ' invoice(s) have payments and were skipped. Reverse receipts before cancel.', 'warning');
      }
      const toCancel = sel.filter(b => (Number(b.paidAmount || b.paid || 0) || 0) <= 0.009);
      if (!toCancel.length) return;
      const results = await Promise.allSettled(toCancel.map(b => saveBill({ ...b, status: 'cancelled', cancelledAt: new Date().toISOString() }, { overwrite: true })));
      const failed = results.filter(r => r.status === 'rejected').length;
      if (failed > 0) toast(`${sel.length - failed} deleted, ${failed} failed`, 'warning');
      else toast(`Deleted ${sel.length} invoice${sel.length !== 1 ? 's' : ''}`, 'success');
      clearSelection();
      loadBills();
    } catch (err) { toast('Bulk delete failed: ' + err.message, 'error'); }
    setBulkBusy(false);
  };

  const bulkExportJSON = () => {
    const sel = getSelectedBills();
    if (sel.length === 0) return;
    // Lightweight "give me these N bills as a portable file". Different from
    // the full Settings → Export Backup — this is a per-selection share, e.g.
    // for sending a CA only Q1 invoices. Could be re-imported via the
    // existing Import Backup modal (which only restores ticked sections).
    const blob = new Blob([JSON.stringify({
      exportedAt: new Date().toISOString(),
      __freegstbill_backup: true,
      __selection: true,
      bills: sel,
    }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bills-${sel.length}-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${sel.length} invoice${sel.length !== 1 ? 's' : ''} as JSON`, 'success');
  };

  // VECTOR PDF (selectable text, sharp at any zoom, ~30-80 KB instead of a 300 KB+ photo).
  // Replaces the old InvoicePreview -> html2canvas -> addImage pipeline, which produced a PDF that
  // was just one picture of the page. Pass `doc` to append to an existing jsPDF (bulk export).
  const buildBillVectorDoc = async (bill, doc = null) => {
    const data = bill.data || {};
    const ps = getPrintSettings();
    const opts = {
      pdfStyle: ps.pdfTemplate || 'classic',
      accentColor: ps.accentColor,
      ...(data.invoiceOptions || {}),
      paidAmount: Number(bill?.paidAmount ?? data.paidAmount ?? 0) || 0,
    };
    return buildVectorInvoicePdf({
      profile: data.profile || profile || {},
      client: data.client || { name: bill.clientName },
      details: data.details || { invoiceNumber: bill.invoiceNumber },
      items: data.items || [],
      totals: data.totals || { total: bill.totalAmount, grandTotal: bill.totalAmount },
      invoiceType: data.invoiceType || bill.invoiceType || 'tax-invoice',
      customTerms: data.customTerms,
      customNotes: data.customNotes,
      extraSections: data.extraSections || [],
      invoiceOptions: opts,
      printSettings: ps,
      doc,
    });
  };

  // Bulk PDF export — feature C from the v1.6.7 audit ("All March invoices
   // as one zip"). Builds each selected bill with the native vector builder
   // (buildVectorInvoicePdf) and stitches them into a single multi-page PDF. Zip would be
   // cleaner but pulling in JSZip inflates the bundle by ~140KB; one big
   // PDF is what CAs want anyway (one file to archive).
  // v1.10.35 — `billsOverride` skips the selectedIds read entirely. Used
  // by the "Quick print" filter buttons (bulkPrintByFilter) which need
  // to export a computed set WITHOUT waiting for a React state commit
  // — the old code called `setSelectedIds(new Set(target))` then
  // `setTimeout(bulkExportPDF, 20)`, but the setTimeout captured the
  // stale bulkExportPDF closure whose getSelectedBills read the OLD
  // (empty) selectedIds → silent no-op. Reported: "Paid button blinks,
  // shows nothing."
  const bulkExportPDF = async (billsOverride = null) => {
    const sel = billsOverride || getSelectedBills();
    if (sel.length === 0) return;
    if (sel.length > 100 && !await confirmAction({
      title: `Export ${sel.length} invoices?`,
      message: `This may take a minute and produce a large PDF file.`,
      confirmLabel: 'Continue',
      tone: 'warning',
    })) return;
    setBulkBusy(true);
    try {
      // One vector PDF; every invoice is appended as its own page(s).
      let doc = null;
      let firstErr = null;
      window.__fgsbBulkAbort = false;
      let ok = 0;
      for (let i = 0; i < sel.length; i++) {
        if (window.__fgsbBulkAbort) break;
        const bill = sel[i];
        if (sel.length > 5 && (i % 5 === 0)) {
          toast(`Exporting ${i + 1} of ${sel.length}…`, 'info', 1500);
        }
        try {
          doc = await buildBillVectorDoc(bill, doc);
          ok++;
        } catch (e) {
          if (!firstErr) firstErr = e;
          console.error('bulkExportPDF: skipped', bill?.invoiceNumber || bill?.id, e);
        }
        // Yield so the progress toast can paint and Abort can be clicked.
        await new Promise(r => setTimeout(r, 0));
      }
      if (window.__fgsbBulkAbort) { toast(`Aborted after ${ok} of ${sel.length}`, 'warning'); }
      window.__fgsbBulkAbort = false;
      if (ok === 0) { toast('Could not generate any PDFs' + (firstErr ? ': ' + (firstErr.message || firstErr) : ''), 'error', 8000); return; }
      const safeInv = (b) => String((b && (b.invoiceNumber || b.data?.details?.invoiceNumber || b.id)) || 'invoice').replace(/[/\\]+/g, '-');
      let filename;
      if (ok === 1 && sel.length >= 1) {
        filename = `${safeInv(sel[0])}.pdf`;
      } else if (ok > 1) {
        filename = `${safeInv(sel[0])}-${safeInv(sel[Math.min(ok, sel.length) - 1])}.pdf`;
      } else {
        filename = `invoices-${ok}-${new Date().toISOString().split('T')[0]}.pdf`;
      }
      doc.save(filename);
      toast(`Exported ${ok} of ${sel.length} invoices`, 'success');
    } catch (e) {
      toast('Bulk PDF export failed — see console', 'error');
      console.error('bulkExportPDF', e);
    }
    setBulkBusy(false);
  };

  // v1.9.1 — Quick bulk-print by filter. Reuses the existing bulkExportPDF
  // engine by temporarily overriding the selection with a computed set.
  // Selection is restored afterwards.
  const bulkPrintByFilter = async (filterKind) => {
    const targetBills = filterKind === 'all'
      ? filtered
      : filtered.filter(b => (filterKind === 'unpaid' ? (b.status || 'unpaid') === 'unpaid' : b.status === filterKind));
    if (targetBills.length === 0) {
      toast(`No ${filterKind === 'all' ? '' : filterKind + ' '}invoices to print`, 'warning');
      return;
    }
    // v1.10.35 — Pass the computed bill set directly. Prior code briefly
    // mutated selectedIds via setState then setTimeout(...bulkExportPDF)
    // which read stale state through the setTimeout closure and printed
    // nothing. Now the export runs immediately with the correct set and
    // the user's selection is left untouched.
    await bulkExportPDF(targetBills);
  };

  // v1.10.22 — Generate a single-bill PDF as a Blob. Split out of the
  // bulk-export path so the WhatsApp / native share flows can attach the
  // actual PDF via navigator.share (with a text-only URL fallback on
  // desktop / browsers that don't support file sharing yet).
  const generateSingleBillPdfBlob = async (bill) => {
    const doc = await buildBillVectorDoc(bill);
    return doc.output('blob');
  };

  // v1.10.24 — Build a rich WhatsApp / Email caption that carries the full
  // payment status. Reported: "please forward with text message too with
  // status op payment." On mobile the message rides as WhatsApp caption
  // alongside the PDF; on desktop (where PDF can't attach via Web Share)
  // this text is ALL the client sees, so we want it to stand alone.
  const buildShareMessage = (bill) => {
    const currency = bill.currency || bill.data?.invoiceOptions?.currency || 'INR';
    const fmt = (n) => formatCurrency(Number(n) || 0, currency);
    const total = Number(bill.totalAmount) || 0;
    const paidFromArr = (bill.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const paid = paidFromArr > 0 ? paidFromArr : (Number(bill.paidAmount) || 0);
    const outstanding = total - paid;
    const dueDate = bill.data?.details?.dueDate ? new Date(bill.data.details.dueDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    const invDate = bill.invoiceDate ? new Date(bill.invoiceDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '';
    const businessName = profile?.businessName || '';
    const status = (bill.status || 'unpaid').toUpperCase();

    // Payment line adapts to state: fully paid / overpaid / partial / unpaid.
    let paymentLine;
    if (outstanding < -0.005) {
      paymentLine = `Paid: ${fmt(paid)}  (Overpaid by ${fmt(Math.abs(outstanding))})`;
    } else if (outstanding <= 0.005) {
      paymentLine = `Paid: ${fmt(paid)}  ✅ FULLY PAID`;
    } else if (paid > 0.005) {
      paymentLine = `Paid: ${fmt(paid)}  ·  *Outstanding: ${fmt(outstanding)}*`;
    } else {
      paymentLine = `*Amount Due: ${fmt(total)}*`;
    }

    const lines = [
      `*Invoice: ${bill.invoiceNumber}*`,
      `Date: ${invDate}${dueDate ? `   ·   Due: ${dueDate}` : ''}`,
      `Client: ${bill.clientName}`,
      `Total: ${fmt(total)}`,
      paymentLine,
      `Status: ${status}`,
    ];
    if (businessName) lines.push('', `— ${businessName}`);
    return lines.join('\n');
  };

  const shareWhatsApp = async (bill) => {
    const msg = buildShareMessage(bill);
    await sharePdfOnWhatsApp({
      phone: bill.clientPhone || bill.data?.client?.phone || '',
      message: msg,
      title: `Invoice ${bill.invoiceNumber}`,
      filename: `${bill.invoiceNumber || 'Invoice'}.pdf`,
      getPdfBlob: () => generateSingleBillPdfBlob(bill),
      toast,
    });
  };


  const generateInvoicePdfBase64 = async (bill) => {
    if (!bill) return null;
    const data = bill.data || {};
    const doc = await buildBillVectorDoc(bill);
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    const b64 = btoa(binary);
    if (!b64 || b64.length < 200) throw new Error('PDF base64 too small (' + (b64 || '').length + ')');
    const inv = String(bill.invoiceNumber || data.details?.invoiceNumber || bill.id || 'invoice').replace(/[\/\\?%*:|"<>]+/g, '-');
    return { base64: b64, filename: inv + '.pdf', bytes: bytes.length };
  };

    const shareEmail = async (bill) => {
    // Resolve email: invoice snapshot → client master (by name/id) → prompt user
    let to = (
      bill.clientEmail
      || bill.data?.client?.email
      || bill.data?.client?.Email
      || bill.data?.client?.mail
      || ''
    ).trim();
    if (!to) {
      const cName = (bill.clientName || bill.data?.client?.name || '').trim().toLowerCase();
      const cId = bill.clientId || bill.data?.client?.id || bill.data?.clientId || '';
      const list = Array.isArray(clients) ? clients : [];
      const match = list.find(c =>
        (cId && (c.id === cId || String(c.id) === String(cId)))
        || (cName && String(c.name || '').trim().toLowerCase() === cName)
        || (cName && String(c.businessName || '').trim().toLowerCase() === cName)
      );
      if (match) {
        to = String(match.email || match.Email || match.mail || match.contactEmail || '').trim();
      }
    }
    if (!to || !to.includes('@')) {
      try {
        to = await promptForEmail(to || '');
      } catch { to = ''; }
      to = String(to || '').trim();
    }
    if (!to || !to.includes('@')) {
      toast('No client email — add email on Clients master, or enter it when prompted.', 'warning');
      return;
    }
    let companyName = bill.data?.profile?.businessName || '';
    try {
      if (!companyName) {
        const p = await getProfile();
        companyName = p?.businessName || p?.name || '';
      }
    } catch { /* */ }
    const clientName = bill.clientName || bill.data?.client?.name || 'Sir/Madam';
    const amount = formatCurrency(
      Math.max(0, (Number(bill.totalAmount) || 0) - (Number(bill.paidAmount) || 0)),
      bill.currency
    );
    const dueDate = bill.data?.details?.dueDate || bill.dueDate || '';
    const templates = await loadEmailTemplates();
    const vars = {
      clientName,
      invoiceNumber: bill.invoiceNumber || '',
      amount,
      dueDate,
      companyName: companyName || 'Company',
      woNumber: bill.workOrderNo || bill.data?.details?.workOrderNo || '',
      poNumber: '',
    };
    let fbBody = 'Dear ' + clientName + ',\n\n';
    try {
      fbBody += (buildShareMessage(bill) || '').replace(/\*/g, '');
    } catch (_) {
      fbBody += 'Please find invoice ' + (bill.invoiceNumber || '') + ' for ' + formatCurrency(bill.totalAmount, bill.currency) + '.';
    }
    fbBody += '\n\nRegards';
    const resolved = resolveEmailTemplate(templates, 'invoice', vars, {
      subject: `Invoice ${bill.invoiceNumber || ''} — ${formatCurrency(bill.totalAmount, bill.currency)}`,
      body: fbBody,
    });
    const subject = resolved.subject;
    const body = resolved.body;
    toast('Preparing invoice PDF…', 'info', 2000);
    let attachments = [];
    try {
      const pdf = await generateInvoicePdfBase64(bill);
      if (pdf?.base64) {
        attachments = [{ filename: pdf.filename, content: pdf.base64, contentType: 'application/pdf' }];
      }
    } catch (e) {
      console.warn('invoice PDF for email', e);
      toast('PDF build failed — sending text only', 'warning');
    }
    toast(attachments.length ? 'Sending email with PDF…' : 'Sending via SMTP…', 'info', 2000);
    const result = await sendMailSmart({
      to, subject, body, attachments, allowGmailFallback: true,
      useInvoiceTemplate: true, businessName: companyName,
    });
    if ((result.method === 'smtp' || result.via === 'smtp') && result.ok) {
      const n = Number(result.attached != null ? result.attached : attachments.length) || 0;
      if (n > 0) toast(`Email sent to ${to} with PDF attachment`, 'success');
      else if (attachments.length) toast(`Email sent to ${to}, but server reported 0 attachments — check server console [mail]`, 'warning', 9000);
      else toast(`Email sent via SMTP to ${to} (no PDF built)`, 'info');
      return;
    }
    const why = result.smtpError || result.error || 'SMTP not available';
    if (attachments.length && !result.ok) {
      toast(why + '. Configure SMTP in Settings → Mail to attach PDF. Gmail cannot auto-attach from the app.', 'warning', 9000);
      return;
    }
    if (result.popupBlocked) {
      toast(`${why}. Gmail popup blocked — allow pop-ups.`, 'warning', 8000);
    } else {
      toast(`${why}. Opened Gmail compose (text only — no auto PDF attach).`, 'info', 7000);
    }
  };

  const clearFilters = () => {
    setSearch(''); setTypeFilter('all'); setStatusFilter('all'); setFyFilter('all'); setDateFrom(''); setDateTo('');
  };

  // v1.10.4 — trivial boolean, still cheap but consistent with the rest.
  const hasFilters = useMemo(
    () => Boolean(search || typeFilter !== 'all' || statusFilter !== 'all' || fyFilter !== 'all' || dateFrom || dateTo),
    [search, typeFilter, statusFilter, fyFilter, dateFrom, dateTo]);

  const sendReminder = (bill) => {
    const clientPhone = bill.clientPhone || bill.data?.client?.phone || '';
    const clientName = bill.clientName || 'Sir/Madam';
    const dueDate = bill.data?.details?.dueDate ? new Date(bill.data.details.dueDate).toLocaleDateString('en-IN') : 'N/A';
    const businessName = profile?.businessName || 'Our Company';
    const outstanding = (bill.totalAmount || 0) - (bill.paidAmount || 0);
    // v1.10.23 — don't send a payment reminder for overpaid or already-paid
    // bills. The old message read "Hi X, kindly arrange the payment of -₹1"
    // which is obviously wrong.
    if (outstanding <= 0.005) {
      toast('This invoice has no outstanding balance — no reminder to send.', 'info');
      return;
    }
    const outstandingStr = formatCurrency(outstanding, bill.currency);
    const totalStr = formatCurrency(bill.totalAmount || 0, bill.currency);
    // v1.10.12 — Status-aware message. Prior code said "due on X" even
    // for partial invoices, which read oddly ("paid Rs. 5000 was due
    // on...") to clients. Now the wording matches the actual state.
    const isPartial = (bill.paidAmount || 0) > 0.01 && outstanding > 0.01;
    const isOverdueDate = bill.data?.details?.dueDate && new Date(bill.data.details.dueDate) < new Date();
    const msg = isPartial
      ? `Hi ${clientName}, this is a gentle reminder that a balance of ${outstandingStr} is pending on Invoice ${bill.invoiceNumber} (total ${totalStr}). Kindly clear the remaining amount at your earliest convenience. Thank you! - ${businessName}`
      : isOverdueDate
        ? `Hi ${clientName}, this is a gentle reminder that Invoice ${bill.invoiceNumber} for ${outstandingStr} was due on ${dueDate}. Kindly arrange the payment at your earliest convenience. Thank you! - ${businessName}`
        : `Hi ${clientName}, this is a gentle reminder about the pending payment of ${outstandingStr} on Invoice ${bill.invoiceNumber}. Kindly arrange the payment at your earliest convenience. Thank you! - ${businessName}`;
    openWhatsAppShare(clientPhone, msg);
  };

  const getClientPhone = (bill) => {
    if (bill.clientPhone) return bill.clientPhone;
    if (bill.data?.client?.phone) return bill.data.client.phone;
    const savedClient = clients.find(c => c.name === bill.clientName || (bill.clientName && c.name && c.name.toLowerCase() === String(bill.clientName).toLowerCase()));
    return savedClient?.phone || '';
  };
  const getClientEmail = (bill) => {
    let e = (bill.clientEmail || bill.data?.client?.email || bill.data?.client?.Email || '').trim();
    if (e) return e;
    const cName = (bill.clientName || bill.data?.client?.name || '').trim().toLowerCase();
    const match = (clients || []).find(c =>
      cName && String(c.name || '').trim().toLowerCase() === cName
    );
    return String(match?.email || match?.Email || match?.mail || '').trim();
  };

  // v1.10.4 — audit M14. Both were rebuilt every render even though
  // they only change when `bills` changes.
  const overdueBills = useMemo(() => bills.filter(b => b.status === 'overdue'), [bills]);
  const overdueByCurrency = useMemo(() => {
    const acc = {};
    for (const b of overdueBills) {
      const cur = b.currency || b.data?.invoiceOptions?.currency || 'INR';
      acc[cur] = (acc[cur] || 0) + (b.totalAmount || 0) - (b.paidAmount || 0);
    }
    return acc;
  }, [overdueBills]);
  const overdueStr = Object.entries(overdueByCurrency).map(([cur, amt]) => formatCurrency(amt, cur)).join(' + ');

  return (
        <div className={`dashboard-container${listMode ? " dashboard-list-mode" : " dashboard-home"}`}>
      {/* Home: sleek single-line brand bar with Search / Create / Status / Period / Theme */}
      {!listMode && (
        <div className="sd-dash-brand-bar dash-brand-bar" style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          marginBottom: 14, padding: '9px 14px', borderRadius: 14,
          background: 'var(--surface, #fff)', border: '1px solid var(--border, #e2e8f0)',
          position: 'relative', zIndex: 40, overflow: 'visible',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 1, minWidth: 0 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
              background: 'linear-gradient(135deg, #4F46E5, #2563EB)', color: '#fff', fontWeight: 800, fontSize: 12,
              boxShadow: '0 2px 8px rgba(37, 99, 235, 0.28)',
            }}>SD</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 220 }} title={(activeProfile && activeProfile.businessName) || 'SD Dynamics'}>
                {(activeProfile && activeProfile.businessName) || 'SD Dynamics'}
              </div>
              <div style={{ fontSize: 11, color: 'var(--text-muted, #64748b)', whiteSpace: 'nowrap' }}>Service ERP</div>
            </div>
          </div>
          <div className="sd-dash-brand-actions" style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'nowrap' }}>
            {typeof onOpenSearch === 'function' && (
              <button type="button" className="btn btn-secondary"
                style={{ fontSize: '0.76rem', padding: '5px 10px', borderRadius: 10, minWidth: 128, justifyContent: 'flex-start', color: 'var(--text-muted)' }}
                onClick={onOpenSearch} title="Search (Ctrl+K)">
                <Search size={13} style={{ marginRight: 5, flexShrink: 0 }} />
                <span>Search</span>
                <span style={{ marginLeft: 'auto', fontSize: 10, opacity: 0.7, paddingLeft: 6 }}>⌘K</span>
              </button>
            )}
            <TopCreateMenu onNewInvoice={onNew} />
            {typeof onOpenNotifs === 'function' && (
              <button type="button" className="icon-btn" title={notifCount > 0 ? `Notifications (${notifCount})` : 'Notifications'} onClick={onOpenNotifs} aria-label="Notifications"
                style={{ position: 'relative', width: 32, height: 32, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
                <Bell size={15} />
                {notifCount > 0 && (
                  <span style={{
                    position: 'absolute', top: -4, right: -4, minWidth: 16, height: 16, padding: '0 4px',
                    borderRadius: 9, background: 'var(--danger, #dc2626)', color: '#fff',
                    fontSize: '0.62rem', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    lineHeight: 1, boxShadow: '0 0 0 2px var(--surface, #fff)',
                  }}>{notifCount > 99 ? '99+' : notifCount}</span>
                )}
              </button>
            )}
            {typeof onToggleTheme === 'function' && (
              <button type="button" className="icon-btn" title={darkMode ? 'Light mode' : 'Dark mode'}
                onClick={onToggleTheme} aria-label="Toggle theme"
                style={{ width: 32, height: 32, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
                {darkMode ? <Sun size={15} /> : <Moon size={15} />}
              </button>
            )}
            {typeof onLogout === 'function' && (
              <button type="button" className="icon-btn" title="Lock / Logout"
                onClick={onLogout} aria-label="Logout"
                style={{ width: 32, height: 32, borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg-secondary)' }}>
                <LogOut size={15} />
              </button>
            )}
            <span style={{
              fontSize: 11, fontWeight: 700, padding: '4px 8px', borderRadius: 999, whiteSpace: 'nowrap',
              background: 'var(--primary-light)', color: 'var(--primary)', border: '1px solid var(--border)'
            }}>{(() => {
              const d = new Date();
              const y = d.getFullYear();
              const m = d.getMonth();
              const fyStart = m >= 3 ? y : y - 1;
              return 'FY ' + String(fyStart).slice(-2) + '-' + String(fyStart + 1).slice(-2);
            })()}</span>
            <BackupStatusPill
              compact
              onOpenBackup={() => {
                try { sessionStorage.setItem('sd_settings_tab', 'backup'); } catch (_) {}
                window.dispatchEvent(new CustomEvent('sd-navigate', { detail: 'settings' }));
              }}
            />
            <OnlineStatusDot status="online" />
            <div style={{ display: 'inline-flex', gap: 1, padding: 2, borderRadius: 999, background: 'var(--bg-secondary)', border: '1px solid var(--border)', flexShrink: 0 }} title="Dashboard chart period">
              {[['3M', '3M'], ['6M', '6M'], ['FY', 'FY'], ['12M', '12M']].map(([val, lbl]) => {
                const active = dashRange === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setDashRange(val);
                      setChartPrefs({ dateRange: val });
                      try { window.dispatchEvent(new CustomEvent('sd-chart-prefs-changed')); } catch (_) {}
                    }}
                    style={{
                      border: 'none', borderRadius: 999, cursor: 'pointer',
                      fontSize: 10.5, fontWeight: active ? 700 : 500, padding: '3px 7px',
                      background: active ? 'var(--primary)' : 'transparent',
                      color: active ? '#fff' : 'var(--text-muted)',
                    }}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
            <HelpButton title="Dashboard — how to use">
              <ul style={{ paddingLeft: '1.1rem', margin: 0 }}>
                <li><strong>KPI cards</strong> — tax invoices only (excl. quotation, proforma, DC; CN reduces).</li>
                <li><strong>Quick Actions / Activity</strong> — below charts.</li>
              </ul>
            </HelpButton>
          </div>
        </div>
      )}
      {listMode && (
      <PageHeader
        icon={"📄"}
        title={"Invoices"}
        subtitle={"Use type tabs below (counts shown). All / Tax Invoice / Quotation / Proforma / DC"}
      >
        <HelpButton title="Invoices — how to use">
          <ul style={{ paddingLeft: '1.1rem', margin: 0 }}>
            <li><strong>New Invoice</strong> — start a fresh tax invoice / proforma / credit note / bill of supply / delivery challan.</li>
            <li><strong>Filter row</strong> — search by client name, invoice #, or GSTIN; filter by type / status / financial year / date range.</li>
            <li><strong>Row actions</strong> — Edit opens the invoice; MessageCircle sends via WhatsApp; Mail opens your email client; Record Payment logs a receipt; Trash soft-deletes for 30 days.</li>
            <li><strong>WhatsApp share — mobile vs. desktop:</strong> on Android / iPhone the PDF attaches automatically via the OS share sheet (works with WhatsApp, Signal, Telegram, anywhere). On desktop, browsers block sending files to WhatsApp Web for security — we fall back to a text-only message with all invoice details. To send the PDF from desktop: click Download, then drag the file into WhatsApp Web.</li>
            <li><strong>Bulk actions</strong> — select rows to export as one PDF or delete in a batch.</li>
            <li><strong>Overdue banner</strong> — click it to jump to overdue invoices with one tap.</li>
            <li><strong>Low-stock alert</strong> — appears when any product is at or below your threshold (Settings → Stock alert).</li>
          </ul>
        </HelpButton>
        {listMode ? (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => {
              downloadSdExport('SD-Invoices-Export.csv', billsToSdCsv(bills));
            }}>SD Export CSV</button>
            <button className="btn btn-primary" onClick={onNew}><Plus size={18} /> New Invoice</button>
          </>
        ) : null}
      
      </PageHeader>
      )}

            {overdueBills.length > 0 && (() => {
        const goToOverdueInvoices = () => {
          if (listMode) {
            setStatusFilter('overdue');
            return;
          }
          try {
            sessionStorage.setItem('sd_invoice_list_filters', JSON.stringify({ typeFilter: 'tax-invoice', statusFilter: 'overdue' }));
            sessionStorage.setItem('gst_currentView', 'invoices');
            window.dispatchEvent(new CustomEvent('sd-navigate', { detail: 'invoices' }));
          } catch (_) { /* */ }
          setStatusFilter('overdue');
        };

        return (
          <div
            className="overdue-banner"
            onClick={goToOverdueInvoices}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goToOverdueInvoices(); } }}
            style={{
              background: 'var(--card, #ffffff)',
              border: '1px solid rgba(225, 29, 72, 0.25)',
              borderLeft: '4px solid #e11d48',
              borderRadius: 12,
              padding: '0.65rem 1rem',
              marginBottom: '1rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.85rem',
              boxShadow: '0 2px 8px rgba(225, 29, 72, 0.06)',
              transition: 'box-shadow 0.15s ease, transform 0.15s ease',
            }}
          >
            <div style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'rgba(225, 29, 72, 0.1)',
              color: '#e11d48',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <AlertTriangle size={17} />
            </div>

            <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(225, 29, 72, 0.1)',
                color: '#be123c',
              }}>
                Action Required
              </span>
              <span style={{ fontWeight: 700, color: 'var(--text, #0f172a)', fontSize: '0.86rem' }}>
                {overdueBills.length} Overdue Invoice{overdueBills.length > 1 ? 's' : ''}
              </span>
              <span style={{
                color: '#e11d48',
                fontWeight: 700,
                fontSize: '0.86rem',
                fontVariantNumeric: 'tabular-nums',
              }}>
                {overdueStr} outstanding
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  padding: '0.32rem 0.75rem',
                  whiteSpace: 'nowrap',
                  borderRadius: 8,
                  height: 30,
                  lineHeight: 1,
                }}
                onClick={(e) => { e.stopPropagation(); setShowRemindAll(true); }}
              >
                <Send size={12} /> Remind All
              </button>
              <span style={{
                fontSize: '0.78rem',
                color: '#e11d48',
                fontWeight: 700,
                padding: '0.32rem 0.65rem',
                borderRadius: 8,
                background: 'rgba(225, 29, 72, 0.08)',
                whiteSpace: 'nowrap',
              }}>
                View →
              </span>
            </div>
          </div>
        );
      })()}

      {/* Remind All Modal */}
      {showRemindAll && (
        <div className="modal-overlay" onClick={() => setShowRemindAll(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: '550px' }}>
            <h3 className="section-title">Send Payment Reminders</h3>
            <p className="text-muted" style={{ marginBottom: '1rem', fontSize: '0.85rem' }}>
              Click on a client below to send a WhatsApp payment reminder.
            </p>
            {overdueBills.length === 0 ? (
              <p className="text-muted">No overdue invoices.</p>
            ) : (
              <div style={{ maxHeight: '400px', overflow: 'auto' }}>
                {overdueBills.map(bill => {
                  const phone = getClientPhone(bill);
                  return (
                    <div key={bill.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 0', borderBottom: '1px solid var(--border)' }}>
                      <div>
                        <span className="font-medium">{bill.clientName}</span>
                        <span className="text-muted" style={{ marginLeft: 8, fontSize: '0.8rem' }}>{bill.invoiceNumber}</span>
                        {(() => {
                          // v1.10.23 — signed outstanding label. Show
                          // "Overpaid ₹1" in blue on the reminder card
                          // instead of "-₹1" in red for overpayments.
                          const outCur = bill.currency || bill.data?.invoiceOptions?.currency;
                          const out = bill.totalAmount - (bill.paidAmount || 0);
                          if (out < -0.005) {
                            return <span style={{ marginLeft: 8, fontWeight: 600, color: '#0369a1', fontSize: '0.85rem' }}>
                              Overpaid {formatCurrency(Math.abs(out), outCur)}
                            </span>;
                          }
                          return <span style={{ marginLeft: 8, fontWeight: 600, color: '#dc2626', fontSize: '0.85rem' }}>
                            {formatCurrency(Math.max(0, out), outCur)}
                          </span>;
                        })()}
                        {phone && <span className="text-muted" style={{ marginLeft: 8, fontSize: '0.75rem' }}>{phone}</span>}
                      </div>
                      <button className="btn btn-primary" style={{ fontSize: '0.75rem', padding: '0.3rem 0.75rem' }}
                        onClick={() => sendReminder({ ...bill, clientPhone: phone })}>
                        <MessageCircle size={13} /> Remind
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <div className="flex gap-2 justify-end mt-4">
              <button className="btn btn-secondary" onClick={() => setShowRemindAll(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
      {/* Home: AI Smart Insights strip + KPIs + trend/donut, then other charts */}
      {!listMode && (
        <>
        <SmartInsightsStrip bills={bills} purchases={purchasesList || []} />
        <DashboardHomeLayout
          bills={bills}
          purchases={purchasesList || []}
          stats={stats}
          onFilterInvoices={(f) => {
            try {
              sessionStorage.setItem('sd_invoice_list_filters', JSON.stringify(f || {}));
              sessionStorage.setItem('gst_currentView', 'invoices');
              window.dispatchEvent(new CustomEvent('sd-navigate', { detail: 'invoices' }));
            } catch (_) {}
            if (f?.typeFilter) setTypeFilter(f.typeFilter);
            if (f?.statusFilter) setStatusFilter(f.statusFilter);
          }}
        />
        </>
      )}

      {!listMode && (
        <div className="dashboard-charts-wrap">
        <DashboardCharts stats={{ ...stats, byMonthPurchases: secondaryKpis.byMonthPurchases }} hideAll />
        </div>
      )}

      {!listMode && (
        <DashboardHomeExtras onNew={onNew} secondaryKpis={secondaryKpis} />
      )}

      {/* Low Stock Alerts */}
      {lowStockProducts.length > 0 && (
        <div className="glass-panel" style={{ marginBottom: '1.25rem', padding: '1rem 1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
            <Package size={18} style={{ color: '#d97706' }} />
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#d97706' }}>
              Low Stock Alert ({lowStockProducts.length} item{lowStockProducts.length > 1 ? 's' : ''})
            </h3>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {/* v1.10.57 — reported (#44 item 3, @sangwanmail-eng): "Low stock
                notification message should clickable to open direct product
                tab". These were plain <div>s, so seeing the alert meant
                finding Products in the sidebar yourself. Now each chip is a
                real <button> that opens Products — matching the notification
                bell, which already navigated there. */}
            {lowStockProducts.map(p => (
              <button
                key={p.id}
                type="button"
                onClick={onOpenProducts}
                title={onOpenProducts ? `Open Products to restock ${p.name}` : undefined}
                style={{
                  padding: '0.4rem 0.75rem', borderRadius: 6, fontSize: '0.8rem',
                  background: (p.stock ?? 0) <= 0 ? '#fef2f2' : '#fffbeb',
                  border: `1px solid ${(p.stock ?? 0) <= 0 ? '#fecaca' : '#fde68a'}`,
                  color: (p.stock ?? 0) <= 0 ? '#dc2626' : '#d97706',
                  cursor: onOpenProducts ? 'pointer' : 'default',
                  font: 'inherit',
                  textAlign: 'left',
                }}>
                <strong>{p.name}</strong>
                {p.hsn ? <span className="text-muted" style={{ marginLeft: 4, fontSize: '0.72rem' }}>({p.hsn})</span> : null}
                <span style={{ marginLeft: 6, fontWeight: 700 }}>
                  {(p.stock ?? 0) <= 0 ? 'Out of Stock' : `Stock: ${p.stock}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      
      {!listMode && (
        <div className="glass-panel" style={{ marginBottom: "1.25rem", padding: "1rem 1.25rem" }}>
          <h3 style={{ margin: "0 0 0.75rem", fontSize: "0.95rem" }}>At-risk accounts (overdue)</h3>
          {overdueBills.slice(0, 8).map(b => (
            <div key={b.id} style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: 4 }}>
              <span><strong>{b.clientName}</strong> · {b.invoiceNumber}</span>
              <span style={{ color: "#dc2626" }}>{formatCurrency((b.totalAmount||0)-(b.paidAmount||0), b.currency)}</span>
            </div>
          ))}
          {overdueBills.length === 0 && <span style={{ color: "#94a3b8" }}>No overdue invoices</span>}
          <p style={{ marginTop: 12, fontSize: "0.8rem", color: "#64748b" }}>Open the <strong>Invoices</strong> tab for the full list.</p>
        </div>
      )}
{listMode && (
<div className="glass-panel invoice-list-panel" data-testid="invoice-list">
                <div className="filters-bar invoice-list-toolbar">
          <div className="search-box">
            <Search size={16} className="search-icon" />
            <input type="text" placeholder="Search client or invoice..." data-list-anchor="1" value={search}
              onChange={e => setSearch(e.target.value)} className="search-input" />
          </div>
          <select className="filter-select" value={fyFilter} onChange={e => setFyFilter(e.target.value)}>
            <option value="all">All Years</option>
            {fyOptions.map(fy => <option key={fy.value} value={fy.value}>{fy.label}</option>)}
          </select>
          
          <div className="type-quick-tabs filters-sticky invoice-type-tabs" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, width: '100%', marginBottom: 10 }}>
            {[
              { id: 'all', label: 'All' },
              { id: 'tax-invoice', label: 'Tax Invoice' },
              { id: 'proforma', label: 'Proforma' },
              { id: 'quotation', label: 'Quotation' },
              { id: 'credit-note', label: 'Credit Note' },
              { id: 'debit-note', label: 'Debit Note' },
              { id: 'delivery-challan', label: 'Delivery Challan' },
            ].map(t => {
              const n = typeCounts ? (typeCounts[t.id] || 0) : 0;
              const active = typeFilter === t.id;
              return (
                <button key={t.id} type="button"
                  onClick={() => { setTypeFilter(t.id); setSelectedIds(new Set()); }}
                  style={{
                    display: 'inline-flex', alignItems: 'center', gap: 8,
                    fontSize: '0.78rem', fontWeight: 600, padding: '6px 12px',
                    borderRadius: 10, cursor: 'pointer',
                    border: active ? '1px solid var(--primary)' : '1px solid var(--border)',
                    background: active ? 'var(--primary)' : 'var(--card)',
                    color: active ? '#fff' : 'var(--text)',
                    boxShadow: active ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                  }}>
                  <span>{t.label}</span>
                  <span style={{
                    minWidth: 22, height: 22, borderRadius: 999, padding: '0 6px',
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.72rem', fontWeight: 700,
                    background: active ? 'rgba(255,255,255,0.25)' : 'var(--bg-muted, #f1f5f9)',
                    color: active ? '#fff' : 'var(--text-muted)',
                  }}>{n}</span>
                </button>
              );
            })}
          </div>

          <select className="filter-select" value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setSelectedIds(new Set()); }}>
            <option value="all">All Types</option>
            <option value="receivable">Receivables (AR)</option>
            {Object.entries(INVOICE_TYPES).map(([key, val]) => <option key={key} value={key}>{val.label}</option>)}
          </select>
          <div style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }} role="group" aria-label="Status filter">
            {[
              { id: 'all', label: 'All', color: '#64748b' },
              { id: 'open', label: 'Open (due)', color: '#d97706' },
              { id: 'unpaid', label: 'Unpaid', color: '#f59e0b' },
              { id: 'partial', label: 'Partial', color: '#8b5cf6' },
              { id: 'paid', label: 'Paid', color: '#059669' },
              { id: 'overdue', label: 'Overdue', color: '#dc2626' },
              { id: 'cancelled', label: 'Cancelled', color: '#94a3b8' },
            ].map((c) => (
              <button
                key={c.id}
                type="button"
                className="btn btn-secondary"
                onClick={() => { setStatusFilter(c.id); setSelectedIds(new Set()); }}
                style={{
                  fontSize: '0.75rem', padding: '0.28rem 0.65rem', borderRadius: 999, height: 30,
                  borderColor: statusFilter === c.id ? c.color : undefined,
                  background: statusFilter === c.id ? (c.color + '22') : undefined,
                  color: statusFilter === c.id ? c.color : undefined,
                  fontWeight: statusFilter === c.id ? 700 : 500,
                }}
              >{c.label}</button>
            ))}
          </div>
          <input type="date" className="filter-date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} title="From" />
          <input type="date" className="filter-date" value={dateTo} onChange={e => setDateTo(e.target.value)} title="To" />
          {hasFilters && <button className="icon-btn icon-btn-red" onClick={clearFilters} title="Clear" aria-label="Clear filters"><X size={15} /></button>}
          <button type="button" className="btn btn-secondary" onClick={() => setShowColumnPicker(v => !v)}
            title="Choose which columns to show" aria-label="Column picker"
            style={{ marginLeft: 'auto', fontSize: '0.8rem', padding: '0.4rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem', whiteSpace: 'nowrap' }}>
            <FileText size={15} /> Columns
          </button>
        </div>

        {/* v1.9.4 — column picker popover */}
        {showColumnPicker && (
          <div style={{
            padding: '0.75rem 1rem', margin: '0.5rem 0',
            background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 8,
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Pick columns to show
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ fontSize: '0.7rem', padding: '2px 8px' }}
                onClick={() => setVisibleColumns({
                  date: true, invoice: true, type: true, client: true, amount: true,
                  status: true, actions: true, printed: false, currency: false, dueDate: true, daysOverdue: true, workOrder: true,
                })}
              >
                Reset defaults
              </button>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {[
                ['date', 'Date'], ['invoice', 'Invoice #'], ['type', 'Type'],
                ['client', 'Client'], ['amount', 'Amount'], ['currency', 'Currency'],
                ['status', 'Status'], ['dueDate', 'Due date'], ['daysOverdue', 'Days Overdue'], ['workOrder', 'Work Order'],
                ['printed', 'Print count'], ['actions', 'Actions'],
              ].map(([key, label]) => (
                <label key={key} style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!visibleColumns[key]}
                    onChange={e => setVisibleColumns(prev => ({ ...prev, [key]: e.target.checked }))}
                    style={{ width: 14, height: 14, accentColor: 'var(--primary)' }} />
                  {label}
                </label>
              ))}
            </div>
          </div>
        )}

        {/* v1.9.1 — Quick bulk-print filters. One-click "print everything
             matching X" without needing to manually tick rows. Useful for
             month-end filing, wholesale reminders, CA handoffs. */}
        <div style={{
          padding: '0.5rem 0.85rem', display: 'flex', gap: '0.5rem', flexWrap: 'wrap',
          alignItems: 'center', borderBottom: '1px solid var(--border)',
        }}>
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Quick print:
          </span>
          <button type="button" className="btn btn-secondary" disabled={bulkBusy}
            style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
            onClick={() => bulkPrintByFilter('all')}
            title="Combine all filtered invoices into one PDF">
            <Download size={12} /> All shown ({filtered.length})
          </button>
          <button type="button" className="btn btn-secondary" disabled={bulkBusy}
            style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
            onClick={() => bulkPrintByFilter('unpaid')}>
            <Clock size={12} /> Unpaid ({filtered.filter(b => isReceivableDueType(b.invoiceType || b.data?.invoiceType) && (b.status || 'unpaid') === 'unpaid').length})
          </button>
          <button type="button" className="btn btn-secondary" disabled={bulkBusy}
            style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
            onClick={() => bulkPrintByFilter('overdue')}>
            <AlertTriangle size={12} /> Overdue ({filtered.filter(b => isReceivableDueType(b.invoiceType || b.data?.invoiceType) && b.status === 'overdue').length})
          </button>
          <button type="button" className="btn btn-secondary" disabled={bulkBusy}
            style={{ fontSize: '0.72rem', padding: '0.25rem 0.6rem' }}
            onClick={() => bulkPrintByFilter('paid')}>
            <CheckCircle size={12} /> Paid ({filtered.filter(b => isReceivableDueType(b.invoiceType || b.data?.invoiceType) && b.status === 'paid').length})
          </button>
        </div>

        {/* Bulk-action toolbar — only renders when at least one row is ticked. */}
        {selectedIds.size > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap',
            padding: '0.6rem 0.85rem', marginBottom: '0.6rem',
            background: 'var(--info-bg)', border: '1px solid var(--info-border)',
            borderRadius: '8px', color: 'var(--info-text)',
          }}>
            <strong style={{ fontSize: '0.88rem' }}>{selectedIds.size} selected</strong>
            <button type="button" className="btn btn-secondary" disabled={bulkBusy} onClick={() => bulkMarkStatus('paid')}
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}><CheckCircle size={13} /> Mark paid</button>
            <button type="button" className="btn btn-secondary" disabled={bulkBusy} onClick={() => bulkMarkStatus('unpaid')}
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}><Clock size={13} /> Mark unpaid</button>
            <button type="button" className="btn btn-secondary" disabled={bulkBusy} onClick={() => bulkMarkStatus('overdue')}
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}><AlertTriangle size={13} /> Mark overdue</button>
            <button type="button" className="btn btn-secondary" disabled={bulkBusy} onClick={bulkExportJSON}
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}><FileText size={13} /> Export JSON</button>
            <button type="button" className="btn btn-secondary" disabled={bulkBusy} onClick={bulkExportPDF}
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }} title="Combine selected invoices into one multi-page PDF — CAs love this for filing archives"><Download size={13} /> Bulk PDF</button>
            {/* v1.10.7 — Cancel button for the in-flight bulk export. The
                 underlying abort flag was wired in v1.10.3; this is the
                 UI surface promised by that changelog. Setting the flag
                 stops the export loop after the current invoice, so
                 whatever's already assembled still gets saved. */}
            {bulkBusy && (
              <button type="button" className="btn btn-secondary"
                onClick={() => { window.__fgsbBulkAbort = true; }}
                style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', color: 'var(--warn-text)', borderColor: 'var(--warn-border)' }}
                title="Stop the bulk export after the current invoice — partial results still get saved."><X size={13} /> Cancel</button>
            )}
            <button type="button" className="btn btn-secondary" disabled={bulkBusy} onClick={bulkDelete}
              style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem', color: 'var(--danger)', borderColor: 'var(--danger)' }}>
              <Trash2 size={13} /> Delete
            </button>
            <button type="button" className="icon-btn" onClick={clearSelection} title="Clear selection" style={{ marginLeft: 'auto' }}>
              <X size={14} />
            </button>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="empty-state">
            <FileText size={48} />
            <p>{bills.length === 0 ? 'No invoices yet.' : 'No invoices match your filters.'}</p>
            {bills.length === 0 && <button className="btn btn-primary" onClick={onNew}><Plus size={18} /> Create Invoice</button>}
          </div>
        ) : (
          <div className="table-scroll">
            <div className="invoice-list-scroll" style={{ maxHeight: 'max(280px, calc(100vh - 340px))', overflow: 'auto', position: 'relative' }}>
            <table className="data-table invoice-dense-table invoice-list-table">
              <thead style={{ position: 'sticky', top: 0, zIndex: 5, background: 'var(--surface, #fff)', boxShadow: '0 1px 0 rgba(0,0,0,0.08)' }}>
                <tr>
                  <th style={{ width: '32px', padding: '0.5rem 0.25rem 0.5rem 0.75rem' }}>
                    <input type="checkbox"
                      checked={filtered.length > 0 && filtered.every(b => selectedIds.has(b.id))}
                      onChange={toggleSelectAllVisible}
                      title="Select all visible"
                      style={{ width: 15, height: 15, accentColor: 'var(--primary)', cursor: 'pointer' }} />
                  </th>
                  {visibleColumns.date && <th>Date</th>}
                  {visibleColumns.invoice && <th>Invoice No.</th>}
                  {visibleColumns.type && <th>Type</th>}
                  {visibleColumns.client && <th>Client</th>}
                  {visibleColumns.amount && <th>Amount</th>}
                  {visibleColumns.currency && <th>Currency</th>}
                  {visibleColumns.dueDate && <th>Due Date</th>}
                  {visibleColumns.daysOverdue && <th>Days Overdue</th>}
                  {visibleColumns.workOrder && <th>Work Order</th>}
                  {visibleColumns.printed && <th>Printed</th>}
                  <th>Paid</th>
                  {visibleColumns.status && <th>Status</th>}
                  {visibleColumns.actions && <th>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map(bill => {
                  const status = bill.status || 'unpaid';
                  const sc = STATUS_CONFIG[status] || STATUS_CONFIG.unpaid;
                  const parseYmd = (s) => {
                    if (!s) return null;
                    const m = String(s).slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})/);
                    if (!m) { const d = new Date(s); return Number.isNaN(d.getTime()) ? null : d; }
                    return new Date(+m[1], +m[2] - 1, +m[3]);
                  };
                  const isReceivable = isReceivableDueType(bill.invoiceType || bill.data?.invoiceType);
                  const dueRaw = isReceivable ? (bill.data?.details?.dueDate || bill.dueDate) : null;
                  const invRaw = bill.invoiceDate || bill.data?.details?.invoiceDate;
                  const dueD = parseYmd(dueRaw);
                  const invD = parseYmd(invRaw);
                  const todayD = new Date(); todayD.setHours(0,0,0,0);
                  // Only receivable invoices track days overdue / due remaining
                  let daysOverdue = null;
                  let rawDiff = null;
                  if (isReceivable && dueD && status !== 'paid' && status !== 'cancelled') {
                    const b0 = new Date(dueD); b0.setHours(0,0,0,0);
                    rawDiff = Math.floor((todayD - b0) / 86400000);
                    daysOverdue = Math.max(0, rawDiff);
                  }
                  const isOverdue = isReceivable && (
                    (daysOverdue != null && daysOverdue > 0 && dueD && status !== 'paid' && status !== 'cancelled')
                    || status === 'overdue'
                  );
                  const billCurrency = bill.currency || bill.data?.invoiceOptions?.currency || 'INR';
                  return (
                    <tr key={bill.id} className={isOverdue || status === 'overdue' ? 'row-overdue' : ''}
                      style={{
                        ...(selectedIds.has(bill.id) ? { background: 'var(--info-bg)' } : {}),
                        ...(String(status).toLowerCase() === 'cancelled' || String(status).toLowerCase() === 'canceled'
                          ? { opacity: 0.72, background: selectedIds.has(bill.id) ? 'var(--info-bg)' : 'rgba(100,116,139,0.06)' }
                          : {}),
                      }}>
                      <td style={{ padding: '0.5rem 0.25rem 0.5rem 0.75rem' }}>
                        <input type="checkbox" checked={selectedIds.has(bill.id)} onChange={() => toggleSelect(bill.id)}
                          style={{ width: 15, height: 15, accentColor: 'var(--primary)', cursor: 'pointer' }} />
                      </td>
                      {visibleColumns.date && <td className="text-muted">{new Date(bill.invoiceDate).toLocaleDateString('en-IN')}</td>}
                      {visibleColumns.invoice && <td>
                        <span className="invoice-badge">{bill.invoiceNumber}</span>
                        {(() => {
                          const t = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
                          const rev = bill.revisionCode || bill.data?.revisionCode
                            || (bill.revisionNumber != null ? `R${bill.revisionNumber}` : '');
                          if (!/quotation|estimate|proforma/.test(t) || !rev) return null;
                          const isRevised = rev !== 'R0';
                          return (
                            <span
                              title={`Revision ${rev}${bill.revisedAt ? ' — ' + new Date(bill.revisedAt).toLocaleString('en-IN') : ''}`}
                              style={{
                                marginLeft: 5, fontSize: 10, fontWeight: 700,
                                padding: '1px 6px', borderRadius: 999,
                                background: isRevised ? '#dbeafe' : '#f1f5f9',
                                color: isRevised ? '#1d4ed8' : '#64748b',
                                border: isRevised ? '1px solid #93c5fd' : '1px solid #e2e8f0',
                                verticalAlign: 'middle',
                              }}
                            >
                              {rev}
                            </span>
                          );
                        })()}
                        {(() => {
                          const fromDoc = bill.convertedFrom || bill.data?.details?.convertedFrom || '';
                          if (!fromDoc) return null;
                          return (
                            <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }} title={`Converted from ${fromDoc}`}>
                              From {fromDoc}
                            </div>
                          );
                        })()}
                      </td>}
                      {visibleColumns.type && <td><span className="type-badge">{(INVOICE_TYPES[bill.invoiceType || 'tax-invoice'])?.label}</span></td>}
                      {visibleColumns.client && <td className="font-medium td-client" title={bill.clientName}>
                        {bill.clientName}
                        {bill.data?.internalNote && (
                          <span title={bill.data.internalNote} style={{ marginLeft: 4, cursor: 'help', verticalAlign: 'middle' }}>
                            <StickyNote size={13} style={{ color: '#ca8a04' }} />
                          </span>
                        )}
                      </td>}
                      {visibleColumns.amount && <td className="font-bold">
                        {formatCurrency(bill.totalAmount, billCurrency)}
                        {billCurrency !== 'INR' && !visibleColumns.currency && <span className="currency-chip">{billCurrency}</span>}
                      </td>}
                      {visibleColumns.currency && <td className="text-muted">{billCurrency}</td>}
                      {visibleColumns.dueDate && <td className="text-muted">{isReceivable && bill.data?.details?.dueDate ? new Date(bill.data.details.dueDate).toLocaleDateString('en-IN') : <span className="cell-empty">—</span>}</td>}
                      {visibleColumns.daysOverdue && <td className="text-muted" style={{
                        color: daysOverdue > 0 ? '#dc2626' : (rawDiff != null && rawDiff < 0 ? '#2563eb' : undefined),
                        fontWeight: (daysOverdue > 0 || (rawDiff != null && rawDiff < 0)) ? 600 : undefined
                      }}>
                        {(() => {
                          if (status === 'paid' || status === 'cancelled') return <span className="cell-empty">—</span>;
                          if (daysOverdue != null && daysOverdue > 0) {
                            return <span title={`Payment overdue by ${daysOverdue} day${daysOverdue > 1 ? 's' : ''}`}>{daysOverdue}d overdue</span>;
                          }
                          if (dueD && rawDiff != null && rawDiff < 0) {
                            const daysRemaining = Math.abs(rawDiff);
                            return <span style={{ color: '#0284c7' }} title={`Payment due in ${daysRemaining} day${daysRemaining > 1 ? 's' : ''}`}>Due in {daysRemaining}d</span>;
                          }
                          if (daysOverdue === 0 && dueD) {
                            return <span style={{ color: '#d97706', fontWeight: 600 }} title="Payment due today">Due today</span>;
                          }
                          return '—';
                        })()}
                      </td>}
                      {visibleColumns.workOrder && <td className="text-muted">{(() => {
                        const id = bill.workOrderId || bill.data?.workOrderId || bill.data?.details?.workOrderId || '';
                        const no = bill.data?.details?.workOrderNo || bill.workOrderNo || '';
                        const label = no || workOrderMap[id] || (id && !String(id).startsWith('wo_') ? id : '') || workOrderMap[id];
                        return label || (id ? String(id) : <span className="cell-empty">—</span>);
                      })()}</td>}
                      {visibleColumns.printed && <td className="text-muted" style={{ textAlign: 'center' }}>{Number(bill.printedCount) || 0}×</td>}
                      <td className="text-muted">{(bill.paidAmount || 0) > 0 ? formatCurrency(bill.paidAmount, billCurrency) : <span className="cell-empty">—</span>}</td>
                      {visibleColumns.status && <td>
                        {(() => {
                          const st = String(status || '').toLowerCase();
                          // Standard ERP: Cancelled / Converted always show lifecycle status, never document type.
                          if (st === 'cancelled' || st === 'canceled') {
                            const cfg = STATUS_CONFIG.cancelled;
                            return (
                              <span className="type-badge" style={{ background: cfg.bg, color: cfg.color, fontWeight: 700 }}
                                title="Cancelled — retained for GST audit; not part of sales turnover">
                                Cancelled
                              </span>
                            );
                          }
                          if (st === 'converted') {
                            const cfg = STATUS_CONFIG.converted;
                            const targetNum = bill.convertedToInvoiceId || bill.data?.convertedToInvoiceId || '';
                            const targetBill = targetNum ? bills.find(b => b.id === targetNum || b.invoiceNumber === targetNum) : null;
                            return (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
                                <span className="type-badge" style={{ background: cfg.bg, color: cfg.color, fontWeight: 700 }}
                                  title={targetNum ? `Converted to ${targetNum}` : 'Converted to another document'}>
                                  Converted
                                </span>
                                {targetNum && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (targetBill && onEdit) onEdit(targetBill);
                                      else toast(`Converted to ${targetNum}`, 'info');
                                    }}
                                    style={{
                                      border: 'none', background: 'transparent', padding: 0, cursor: 'pointer',
                                      fontSize: 10.5, fontWeight: 700, color: '#0284c7', textDecoration: 'underline',
                                    }}
                                    title={`Open linked document ${targetNum}`}
                                  >
                                    → {targetBill?.invoiceNumber || targetNum}
                                  </button>
                                )}
                              </div>
                            );
                          }
                          if (canRecordPayment(bill)) {
                            return (
                              <>
                                <select className="status-select" value={isOverdue && status !== 'overdue' ? 'overdue' : status}
                                  style={{ background: sc.bg, color: sc.color, borderColor: sc.color + '44' }}
                                  onChange={e => changeStatus(bill, e.target.value)}>
                                  {Object.entries(STATUS_CONFIG).filter(([key]) => !['converted'].includes(key)).map(([key, val]) => (
                                    <option key={key} value={key}>{val.label}</option>
                                  ))}
                                </select>
                                {daysOverdue > 0 && <span style={{ fontSize: '0.7rem', color: '#dc2626', display: 'block', marginTop: 2 }}>{daysOverdue}d overdue</span>}
                              </>
                            );
                          }
                          // Quotation / DC / other: show lifecycle status if known, else type label
                          const cfg = STATUS_CONFIG[st];
                          if (cfg && !['unpaid', 'partial', 'paid', 'overdue'].includes(st)) {
                            return (
                              <span className="type-badge" style={{ background: cfg.bg, color: cfg.color }} title={cfg.label}>
                                {cfg.label}
                              </span>
                            );
                          }
                          return (
                            <span className="type-badge" style={{ background: sc.bg, color: sc.color }} title="Document type (not a payment status)">
                              {(INVOICE_TYPES[bill.invoiceType || 'tax-invoice']?.label) || bill.invoiceType || '—'}
                            </span>
                          );
                        })()}
                      </td>}
                      {visibleColumns.actions && <td>
                        
                        <div className="inv-action-strip" style={{ display: 'inline-flex', gap: 4, alignItems: 'center', marginRight: 6, flexWrap: 'wrap' }}>
                          <button type="button" className="icon-btn" title="Email" aria-label="Email"
                            onClick={(e) => { e.stopPropagation(); shareEmail(bill); }}
                            style={{ width: 30, height: 30, padding: 0 }}><Mail size={14} /></button>
                          <button type="button" className="icon-btn" title="WhatsApp" aria-label="WhatsApp"
                            onClick={(e) => { e.stopPropagation(); shareWhatsApp(bill); }}
                            style={{ width: 30, height: 30, padding: 0, color: '#047857' }}><MessageCircle size={14} /></button>
                          {canRecordPayment(bill) && (status === 'unpaid' || status === 'partial' || status === 'overdue') && (
                            <button type="button" className="icon-btn" title="Record payment" aria-label="Record payment"
                              onClick={(e) => { e.stopPropagation(); openPaymentModal(bill); }}
                              style={{ width: 30, height: 30, padding: 0, color: '#1d4ed8' }}><IndianRupee size={14} /></button>
                          )}
                        </div>
<ActionMenu items={[
                          { label: 'Edit', onClick: () => handleView(bill) },
                          { label: 'Download PDF', onClick: () => bulkExportPDF([bill]) },
                          { label: 'Revisions', onClick: () => openRevisions(bill) },
                          { label: 'Duplicate', onClick: () => onDuplicate?.(bill) },
                          (bill.invoiceType === 'proforma' || bill.invoiceType === 'quotation' || bill.invoiceType === 'delivery-challan'
                            || String(bill.invoiceType||'').includes('proforma') || String(bill.invoiceType||'').includes('quot')
                            || String(bill.invoiceType||'').includes('challan') || String(bill.invoiceType||'').includes('estimate'))
                            && (bill.status || '') !== 'cancelled'
                            && (bill.status || '') !== 'converted'
                            && !bill.convertedToInvoiceId
                            && !bill.data?.convertedLocked
                            ? { label: 'Convert to Tax Invoice', onClick: () => onConvert?.(bill, 'tax-invoice') } : null,
                          (bill.invoiceType === 'quotation' || String(bill.invoiceType||'').includes('quot') || String(bill.invoiceType||'').includes('estimate'))
                            && (bill.status || '') !== 'cancelled'
                            && (bill.status || '') !== 'converted'
                            && !bill.convertedToInvoiceId
                            && !bill.data?.convertedLocked
                            ? { label: 'Convert to Proforma', onClick: () => onConvert?.(bill, 'proforma') } : null,
                          (bill.invoiceType === 'quotation' || bill.invoiceType === 'proforma'
                            || String(bill.invoiceType||'').includes('quot') || String(bill.invoiceType||'').includes('proforma'))
                            && (bill.status || '') !== 'cancelled'
                            && (bill.status || '') !== 'converted'
                            && !bill.convertedToInvoiceId
                            && !bill.data?.convertedLocked
                            && (!(String(bill.invoiceType||'').includes('quot')) || String(bill.status||'').toLowerCase() === 'accepted')
                            ? { label: 'Convert to Delivery Challan', onClick: () => onConvert?.(bill, 'delivery-challan') } : null,
                          canRecordPayment(bill) ? { label: 'Record Payment', onClick: () => openPaymentModal(bill) } : null,
                          { label: 'WhatsApp', onClick: () => shareWhatsApp(bill) },
                          { label: 'Email', onClick: () => shareEmail(bill) },
                          (String(bill.invoiceType||'').includes('quot')) ? { label: 'Mark Draft', onClick: () => handleStatusChange(bill, 'draft') } : null,
                          (String(bill.invoiceType||'').includes('quot')) ? { label: 'Mark Sent', onClick: () => handleStatusChange(bill, 'sent') } : null,
                          (String(bill.invoiceType||'').includes('quot') || String(bill.invoiceType||'').includes('estimate'))
                            && !['accepted', 'cancelled', 'converted'].includes(String(bill.status || '').toLowerCase())
                            ? { label: 'Mark Accepted', onClick: () => handleStatusChange(bill, 'accepted') } : null,
                          isPaymentDocType(bill.invoiceType) && (status === 'overdue' || status === 'unpaid' || status === 'partial') && ((bill.totalAmount || 0) - (bill.paidAmount || 0) > 0.01)
                            ? { label: 'Send Reminder', onClick: () => sendReminder({ ...bill, clientPhone: getClientPhone(bill) }) } : null,
                          { label: 'Ariba SES follow-up', onClick: () => {
                            try {
                              // Always force from action menu (user intent) — do not require SES field on form
                              const r = createSesFollowUpFromBill(bill, { force: true, fromActionMenu: true });
                              try { window.dispatchEvent(new CustomEvent('sd-tasks-changed')); } catch (_) {}
                              if (r.skipped && r.reason === 'duplicate') {
                                toast('Open Ariba follow-up already exists for ' + (r.task?.invoiceNo || bill.invoiceNumber || 'invoice') + ' — open Tasks → Ariba SES', 'info');
                              } else if (r.skipped) {
                                toast('Could not create SES follow-up' + (r.reason ? ' (' + r.reason + ')' : ''), 'warning');
                              } else {
                                toast('Ariba SES reminder set for ' + (r.task?.invoiceNo || bill.invoiceNumber || 'invoice') + ' · due ' + (r.task?.due || 'in 3 days') + ' — open Tasks → Ariba SES', 'success');
                              }
                            } catch (e) { toast(e.message || 'Could not create task', 'error'); }
                          } },
                          { label: `Cancel ${docNoun(bill.invoiceType || bill.data?.invoiceType)}`, onClick: () => handleDelete(bill), danger: true },
                        ].filter(Boolean)} />
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        )}
      </div>
)}

      {/* Payment Modal */}
      
      {revisionModal && (
        <div className="modal-overlay" onClick={() => setRevisionModal(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 640 }}>
            <h3 className="section-title">Revisions — {revisionModal.invoiceNumber}</h3>
            {revisionLoading && <p className="text-muted">Loading…</p>}
            {revisionModal.error && <p style={{ color: '#dc2626' }}>{revisionModal.error}</p>}
            {!revisionLoading && !(revisionModal.rows || []).length && (
              <p className="text-muted">No revision snapshots yet. Save/edit this document once after revisions were enabled.</p>
            )}
            <ul style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: 360, overflow: 'auto' }}>
              {(revisionModal.rows || []).map((r, i) => (
                <li key={i} style={{
                  padding: '10px 12px', borderBottom: '1px solid var(--border)',
                  fontSize: 13,
                }}>
                  <strong>{r.action || 'SAVE'}</strong>
                  {(r.revisionCode || r.snapshot?.revisionCode) && (
                    <span style={{
                      marginLeft: 6, fontSize: 11, fontWeight: 700,
                      padding: '1px 7px', borderRadius: 999,
                      background: '#dbeafe', color: '#1d4ed8',
                    }}>
                      {r.revisionCode || r.snapshot?.revisionCode}
                    </span>
                  )}
                  <span style={{ color: 'var(--text-muted)', marginLeft: 8 }}>
                    {r.timestamp ? new Date(r.timestamp).toLocaleString('en-IN') : ''}
                  </span>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                    {(r.snapshot && (r.snapshot.status || r.snapshot.invoiceType)) || ''}
                    {r.snapshot?.totalAmount != null ? ` · ₹${Number(r.snapshot.totalAmount).toFixed(2)}` : ''}
                  </div>
                </li>
              ))}
            </ul>
            <div style={{ marginTop: 12, textAlign: 'right' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setRevisionModal(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

{paymentModal && (
        <div className="modal-overlay" onClick={() => setPaymentModal(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <h3 className="section-title">Record Payment</h3>
            <p className="text-muted" style={{ marginBottom: '1rem', fontSize: '0.85rem' }}>
              Invoice: <strong>{paymentModal.invoiceNumber}</strong> | Total: <strong>{formatCurrency(paymentModal.totalAmount, paymentModal.currency)}</strong>
              {(paymentModal.paidAmount || 0) > 0 && <> | Paid: <strong>{formatCurrency(paymentModal.paidAmount, paymentModal.currency)}</strong></>}
              {' '}| {(() => {
                // v1.10.23 — signed remaining so overpayments surface here too.
                const rem = paymentModal.totalAmount - (paymentModal.paidAmount || 0);
                if (rem < -0.005) {
                  return <>Overpaid: <strong style={{ color: '#0369a1' }}>{formatCurrency(Math.abs(rem), paymentModal.currency)}</strong></>;
                }
                return <>Balance: <strong style={{ color: rem > 0.005 ? '#dc2626' : '#059669' }}>{formatCurrency(Math.max(0, rem), paymentModal.currency)}</strong></>;
              })()}
            </p>
            {/* Inline TDS quick chips (194C / 194J) + live net cash split */}
            {(() => {
              const rem = Math.max(0, Math.round((resolveBillTotal(paymentModal) - resolveAlreadyPaid(paymentModal) - (Number(paymentModal.cnApplied) || 0)) * 100) / 100);
              const taxableBase = Number(paymentModal.data?.totals?.taxableAmount || paymentModal.taxableAmount || rem / 1.18) || 0;
              const setTdsPct = (pct) => {
                const t = pct > 0 ? Math.round(taxableBase * pct) / 100 : 0;
                const ch = Number(paymentInput.charges) || 0;
                const net = Math.max(0, Math.round((rem - t - ch) * 100) / 100);
                setPaymentInput(prev => ({
                  ...prev,
                  tds: t > 0 ? String(t) : '',
                  amount: String(net),
                }));
              };
              const cashVal = Number(paymentInput.amount) || 0;
              const tdsVal = Number(paymentInput.tds) || 0;
              const chgVal = Number(paymentInput.charges) || 0;
              const totalSettling = Math.round((cashVal + tdsVal + chgVal) * 100) / 100;
              return (
                <div style={{ marginBottom: '0.75rem', padding: '0.6rem 0.75rem', borderRadius: 10, background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>Quick TDS deduction (on taxable {formatCurrency(taxableBase, paymentModal.currency)})</span>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      {[[0, 'No TDS'], [1, '1% 194C'], [2, '2% 194C'], [10, '10% 194J']].map(([pct, lbl]) => (
                        <button key={lbl} type="button" className="btn btn-secondary btn-sm" style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: 999 }} onClick={() => setTdsPct(pct)}>
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    Bank: <strong>{formatCurrency(cashVal, paymentModal.currency)}</strong>
                    {tdsVal > 0 && <> + TDS Receivable: <strong style={{ color: '#0369a1' }}>{formatCurrency(tdsVal, paymentModal.currency)}</strong></>}
                    {chgVal > 0 && <> + Charges: <strong>{formatCurrency(chgVal, paymentModal.currency)}</strong></>}
                    {' '}= Settling <strong>{formatCurrency(totalSettling, paymentModal.currency)}</strong>
                    {totalSettling >= rem - 0.05 && rem > 0 && <span style={{ color: '#059669', fontWeight: 700 }}> · Marks Paid ✓</span>}
                  </div>
                </div>
              );
            })()}
            <div className="grid grid-cols-2 gap-4">
              <div className="form-group">
                <label className="form-label">Amount Received (to Bank)</label>
                <input type="number" className="form-input" value={paymentInput.amount}
                  onChange={e => setPaymentInput(prev => ({ ...prev, amount: e.target.value }))}
                  placeholder={String(Math.max(0, resolveBillTotal(paymentModal) - resolveAlreadyPaid(paymentModal)))} min="0" step="0.01" />
              </div>
              <div className="form-group">
                <label className="form-label">Payment Date</label>
                <input type="date" className="form-input" value={paymentInput.date}
                  onChange={e => setPaymentInput(prev => ({ ...prev, date: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">TDS Deducted (₹, optional)</label>
                <input type="number" className="form-input" value={paymentInput.tds || ''}
                  onChange={e => setPaymentInput(prev => ({ ...prev, tds: e.target.value }))}
                  placeholder="e.g. 2000 for 2% 194C" min="0" step="0.01" />
              </div>
              <div className="form-group">
                <label className="form-label">Bank Charges (₹, optional)</label>
                <input type="number" className="form-input" value={paymentInput.charges || ''}
                  onChange={e => setPaymentInput(prev => ({ ...prev, charges: e.target.value }))}
                  placeholder="0" min="0" step="0.01" />
              </div>
              <div className="form-group">
                <label className="form-label">Payment Mode</label>
                <select className="form-input" value={paymentInput.mode}
                  onChange={e => setPaymentInput(prev => ({ ...prev, mode: e.target.value }))}>
                  <option value="bank-transfer">Bank Transfer</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Note (optional)</label>
                <input type="text" className="form-input" value={paymentInput.note}
                  onChange={e => setPaymentInput(prev => ({ ...prev, note: e.target.value }))}
                  placeholder="Transaction ID, ref..." />
              </div>
            </div>
            {paymentModal.payments?.length > 0 && (
              <div style={{ marginTop: '1rem' }}>
                <label className="form-label">Payment History</label>
                <div className="payment-history">
                  {/* v1.10.9 — each row now has View Receipt / Edit Note /
                      Delete actions. Prior code showed values only with no
                      way to reprint or fix a typo. */}
                  {paymentModal.payments.map((p, i) => (
                    <div key={p.id || i} className="payment-row" style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ minWidth: 90 }}>{p.date ? new Date(p.date).toLocaleDateString('en-IN') : '—'}</span>
                      <span className="font-bold" style={{ minWidth: 100 }}>{formatCurrency(p.amount, paymentModal.currency)}</span>
                      <span className="text-muted" style={{ minWidth: 90 }}>{p.mode}</span>
                      {p.note && <span className="text-muted" style={{ flex: 1 }}>· {p.note}</span>}
                      <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.25rem' }}>
                        <button className="btn btn-secondary" style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                          onClick={() => openReceiptFor(paymentModal, p)}
                          title="View / Print receipt for this payment"><Receipt size={12} /> Receipt</button>
                        <button className="btn btn-secondary" style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem' }}
                          onClick={() => editPaymentAt(paymentModal, i)}
                          title="Edit amount / date / mode / note"><Edit3 size={12} /></button>
                        <button className="btn btn-secondary" style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem', color: 'var(--danger)', borderColor: 'var(--danger)' }}
                          onClick={() => deletePaymentAt(paymentModal, i)}
                          title="Delete this payment"><Trash2 size={12} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="flex gap-2 justify-end mt-4">
              <button className="btn btn-secondary" onClick={() => setPaymentModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={recordPayment}>Record Payment</button>
            </div>
          </div>
        </div>
      )}

      {/* v1.10.13 — Payment Edit modal. Lets the user fix a wrong amount
           without having to delete + re-record. Recomputes bill status
           on save; keeps the Receipts store in sync. */}
      {editPaymentModal && (
        <div className="modal-overlay" onClick={() => setEditPaymentModal(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 520 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 className="section-title" style={{ margin: 0 }}>Edit Payment</h3>
              <button className="icon-btn" onClick={() => setEditPaymentModal(null)} title="Close"><X size={18} /></button>
            </div>
            <p className="text-muted" style={{ fontSize: '0.82rem', marginBottom: '0.75rem' }}>
              Invoice: <strong>{editPaymentModal.bill.invoiceNumber}</strong>
              {' '}| Total: <strong>{formatCurrency(editPaymentModal.bill.totalAmount, editPaymentModal.bill.currency)}</strong>
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="form-group">
                <label className="form-label">Amount</label>
                <input type="number" className="form-input" value={editPaymentModal.form.amount}
                  onChange={e => setEditPaymentModal(prev => ({ ...prev, form: { ...prev.form, amount: e.target.value } }))}
                  min="0" step="0.01" />
              </div>
              <div className="form-group">
                <label className="form-label">Date</label>
                <input type="date" className="form-input" value={editPaymentModal.form.date}
                  onChange={e => setEditPaymentModal(prev => ({ ...prev, form: { ...prev.form, date: e.target.value } }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Mode</label>
                <select className="form-input" value={editPaymentModal.form.mode}
                  onChange={e => setEditPaymentModal(prev => ({ ...prev, form: { ...prev.form, mode: e.target.value } }))}>
                  <option value="bank-transfer">Bank Transfer</option>
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="cheque">Cheque</option>
                  <option value="card">Card</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Note / reference</label>
                <input type="text" className="form-input" value={editPaymentModal.form.note}
                  onChange={e => setEditPaymentModal(prev => ({ ...prev, form: { ...prev.form, note: e.target.value } }))}
                  placeholder="Transaction ID, ref..." />
              </div>
            </div>
            <div className="flex gap-2 justify-end mt-4">
              <button className="btn btn-secondary" onClick={() => setEditPaymentModal(null)}>Cancel</button>
              <button className="btn btn-primary" onClick={saveEditedPayment}>Save changes</button>
            </div>
          </div>
        </div>
      )}

      {/* v1.10.9 — Payment Receipt modal. */}
      {receiptTarget && (
        <ReceiptModal target={receiptTarget} onClose={() => setReceiptTarget(null)} />
      )}
    </div>
  );
}
