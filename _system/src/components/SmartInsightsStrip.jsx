// Local AI-driven Business Insights Strip (100% offline, zero external API calls).
// Surfaces actionable CA / Indian ERP alerts directly from active-company data.
import { useMemo, useState } from 'react';
import { Sparkles, AlertCircle, Clock, FileWarning, Landmark, X } from 'lucide-react';
import { formatCurrency } from '../utils';
import { isReceivableDocument } from '../utils/revenueFilter';

const nav = (view) => {
  try {
    window.dispatchEvent(new CustomEvent('sd-navigate', { detail: view }));
  } catch { /* ignore */ }
};

export default function SmartInsightsStrip({ bills = [], purchases = [] }) {
  const [hidden, setHidden] = useState(false);

  const insights = useMemo(() => {
    const out = [];
    const todayIso = new Date().toISOString().slice(0, 10);
    const day = new Date().getDate();

    const receivables = (bills || []).filter(isReceivableDocument);
    let overdueCount = 0;
    let overdueAmt = 0;
    let gstHoldCount = 0;
    let gstHoldAmt = 0;

    receivables.forEach((b) => {
      const total = Number(b.totalAmount) || 0;
      const paid = Number(b.paidAmount) || 0;
      const due = total - paid;
      if (due <= 0.5) return;
      const dueDate = String(b.dueDate || b.data?.details?.dueDate || b.invoiceDate || '').slice(0, 10);
      if (dueDate && dueDate < todayIso) {
        overdueCount++;
        overdueAmt += due;
      }
      const tax = Number(b.taxAmount ?? b.data?.totals?.totalTax ?? 0) || 0;
      if (paid > 0.5 && tax > 0.5 && Math.abs(due - tax) <= Math.max(10, tax * 0.05)) {
        gstHoldCount++;
        gstHoldAmt += due;
      }
    });

    if (overdueCount > 0) {
      out.push({
        id: 'overdue',
        Icon: Clock,
        color: '#dc2626',
        text: `${overdueCount} overdue (${formatCurrency(overdueAmt)})`,
        action: () => nav('payment-reminders'),
      });
    }

    if (gstHoldCount > 0) {
      out.push({
        id: 'gsthold',
        Icon: AlertCircle,
        color: '#d97706',
        text: `${gstHoldCount} likely GST holdback${gstHoldCount === 1 ? '' : 's'} (${formatCurrency(gstHoldAmt)})`,
        action: () => nav('reports'),
      });
    }

    const draftPurchases = (purchases || []).filter(
      (p) => String(p.status || '').toLowerCase() === 'draft' || p.source === 'gstr2a-ims-import'
    ).length;
    if (draftPurchases > 0) {
      out.push({
        id: 'ims-drafts',
        Icon: FileWarning,
        color: '#7c3aed',
        text: `${draftPurchases} draft purchase bill${draftPurchases === 1 ? '' : 's'} to verify`,
        action: () => nav('purchases'),
      });
    }

    if (day <= 11) {
      out.push({
        id: 'gstr1',
        Icon: Landmark,
        color: '#2563eb',
        text: 'GSTR-1 due on 11th',
        action: () => nav('filing'),
      });
    } else if (day <= 20) {
      out.push({
        id: 'gstr3b',
        Icon: Landmark,
        color: '#2563eb',
        text: 'GSTR-3B due on 20th',
        action: () => nav('filing'),
      });
    }

    return out;
  }, [bills, purchases]);

  if (hidden || !insights.length) return null;

  return (
    <div className="mac-ai-strip" role="region" aria-label="Smart Business Insights">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: '#4f46e5', marginRight: 2 }}>
        <Sparkles size={14} /> Smart Insights
      </span>
      {insights.map(({ id, Icon, color, text, action }) => (
        <button key={id} type="button" className="mac-ai-pill" onClick={action}>
          <Icon size={13} style={{ color }} />
          <span>{text}</span>
        </button>
      ))}
      <span style={{ marginLeft: 'auto', fontSize: 11, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <span className="hide-mobile">Alt+I Invoice · Alt+V Payment · Alt+B Bank · Alt+G GST</span>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label="Hide Smart Insights"
          style={{ border: 'none', background: 'transparent', color: '#64748b', cursor: 'pointer', padding: 2, display: 'inline-flex' }}
        >
          <X size={13} />
        </button>
      </span>
    </div>
  );
}
