/**
 * E-Invoice panel — download NIC-oriented JSON, paste IRN/Ack/QR from portal.
 * Adapted for SD Dynamics (uses einvoiceBuild.js). No fake IRN generation.
 */
import { useState } from 'react';
import { FileText, X } from 'lucide-react';
import { buildEinvoiceJson, validateEinvoiceBill } from '../utils/einvoiceBuild';

const EINVOICE_PORTAL = 'https://einvoice1.gst.gov.in';

function downloadJson(obj, fileName) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || 'einvoice.json';
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * @param {object} props
 * @param {object} props.billShape — { invoiceNumber, invoiceType, invoiceDate, totalAmount, client, items, details }
 * @param {object} props.profile
 * @param {boolean} props.saved — invoice already saved with final number
 * @param {function} props.onSaveIrn — (payload | null) => void ; payload { irn, ackNo, ackDate, signedQr }
 * @param {function} props.onClose
 */
export function EInvoiceEditorModal({ billShape, profile, saved, onSaveIrn, onClose }) {
  const details = billShape?.details || {};
  const current = {
    irn: details.irnNumber || details.irn || '',
    ackNo: details.irnAckNo || '',
    ackDate: details.irnAckDate || '',
    signedQr: details.signedQr || details.einvoiceSignedQr || '',
  };
  const [form, setForm] = useState({
    irn: current.irn || '',
    ackNo: current.ackNo || '',
    ackDate: current.ackDate || '',
    signedQr: current.signedQr || '',
  });
  const [formErrors, setFormErrors] = useState([]);
  const [busy, setBusy] = useState(false);

  const bill = {
    invoiceNumber: billShape?.invoiceNumber || details.invoiceNumber,
    invoiceType: billShape?.invoiceType || 'tax-invoice',
    invoiceDate: billShape?.invoiceDate || details.invoiceDate,
    totalAmount: billShape?.totalAmount,
    clientGstin: billShape?.client?.gstin,
    client: billShape?.client,
    data: {
      client: billShape?.client || {},
      items: billShape?.items || [],
      totals: billShape?.totals || {},
      details,
    },
    items: billShape?.items || [],
  };
  const validation = validateEinvoiceBill(bill, profile);
  const built = buildEinvoiceJson(bill, profile);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const download = () => {
    if (!validation.ok) return;
    const no = String(bill.invoiceNumber || 'invoice').replace(/[/\\?%*:|"<>]/g, '-');
    downloadJson(built, `e-Invoice-${no}.json`);
  };

  const submit = async () => {
    const errs = [];
    const irn = String(form.irn || '').trim();
    if (!irn || irn.length < 32) errs.push('IRN must be the 64-character hash from the portal');
    if (!String(form.ackNo || '').trim()) errs.push('Ack No is required');
    if (!String(form.ackDate || '').trim()) errs.push('Ack Date is required');
    setFormErrors(errs);
    if (errs.length) return;
    setBusy(true);
    try {
      await onSaveIrn({
        irn,
        ackNo: String(form.ackNo).trim(),
        ackDate: String(form.ackDate).trim(),
        signedQr: String(form.signedQr || '').trim(),
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="E-Invoice"
        style={{ maxWidth: 560, width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <h3 className="section-title" style={{ margin: 0 }}>E-Invoice (IRN)</h3>
          <button type="button" className="icon-btn" onClick={onClose} title="Close"><X size={18} /></button>
        </div>
        <ol style={{ fontSize: '0.84rem', lineHeight: 1.55, paddingLeft: '1.2rem', marginTop: 0 }}>
          <li>Download the e-invoice JSON.</li>
          <li>
            Upload it on{' '}
            <a href={EINVOICE_PORTAL} target="_blank" rel="noreferrer">{EINVOICE_PORTAL.replace('https://', '')}</a>
            {' '}(e-Invoice → Bulk Upload).
          </li>
          <li>
            Paste the IRN, Ack No, Ack Date and Signed QR Code the portal gives back, and click <strong>Save IRN</strong>.
            They then print on the invoice with a QR code.
          </li>
        </ol>

        {!validation.ok && (
          <div className="notice notice-danger" style={{ fontSize: '0.84rem', marginBottom: 12 }}>
            <strong>Fix these first:</strong>
            <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem' }}>
              {validation.errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <button type="button" className="btn btn-secondary" disabled={!validation.ok} onClick={download}
            title={!validation.ok ? 'Fix validation errors first' : 'Download JSON for NIC bulk upload'}>
            <FileText size={16} /> Download e-invoice JSON
          </button>
        </div>

        <div style={{ display: 'grid', gap: 10 }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">IRN</label>
            <input className="form-input" value={form.irn} onChange={set('irn')} maxLength={64}
              placeholder="64-character IRN from portal" />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Ack No</label>
              <input className="form-input" value={form.ackNo} onChange={set('ackNo')} placeholder="Acknowledgement number" />
            </div>
            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Ack Date</label>
              <input className="form-input" value={form.ackDate} onChange={set('ackDate')} placeholder="YYYY-MM-DD or portal date" />
            </div>
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Signed QR Code (optional)</label>
            <textarea className="form-input" rows={3} value={form.signedQr} onChange={set('signedQr')}
              placeholder="Paste signed QR payload from portal if provided" />
          </div>
        </div>

        {formErrors.length > 0 && (
          <ul style={{ color: '#b91c1c', fontSize: '0.84rem', paddingLeft: '1.2rem' }}>
            {formErrors.map((e) => <li key={e}>{e}</li>)}
          </ul>
        )}

        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14, flexWrap: 'wrap' }}>
          {current.irn && (
            <button type="button" className="btn btn-secondary" disabled={busy}
              style={{ color: 'var(--danger, #dc2626)', borderColor: 'var(--danger, #fca5a5)', marginRight: 'auto' }}
              onClick={async () => { setBusy(true); try { await onSaveIrn(null); onClose(); } finally { setBusy(false); } }}>
              Remove IRN
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>Close</button>
          <button type="button" className="btn btn-primary" disabled={!saved || busy} onClick={submit}
            title={!saved ? 'Save the invoice first' : 'Save IRN on this invoice'}>
            Save IRN
          </button>
        </div>
      </div>
    </div>
  );
}

export default EInvoiceEditorModal;
