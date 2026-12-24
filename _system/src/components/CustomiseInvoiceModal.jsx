// Upstream-inspired 5-tab "Customise Invoice" modal with live side-by-side InvoicePreview.
import React, { useState } from 'react';
import { X, SlidersHorizontal } from 'lucide-react';
import InvoicePreview from './InvoicePreview';

class PreviewErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, msg: '' };
  }
  static getDerivedStateFromError(err) {
    return { hasError: true, msg: err?.message || 'Preview error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 24, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
          Live preview unavailable ({this.state.msg}). Your changes still apply to the invoice &amp; PDF.
        </div>
      );
    }
    return this.props.children;
  }
}

const TABS = [
  { id: 'look', label: 'Look & paper' },
  { id: 'client', label: 'Client' },
  { id: 'items', label: 'Items & totals' },
  { id: 'details', label: 'Details & tax' },
  { id: 'terms', label: 'Terms & footer' },
];

const TOGGLES = {
  look: [
    ['showLogo', 'Show company logo'],
    ['showBusinessName', 'Show business name'],
    ['showBusinessAddress', 'Show business address'],
    ['showBusinessPhone', 'Show phone number'],
    ['showBusinessEmail', 'Show email address'],
    ['showState', 'Show state name'],
    ['showGSTIN', 'Show seller GSTIN'],
  ],
  client: [
    ['showClientAddress', 'Show client address'],
    ['showClientPhone', 'Show client phone'],
    ['showClientEmail', 'Show client email'],
    ['showPlaceOfSupply', 'Show Place of Supply'],
  ],
  items: [
    ['showHSN', 'Show HSN / SAC column'],
    ['showItemQty', 'Show Quantity column'],
    ['showItemUnit', 'Show Unit column'],
    ['showRateColumn', 'Show Rate column'],
    ['showSubtotal', 'Show Subtotal row'],
    ['showRoundOff', 'Show Round Off line (after GST)'],
    ['showAmountWords', 'Show Amount in Words'],
    ['hideHsnSummary', 'Hide HSN summary table'],
  ],
  details: [
    ['showInvoiceNumber', 'Show Invoice Number'],
    ['showInvoiceDate', 'Show Invoice Date'],
    ['showDueDate', 'Show Due Date'],
    ['showGST', 'Charge / display GST'],
    ['reverseCharge', 'Reverse Charge (RCM)'],
    ['showCess', 'Show GST Cess row'],
  ],
  terms: [
    ['showBankDetails', 'Show Bank Details'],
    ['showUPI', 'Show UPI QR code'],
    ['showSignature', 'Show Signature image'],
    ['showSignatoryText', 'Show Authorised Signatory text'],
    ['showTerms', 'Show Terms & Conditions'],
    ['showNotes', 'Show Notes'],
  ],
};

