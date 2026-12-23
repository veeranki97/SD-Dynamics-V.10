// Zoho / ERPNext-style horizontal document lifecycle ribbon with 1-click convert actions.
import { Check, ArrowRight, FileCheck2 } from 'lucide-react';

const STEPS = [
  { id: 'quotation', label: 'Quotation' },
  { id: 'proforma', label: 'Proforma' },
  { id: 'tax-invoice', label: 'Tax Invoice' },
  { id: 'paid', label: 'Paid' },
];

export default function DocumentFlowRibbon({
  invoiceType = 'tax-invoice',
  status = '',
  editingBill = null,
  onConvert = null,
}) {
  const t = String(invoiceType || 'tax-invoice').toLowerCase();
  const st = String(status || editingBill?.status || '').toLowerCase();

  // Hide on Delivery Challans / Credit Notes (show subtle badge instead)
  if (/challan|delivery|credit|debit/i.test(t)) {
    return (
      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px', borderRadius: 999, background: 'var(--bg-secondary)', border: '1px solid var(--border)', fontSize: 12, fontWeight: 600, marginBottom: 10 }}>
        <FileCheck2 size={13} style={{ color: 'var(--primary)' }} />
        <span>{/credit/i.test(t) ? 'Credit Note' : /debit/i.test(t) ? 'Debit Note' : 'Delivery Challan'}</span>
        {st && <span style={{ color: 'var(--text-muted)', textTransform: 'capitalize' }}>· {st}</span>}
      </div>
    );
  }

  let activeIdx = 2; // tax-invoice default
  if (/quotation|estimate/i.test(t)) activeIdx = 0;
  else if (/proforma/i.test(t)) activeIdx = 1;
  else if (st === 'paid') activeIdx = 3;

  const canConvertToProforma = !!editingBill && activeIdx === 0 && st !== 'cancelled' && st !== 'converted';
  const canConvertToTax = !!editingBill && (activeIdx === 0 || activeIdx === 1) && st !== 'cancelled' && st !== 'converted';

  return (
    <div
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap',
        padding: '8px 12px', marginBottom: 12, borderRadius: 12,
        background: 'var(--bg-secondary, rgba(248,250,252,0.85))',
        border: '1px solid var(--border, #e2e8f0)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {STEPS.map((s, idx) => {
          const done = idx < activeIdx || (activeIdx === 3 && idx === 3);
          const cur = idx === activeIdx && activeIdx < 3;
          return (
            <div key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                  padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: cur || done ? 700 : 500,
                  background: done ? 'rgba(16, 185, 129, 0.14)' : (cur ? 'color-mix(in srgb, var(--primary, #2563eb) 14%, transparent)' : 'transparent'),
                  color: done ? '#059669' : (cur ? 'var(--primary, #2563eb)' : 'var(--text-muted, #64748b)'),
                  border: cur ? '1px solid var(--primary, #2563eb)' : '1px solid transparent',
                }}
              >
                {done ? <Check size={12} /> : <span style={{ width: 6, height: 6, borderRadius: '50%', background: cur ? 'var(--primary, #2563eb)' : 'currentColor', opacity: cur ? 1 : 0.4 }} />}
                {s.label}
              </span>
              {idx < STEPS.length - 1 && <ArrowRight size={12} style={{ color: 'var(--text-muted, #94a3b8)', opacity: 0.6 }} />}
            </div>
          );
        })}
        {st === 'cancelled' && (
          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(220,38,38,0.12)', color: '#dc2626' }}>
            Cancelled
          </span>
        )}
        {st === 'converted' && (
          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700, background: 'rgba(14,165,233,0.12)', color: '#0284c7' }}>
            Converted
          </span>
        )}
      </div>

      {typeof onConvert === 'function' && (canConvertToProforma || canConvertToTax) && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {canConvertToProforma && (
            <button type="button" className="btn btn-secondary btn-sm" style={{ fontSize: 11.5, padding: '3px 10px', borderRadius: 999 }} onClick={() => onConvert('proforma')}>
              → Proforma
            </button>
          )}
          {canConvertToTax && (
            <button type="button" className="btn btn-primary btn-sm" style={{ fontSize: 11.5, padding: '3px 10px', borderRadius: 999 }} onClick={() => onConvert('tax-invoice')}>
              → Tax Invoice
            </button>
          )}
        </div>
      )}
    </div>
  );
}
