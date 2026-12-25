// Unified 5-tab "Customise Invoice" modal with live side-by-side InvoicePreview.
// Combines ALL options previously split between the top-bar modal and the inline editor panel.
import React, { useState, useRef, useEffect } from 'react';
import {
  X, SlidersHorizontal, Palette, Users, ListOrdered, FileCheck2, Stamp,
  RotateCcw, EyeOff, CreditCard, Repeat, Percent, Ruler, Globe,
} from 'lucide-react';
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
  { id: 'look', label: 'Look & paper', Icon: Palette },
  { id: 'client', label: 'Client', Icon: Users },
  { id: 'items', label: 'Items & totals', Icon: ListOrdered },
  { id: 'details', label: 'Details & tax', Icon: FileCheck2 },
  { id: 'terms', label: 'Terms & footer', Icon: Stamp },
];

const TOGGLES = {
  look: [
    ['showLogo', 'Show company logo'],
    ['showBusinessName', 'Show business name'],
    ['showBusinessAddress', 'Show business address'],
    ['showBusinessPhone', 'Show phone number'],
    ['showBusinessEmail', 'Show email address'],
    ['showState', 'Show state name'],
    ['showGSTIN', 'Show tax ID (GSTIN / VAT)'],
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
    ['showItemUnit', 'Show Unit suffix (next to Qty)'],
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
    ['reverseCharge', 'Reverse Charge (RCM — Section 9(3)/9(4))'],
    ['showCess', 'Show GST Cess % column'],
  ],
  terms: [
    ['showBankDetails', 'Show Bank Details'],
    ['showAccountLabel', 'Show "Pay via: <account>" label'],
    ['showUPI', 'Show UPI QR code (India)'],
    ['showSignature', 'Show Signature image'],
    ['showSignatoryText', 'Show Authorised Signatory text'],
    ['showTerms', 'Show Terms & Conditions'],
    ['showNotes', 'Show Notes / Remarks'],
  ],
};

const HIDE_ALL_KEYS = [
  'showLogo', 'showBusinessName', 'showBusinessAddress', 'showBusinessPhone',
  'showBusinessEmail', 'showState', 'showGSTIN', 'showClientAddress',
  'showClientPhone', 'showClientEmail', 'showPlaceOfSupply', 'showInvoiceNumber',
  'showInvoiceDate', 'showDueDate', 'showHSN', 'showItemQty', 'showItemUnit',
  'showRateColumn', 'showGST', 'showSubtotal', 'showAmountWords', 'showRoundOff',
  'showBankDetails', 'showAccountLabel', 'showUPI', 'showSignature',
  'showSignatoryText', 'showTerms', 'showNotes',
];

const OFF_BY_DEFAULT = new Set([
  'showRoundOff', 'showAccountLabel', 'showCess', 'reverseCharge', 'hideHsnSummary',
]);

const sectionBoxStyle = {
  padding: 11,
  borderRadius: 11,
  background: 'var(--bg-secondary)',
  border: '1px solid var(--border)',
  marginBottom: 12,
};