export default function CustomiseInvoiceModal({
  open,
  onClose,
  invoiceOptions = {},
  setInvoiceOptions,
  showGST,
  setShowGST,
  taxInclusive,
  setTaxInclusive,
  previewProps,
}) {
  const [tab, setTab] = useState('items');
  if (!open) return null;

  const isChecked = (key) => {
    if (key === 'showGST') return invoiceOptions.showGST !== undefined ? !!invoiceOptions.showGST : !!showGST;
    if (['showRoundOff', 'showCess', 'reverseCharge', 'hideHsnSummary'].includes(key)) return !!invoiceOptions[key];
    return invoiceOptions[key] !== false;
  };

  const toggle = (key, checked) => {
    if (key === 'showGST' && typeof setShowGST === 'function') {
      setShowGST(checked);
      return;
    }
    setInvoiceOptions((prev) => ({ ...prev, [key]: checked }));
  };

  return (
    <div className="modal-overlay mac-modal-overlay" role="dialog" aria-modal="true" style={{ zIndex: 10040 }} onClick={onClose}>
      <div
        className="modal-content mac-sheet-card"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(1080px, 95vw)', maxWidth: 1080, maxHeight: '88vh', display: 'flex', flexDirection: 'column', padding: '16px 20px' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SlidersHorizontal size={18} style={{ color: 'var(--primary, #2563eb)' }} />
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Customise invoice</h3>
          </div>
          <button type="button" className="mac-toast-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        {/* 5 Tabs */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          {TABS.map((t) => (
            <button key={t.id} type="button" className={`btn btn-sm ${tab === t.id ? 'btn-primary' : 'btn-secondary'}`} style={{ borderRadius: 999 }} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        {/* Split Controls + Live Preview */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(270px, 1fr) minmax(360px, 1.35fr)', gap: 16, flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <div style={{ overflowY: 'auto', paddingRight: 6 }}>
            {tab === 'items' && typeof setTaxInclusive === 'function' && (
              <div style={{ padding: 10, borderRadius: 10, background: 'var(--bg-secondary)', marginBottom: 12, border: '1px solid var(--border)' }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Prices</div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} style={{ accentColor: 'var(--primary)' }} />
                  Prices include tax (MRP / Tax-Inclusive)
                </label>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(TOGGLES[tab] || []).map(([key, label]) => (
                <label key={key} style={{ display: 'flex', alignItems: 'center', gap: 9, fontSize: 13, cursor: 'pointer', padding: '7px 10px', borderRadius: 9, border: '1px solid var(--border)', background: 'var(--card, #fff)' }}>
                  <input type="checkbox" checked={isChecked(key)} onChange={(e) => toggle(key, e.target.checked)} style={{ accentColor: 'var(--primary)', width: 15, height: 15 }} />
                  <span>{label}</span>
                </label>
              ))}
              {tab === 'terms' && previewProps?.profile && (() => {
                const pr = previewProps.profile || {};
                const accts = Array.isArray(pr.paymentAccounts) ? pr.paymentAccounts : [];
                const hasBank = !!(pr.bankName || accts.some(a => a?.bankName || a?.accountNumber));
                const hasUpi = !!(pr.upiId || accts.some(a => a?.upiId));
                const isNonPay = /challan|delivery|quotation|estimate|credit/i.test(String(previewProps.invoiceType || ''));
                if (isNonPay && (isChecked('showUPI') || isChecked('showBankDetails'))) {
                  return <div style={{ fontSize: 11.5, padding: '7px 10px', borderRadius: 8, background: 'rgba(245,158,11,0.12)', color: '#b45309', border: '1px solid rgba(245,158,11,0.3)' }}>Quotations, Estimates, Delivery Challans &amp; Credit Notes hide Bank/UPI QR automatically per GST practice.</div>;
                }
                if ((isChecked('showBankDetails') && !hasBank) || (isChecked('showUPI') && !hasUpi)) {
                  return <div style={{ fontSize: 11.5, padding: '7px 10px', borderRadius: 8, background: 'rgba(245,158,11,0.12)', color: '#b45309', border: '1px solid rgba(245,158,11,0.3)' }}>No {!hasBank ? 'Bank Details' : ''}{!hasBank && !hasUpi ? ' or ' : ''}{!hasUpi ? 'UPI ID' : ''} found on this invoice&apos;s saved profile. Update Settings → Company Profile or re-select the account to display it.</div>;
                }
                return null;
              })()}
            </div>
          </div>

          <div style={{ overflow: 'auto', border: '1px solid var(--border)', borderRadius: 12, background: '#f8fafc', padding: 10 }}>
            {previewProps ? (
              <PreviewErrorBoundary>
                <div style={{ transform: 'scale(0.68)', transformOrigin: 'top left', width: '147%' }}>
                  <InvoicePreview
                    {...previewProps}
                    options={previewProps.options || invoiceOptions}
                    previewOnly
                  />
                </div>
              </PreviewErrorBoundary>
            ) : (
              <div style={{ color: '#64748b', fontSize: 13, textAlign: 'center', padding: 32 }}>Live preview ready</div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Changes apply immediately to this invoice preview &amp; PDF.</span>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose} style={{ minWidth: 96, borderRadius: 10 }}>Done</button>
        </div>
      </div>
    </div>
  );
}