const sectionHeadStyle = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontSize: 11.5,
  fontWeight: 700,
  color: 'var(--text-muted)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  marginBottom: 8,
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
  // Unified props migrated from the old inline editor panel
  profile,
  details,
  typeConfig,
  defaultOptions,
  accentPresets = [],
  pdfStyles = [],
  tcsSections = [],
  tdsSections = [],
  paperSizes = {},
  getPaperSize,
  getActiveAccounts,
  getAccountById,
  countries = [],
}) {
  const [tab, setTab] = useState('look');
  const previewPaneRef = useRef(null);

  // Smoothly scroll live preview to the relevant invoice section when switching tabs
  useEffect(() => {
    if (!open || !previewPaneRef.current) return;
    const el = previewPaneRef.current;
    const ratioMap = { look: 0, details: 0.08, client: 0.22, items: 0.42, terms: 1 };
    const ratio = ratioMap[tab] ?? 0;
    const targetTop = Math.max(0, Math.round((el.scrollHeight - el.clientHeight) * ratio));
    try { el.scrollTo({ top: targetTop, behavior: 'smooth' }); } catch { el.scrollTop = targetTop; }
  }, [tab, open]);

  if (!open) return null;

  const isChecked = (key) => {
    if (key === 'showGST') return invoiceOptions.showGST !== undefined ? !!invoiceOptions.showGST : !!showGST;
    if (OFF_BY_DEFAULT.has(key)) return !!invoiceOptions[key];
    return invoiceOptions[key] !== false;
  };

  const toggle = (key, checked) => {
    if (key === 'showGST') {
      if (typeof setShowGST === 'function') setShowGST(checked);
      setInvoiceOptions((prev) => ({ ...prev, showGST: checked }));
      return;
    }
    setInvoiceOptions((prev) => ({ ...prev, [key]: checked }));
  };

  const paperInfo = typeof getPaperSize === 'function'
    ? getPaperSize(invoiceOptions.paperSize, invoiceOptions)
    : { kind: 'sheet', hint: '' };

  const activeAccounts = typeof getActiveAccounts === 'function' && profile
    ? getActiveAccounts(profile)
    : [];

  const resolvedAccount = typeof getAccountById === 'function' && profile
    ? getAccountById(profile, invoiceOptions.selectedAccountId)
    : null;

  const isIndia = (profile?.country || 'India') === 'India';

  const handleHideAll = () => {
    setInvoiceOptions((prev) => {
      const out = { ...prev };
      HIDE_ALL_KEYS.forEach((k) => { out[k] = false; });
      return out;
    });
    if (typeof setShowGST === 'function') setShowGST(false);
  };

  const handleReset = () => {
    if (!defaultOptions) return;
    setInvoiceOptions((prev) => ({
      ...defaultOptions,
      paymentAccountSnapshot: prev.paymentAccountSnapshot,
      selectedAccountId: prev.selectedAccountId,
    }));
    if (typeof setShowGST === 'function') setShowGST(defaultOptions.showGST !== false);
  };

  const renderToggleList = (group) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
      {(TOGGLES[group] || []).map(([key, label]) => (
        <label
          key={key}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            fontSize: 13,
            cursor: 'pointer',
            padding: '7px 10px',
            borderRadius: 9,
            border: '1px solid var(--border)',
            background: 'var(--card, #fff)',
          }}
        >
          <input
            type="checkbox"
            checked={isChecked(key)}
            onChange={(e) => toggle(key, e.target.checked)}
            style={{ accentColor: 'var(--primary)', width: 15, height: 15 }}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );

  return (
    <div className="modal-overlay mac-modal-overlay" role="dialog" aria-modal="true" style={{ zIndex: 10040 }} onClick={onClose}>
      <div
        className="modal-content mac-sheet-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1160px, 96vw)',
          maxWidth: 1160,
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          padding: '16px 20px',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <SlidersHorizontal size={18} style={{ color: 'var(--primary, #2563eb)' }} />
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Customise invoice</h3>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Style, paper, tax, payment account &amp; visible fields — single control panel</div>
            </div>
          </div>
          <button type="button" className="mac-toast-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        {/* 5 Tabs */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`btn btn-sm ${tab === id ? 'btn-primary' : 'btn-secondary'}`}
              style={{ borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => setTab(id)}
            >
              <Icon size={13} />
              {label}
            </button>
          ))}
        </div>

        {/* Split Controls + Live Preview */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(310px, 1.02fr) minmax(360px, 1.35fr)', gap: 16, flex: 1, minHeight: 0, overflow: 'hidden' }}>
          <div style={{ overflowY: 'auto', paddingRight: 6 }}>
            {/* TAB: LOOK & PAPER */}
            {tab === 'look' && (
              <>
                <div style={sectionBoxStyle}>
                  <div style={sectionHeadStyle}><Palette size={13} /> Title, style &amp; color</div>
                  <div className="form-group" style={{ marginBottom: 10 }}>
                    <label className="form-label" style={{ fontSize: 12 }}>Invoice Title</label>
                    <input
                      type="text"
                      className="form-input"
                      value={invoiceOptions.customTitle || ''}
                      onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, customTitle: e.target.value }))}
                      placeholder={typeConfig?.title || 'TAX INVOICE'}
                      style={{ fontSize: 13 }}
                    />
                  </div>
                  {pdfStyles.length > 0 && (
                    <div className="form-group" style={{ marginBottom: 10 }}>
                      <label className="form-label" style={{ fontSize: 12 }}>PDF Style</label>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {pdfStyles.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className={`type-chip ${(invoiceOptions.pdfStyle || 'classic') === s.id ? 'type-chip-active' : ''}`}
                            onClick={() => setInvoiceOptions((prev) => ({ ...prev, pdfStyle: s.id }))}
                            title={s.desc}
                            style={{ fontSize: 12, padding: '4px 10px' }}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  {accentPresets.length > 0 && (
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontSize: 12 }}>Accent Color</label>
                      <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', alignItems: 'center' }}>
                        <button
                          type="button"
                          title="Auto (match invoice type)"
                          style={{
                            width: 26, height: 26, borderRadius: '50%',
                            border: !invoiceOptions.accentColor ? '2.5px solid #334155' : '2px solid #cbd5e1',
                            background: 'conic-gradient(#1e40af, #7c3aed, #0f766e, #be123c, #1e40af)',
                            cursor: 'pointer', position: 'relative',
                          }}
                          onClick={() => setInvoiceOptions((prev) => ({ ...prev, accentColor: '' }))}
                        >
                          {!invoiceOptions.accentColor && <span style={{ position: 'absolute', inset: 3, borderRadius: '50%', border: '2px solid white' }} />}
                        </button>
                        {accentPresets.map((p) => (
                          <button
                            key={p.color}
                            type="button"
                            title={p.label}
                            style={{
                              width: 26, height: 26, borderRadius: '50%', backgroundColor: p.color,
                              border: invoiceOptions.accentColor === p.color ? '2.5px solid #334155' : '2px solid #cbd5e1',
                              cursor: 'pointer', position: 'relative',
                            }}
                            onClick={() => setInvoiceOptions((prev) => ({ ...prev, accentColor: p.color }))}
                          >
                            {invoiceOptions.accentColor === p.color && <span style={{ position: 'absolute', inset: 3, borderRadius: '50%', border: '2px solid white' }} />}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {Object.keys(paperSizes).length > 0 && (
                  <div style={sectionBoxStyle}>
                    <div style={sectionHeadStyle}><Ruler size={13} /> Paper &amp; print size</div>
                    <select
                      className="form-input"
                      style={{ fontSize: 13 }}
                      value={invoiceOptions.paperSize || 'a4'}
                      onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, paperSize: e.target.value }))}
                    >
                      {Object.entries(paperSizes).map(([key, ps]) => (
                        <option key={key} value={key}>{ps.label}</option>
                      ))}
                    </select>
                    {paperInfo?.hint && (
                      <p style={{ fontSize: 11.5, color: 'var(--text-muted)', margin: '6px 0 0' }}>{paperInfo.hint}</p>
                    )}
                    {invoiceOptions.paperSize === 'custom' && (
                      <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div>
                          <label style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 3 }}>Width (mm)</label>
                          <input
                            type="number" min="30" max="500" step="1"
                            className="form-input"
                            style={{ fontSize: 12.5, padding: '5px 8px' }}
                            value={invoiceOptions.customPaperWidth || 80}
                            onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, customPaperWidth: parseInt(e.target.value, 10) || 80 }))}
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: 11.5, fontWeight: 600, display: 'block', marginBottom: 3 }}>Height (mm)</label>
                          <input
                            type="number" min="50" max="1200" step="1"
                            className="form-input"
                            style={{ fontSize: 12.5, padding: '5px 8px' }}
                            value={invoiceOptions.customPaperHeight || 297}
                            onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, customPaperHeight: parseInt(e.target.value, 10) || 297 }))}
                          />
                        </div>
                        <div style={{ gridColumn: 'span 2', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {[{ label: '40mm', w: 32 }, { label: '76mm', w: 68 }, { label: '90mm', w: 80 }, { label: '110mm', w: 102 }].map((p) => (
                            <button
                              key={p.label}
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ fontSize: 11, padding: '2px 8px' }}
                              onClick={() => setInvoiceOptions((prev) => ({ ...prev, customPaperWidth: p.w, customPaperHeight: 297 }))}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {paperInfo?.kind === 'thermal' && (
                      <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <label style={{ fontSize: 12 }}>
                          <span style={{ fontWeight: 600 }}>Thermal font size</span>
                          <select
                            className="form-input"
                            style={{ fontSize: 12.5, marginTop: 3 }}
                            value={invoiceOptions.thermalFontSize || 'medium'}
                            onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, thermalFontSize: e.target.value }))}
                          >
                            <option value="small">Small (fits more per page)</option>
                            <option value="medium">Medium (recommended)</option>
                            <option value="large">Large (easier to read)</option>
                          </select>
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                          <input type="checkbox" checked={!!invoiceOptions.thermalCompact} onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, thermalCompact: e.target.checked }))} style={{ accentColor: 'var(--primary)' }} />
                          Compact mode (skip HSN &amp; per-item rate line)
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, cursor: 'pointer' }}>
                          <input type="checkbox" checked={invoiceOptions.thermalCutMark !== false} onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, thermalCutMark: e.target.checked }))} style={{ accentColor: 'var(--primary)' }} />
                          Cut mark at bottom ("— cut here —")
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {renderToggleList('look')}
              </>
            )}

            {/* TAB: CLIENT */}
            {tab === 'client' && renderToggleList('client')}

            {/* TAB: ITEMS & TOTALS */}
            {tab === 'items' && (
              <>
                {typeof setTaxInclusive === 'function' && (
                  <div style={sectionBoxStyle}>
                    <div style={sectionHeadStyle}><Percent size={13} /> Pricing mode</div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} style={{ accentColor: 'var(--primary)', width: 15, height: 15 }} />
                      Prices include tax (MRP / Tax-Inclusive)
                    </label>
                  </div>
                )}
                {countries.length > 0 && (
                  <div style={sectionBoxStyle}>
                    <div style={sectionHeadStyle}><Globe size={13} /> Currency &amp; exchange rate</div>
                    <div className="form-group" style={{ marginBottom: invoiceOptions.currency !== 'INR' ? 8 : 0 }}>
                      <select
                        className="form-input"
                        style={{ fontSize: 13 }}
                        value={invoiceOptions.currency || 'INR'}
                        onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, currency: e.target.value }))}
                      >
                        {countries.map((c) => (
                          <option key={c.currency} value={c.currency}>
                            {c.currency} ({c.currencySymbol === c.currency ? c.name : c.currencySymbol})
                          </option>
                        ))}
                      </select>
                    </div>
                    {(invoiceOptions.currency || 'INR') !== 'INR' && (
                      <div className="form-group" style={{ marginBottom: 0 }}>
                        <label className="form-label" style={{ fontSize: 12 }}>Exchange Rate (optional snapshot)</label>
                        <input
                          type="number" step="any" min="0"
                          className="form-input"
                          style={{ fontSize: 13 }}
                          value={invoiceOptions.exchangeRate || ''}
                          onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, exchangeRate: e.target.value }))}
                          placeholder={`1 ${invoiceOptions.currency} = ? INR`}
                        />
                      </div>
                    )}
                  </div>
                )}
                {renderToggleList('items')}
              </>
            )}

            {/* TAB: DETAILS & TAX */}
            {tab === 'details' && (
              <>
                {renderToggleList('details')}

                {isIndia && tcsSections.length > 0 && (
                  <div style={{ ...sectionBoxStyle, marginTop: 12, marginBottom: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!invoiceOptions.showTCS} onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, showTCS: e.target.checked }))} style={{ accentColor: 'var(--primary)', width: 15, height: 15 }} />
                      <strong>TCS — Tax Collected at Source</strong>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>(Adds to total)</span>
                    </label>
                    {invoiceOptions.showTCS && (
                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8, marginTop: 8 }}>
                        <select
                          className="form-input"
                          style={{ fontSize: 12.5 }}
                          value={invoiceOptions.tcsSection || '206C(1H)'}
                          onChange={(e) => {
                            const code = e.target.value;
                            const sec = tcsSections.find((s) => s.code === code);
                            setInvoiceOptions((prev) => ({ ...prev, tcsSection: code, tcsRate: code === 'custom' ? prev.tcsRate : (sec?.rate ?? prev.tcsRate) }));
                          }}
                        >
                          {tcsSections.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
                        </select>
                        <input
                          type="number" step="any" min="0" max="100"
                          className="form-input"
                          style={{ fontSize: 12.5 }}
                          value={invoiceOptions.tcsRate ?? ''}
                          onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, tcsRate: e.target.value }))}
                          placeholder="Rate %"
                        />
                      </div>
                    )}
                  </div>
                )}

                {isIndia && tdsSections.length > 0 && (
                  <div style={{ ...sectionBoxStyle, marginBottom: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                      <input type="checkbox" checked={!!invoiceOptions.showTDS} onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, showTDS: e.target.checked }))} style={{ accentColor: 'var(--primary)', width: 15, height: 15 }} />
                      <strong>TDS — Tax Deducted at Source</strong>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>(Informational)</span>
                    </label>
                    {invoiceOptions.showTDS && (
                      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8, marginTop: 8 }}>
                        <select
                          className="form-input"
                          style={{ fontSize: 12.5 }}
                          value={invoiceOptions.tdsSection || '194Q'}
                          onChange={(e) => {
                            const code = e.target.value;
                            const sec = tdsSections.find((s) => s.code === code);
                            setInvoiceOptions((prev) => ({ ...prev, tdsSection: code, tdsRate: code === 'custom' ? prev.tdsRate : (sec?.rate ?? prev.tdsRate) }));
                          }}
                        >
                          {tdsSections.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
                        </select>
                        <input
                          type="number" step="any" min="0" max="100"
                          className="form-input"
                          style={{ fontSize: 12.5 }}
                          value={invoiceOptions.tdsRate ?? ''}
                          onChange={(e) => setInvoiceOptions((prev) => ({ ...prev, tdsRate: e.target.value }))}
                          placeholder="Rate %"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Recurring invoice */}
                {(() => {
                  const rec = invoiceOptions.recurring;
                  const isOn = !!rec?.enabled;
                  const toggleRec = () => {
                    if (isOn) {
                      setInvoiceOptions((prev) => ({ ...prev, recurring: { ...prev.recurring, enabled: false } }));
                    } else {
                      const next = new Date(details?.invoiceDate || new Date().toISOString());
                      next.setMonth(next.getMonth() + 1);
                      setInvoiceOptions((prev) => ({
                        ...prev,
                        recurring: {
                          enabled: true,
                          frequency: 'monthly',
                          interval: 1,
                          nextDate: next.toISOString().split('T')[0],
                          endMode: 'never',
                          endDate: '',
                          maxOccurrences: '',
                        },
                      }));
                    }
                  };
                  const setRec = (k, v) => setInvoiceOptions((prev) => ({ ...prev, recurring: { ...prev.recurring, [k]: v } }));
                  return (
                    <div style={{ ...sectionBoxStyle, marginBottom: 0 }}>
                      <div style={sectionHeadStyle}><Repeat size={13} /> Recurring schedule</div>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                        <input type="checkbox" checked={isOn} onChange={toggleRec} style={{ accentColor: 'var(--primary)', width: 15, height: 15 }} />
                        <span>Make this a recurring invoice</span>
                      </label>
                      {isOn && (
                        <div style={{ marginTop: 8, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                          <div>
                            <label className="form-label" style={{ fontSize: 11.5 }}>Frequency</label>
                            <select className="form-input" style={{ fontSize: 12.5 }} value={rec.frequency || 'monthly'} onChange={(e) => setRec('frequency', e.target.value)}>
                              <option value="weekly">Weekly</option>
                              <option value="monthly">Monthly</option>
                              <option value="quarterly">Quarterly</option>
                              <option value="yearly">Yearly</option>
                            </select>
                          </div>
                          <div>
                            <label className="form-label" style={{ fontSize: 11.5 }}>Every N</label>
                            <input type="number" min="1" max="12" className="form-input" style={{ fontSize: 12.5 }} value={rec.interval || 1} onChange={(e) => setRec('interval', parseInt(e.target.value, 10) || 1)} />
                          </div>
                          <div>
                            <label className="form-label" style={{ fontSize: 11.5 }}>Next date</label>
                            <input type="date" className="form-input" style={{ fontSize: 12.5 }} value={rec.nextDate || ''} onChange={(e) => setRec('nextDate', e.target.value)} />
                          </div>
                          <div>
                            <label className="form-label" style={{ fontSize: 11.5 }}>End condition</label>
                            <select className="form-input" style={{ fontSize: 12.5 }} value={rec.endMode || 'never'} onChange={(e) => setRec('endMode', e.target.value)}>
                              <option value="never">Never</option>
                              <option value="onDate">On a date</option>
                              <option value="afterN">After N invoices</option>
                            </select>
                          </div>
                          {rec.endMode === 'onDate' && (
                            <div style={{ gridColumn: 'span 2' }}>
                              <label className="form-label" style={{ fontSize: 11.5 }}>End date</label>
                              <input type="date" className="form-input" style={{ fontSize: 12.5 }} value={rec.endDate || ''} onChange={(e) => setRec('endDate', e.target.value)} />
                            </div>
                          )}
                          {rec.endMode === 'afterN' && (
                            <div style={{ gridColumn: 'span 2' }}>
                              <label className="form-label" style={{ fontSize: 11.5 }}>Max occurrences</label>
                              <input type="number" min="1" className="form-input" style={{ fontSize: 12.5 }} value={rec.maxOccurrences || ''} onChange={(e) => setRec('maxOccurrences', parseInt(e.target.value, 10) || '')} placeholder="e.g. 12" />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </>
            )}

            {/* TAB: TERMS & FOOTER */}
            {tab === 'terms' && (
              <>
                {activeAccounts.length > 0 && (
                  <div style={sectionBoxStyle}>
                    <div style={sectionHeadStyle}><CreditCard size={13} /> Payment account on this invoice</div>
                    <select
                      className="form-input"
                      style={{ fontSize: 13 }}
                      value={resolvedAccount?.id || ''}
                      onChange={(e) => {
                        const newId = e.target.value || null;
                        const newSnap = newId && typeof getAccountById === 'function' ? getAccountById(profile, newId) : null;
                        setInvoiceOptions((prev) => ({ ...prev, selectedAccountId: newId, paymentAccountSnapshot: newSnap }));
                      }}
                    >
                      {activeAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.isDefault ? '★ ' : ''}{a.label || a.bankName || 'Untitled account'}
                          {a.bankName && a.label !== a.bankName ? ` — ${a.bankName}` : ''}
                        </option>
                      ))}
                    </select>
                    <small style={{ color: 'var(--text-muted)', fontSize: 11, display: 'block', marginTop: 4 }}>
                      Live updates preview &amp; PDF. Manage accounts in Settings → Company Profile.
                    </small>
                  </div>
                )}

                {renderToggleList('terms')}

                {previewProps?.profile && (() => {
                  const pr = previewProps.profile || {};
                  const accts = Array.isArray(pr.paymentAccounts) ? pr.paymentAccounts : [];
                  const hasBank = !!(pr.bankName || accts.some((a) => a?.bankName || a?.accountNumber));
                  const hasUpi = !!(pr.upiId || accts.some((a) => a?.upiId));
                  const isNonPay = /challan|delivery|quotation|estimate|credit/i.test(String(previewProps.invoiceType || ''));
                  if (isNonPay && (isChecked('showUPI') || isChecked('showBankDetails'))) {
                    return (
                      <div style={{ marginTop: 10, fontSize: 11.5, padding: '8px 10px', borderRadius: 8, background: 'rgba(245,158,11,0.12)', color: '#b45309', border: '1px solid rgba(245,158,11,0.3)' }}>
                        Quotations, Estimates, Delivery Challans &amp; Credit Notes hide Bank/UPI QR automatically per GST practice.
                      </div>
                    );
                  }
                  if ((isChecked('showBankDetails') && !hasBank) || (isChecked('showUPI') && !hasUpi)) {
                    return (
                      <div style={{ marginTop: 10, fontSize: 11.5, padding: '8px 10px', borderRadius: 8, background: 'rgba(245,158,11,0.12)', color: '#b45309', border: '1px solid rgba(245,158,11,0.3)' }}>
                        No {!hasBank ? 'Bank Details' : ''}{!hasBank && !hasUpi ? ' or ' : ''}{!hasUpi ? 'UPI ID' : ''} found on this invoice&apos;s saved profile. Update Settings → Company Profile or re-select the account to display it.
                      </div>
                    );
                  }
                  return null;
                })()}
              </>
            )}
          </div>

          {/* Live Preview Pane */}
          <div ref={previewPaneRef} style={{ overflow: 'auto', border: '1px solid var(--border)', borderRadius: 12, background: '#f8fafc', padding: 10, scrollBehavior: 'smooth' }}>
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

        {/* Footer */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleHideAll} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
              <EyeOff size={13} /> Hide all
            </button>
            {defaultOptions && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleReset} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12 }}>
                <RotateCcw size={13} /> Reset defaults
              </button>
            )}
            <span style={{ fontSize: 12, color: 'var(--text-muted)', marginLeft: 4 }}>Changes apply immediately to preview &amp; PDF.</span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onClose} style={{ minWidth: 96, borderRadius: 10 }}>Done</button>
        </div>
      </div>
    </div>
  );
}
