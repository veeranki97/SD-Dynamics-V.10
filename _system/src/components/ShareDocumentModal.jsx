// Premium macOS-style Share Modal for WhatsApp & Email with live preview,
// editable recipient/subject/body, quick templates, UPI line toggle & PDF attach.
import { useState, useEffect, useMemo } from 'react';
import {
  X, MessageCircle, Mail, Send, Copy, Check, Download,
  Paperclip, Sparkles, Phone, AtSign, FileText,
} from 'lucide-react';
import { formatCurrency } from '../utils';
import { toast } from './Toast';

const TEMPLATES = [
  { id: 'invoice', label: 'Standard' },
  { id: 'reminder', label: 'Gentle Reminder' },
  { id: 'overdue', label: 'Overdue Notice' },
  { id: 'paid', label: 'Thank You (Paid)' },
  { id: 'followup', label: 'Quote Follow-up' },
];

function fmtDate(raw) {
  if (!raw) return '';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function buildTemplate({ templateId, channel, docLabel, docNumber, docDate, dueDate, clientName, businessName, totalStr, paidStr, dueStr, isPaid, isPartial, includeStatus, includeUpi, upiId }) {
  const isWa = channel === 'whatsapp';
  const b = (s) => (isWa ? `*${s}*` : s);
  const greeting = `Dear ${clientName || 'Sir/Madam'},`;
  const lines = [];

  if (templateId === 'paid' || (templateId === 'invoice' && isPaid)) {
    lines.push(
      greeting,
      '',
      `Thank you for your payment of ${b(paidStr || totalStr)} towards ${docLabel} ${b(docNumber)}${docDate ? ` dated ${docDate}` : ''}.`,
      includeStatus ? `Status: ${b('FULLY PAID ✓')}` : '',
      '',
      `Please find your receipt/invoice PDF attached for your records.`,
    );
  } else if (templateId === 'reminder') {
    lines.push(
      greeting,
      '',
      `This is a gentle reminder regarding ${docLabel} ${b(docNumber)}${dueDate ? ` (due on ${dueDate})` : ''}.`,
      `Total: ${totalStr}${isPartial ? ` · Paid: ${paidStr}` : ''}`,
      `${b(`Balance Due: ${dueStr}`)}`,
      '',
      'Kindly arrange the payment at your earliest convenience.',
    );
  } else if (templateId === 'overdue') {
    lines.push(
      greeting,
      '',
      `Our records show that ${docLabel} ${b(docNumber)} for ${b(dueStr)}${dueDate ? ` was due on ${dueDate}` : ''} and remains pending.`,
      isPartial ? `Total: ${totalStr} · Paid: ${paidStr} · ${b(`Outstanding: ${dueStr}`)}` : '',
      '',
      'We request you to kindly prioritize clearing this overdue balance and share the payment reference once done.',
    );
  } else if (templateId === 'followup') {
    lines.push(
      greeting,
      '',
      `Following up on ${docLabel} ${b(docNumber)}${docDate ? ` dated ${docDate}` : ''} for ${b(totalStr)}.`,
      'Please let us know if you need any clarifications or revisions — we would be happy to assist.',
    );
  } else {
    lines.push(
      greeting,
      '',
      `Please find ${docLabel} ${b(docNumber)}${docDate ? ` dated ${docDate}` : ''} from ${businessName || 'us'}.`,
      `Total Amount: ${b(totalStr)}${dueDate && !isPaid ? ` · Due: ${dueDate}` : ''}`,
      includeStatus
        ? (isPaid ? `Status: ${b('FULLY PAID ✓')}` : (isPartial ? `Paid: ${paidStr} · ${b(`Balance Due: ${dueStr}`)}` : `${b(`Amount Due: ${dueStr}`)}`))
        : '',
    );
  }

  if (includeUpi && upiId && !isPaid && templateId !== 'followup' && templateId !== 'paid') {
    lines.push('', `Pay via UPI: ${b(upiId)}`);
  }
  lines.push('', `Warm regards,`, businessName || 'SD Dynamics');

  const subjectMap = {
    invoice: `${docLabel} ${docNumber} from ${businessName || 'SD Dynamics'}`,
    reminder: `Payment Reminder: ${docLabel} ${docNumber} (${dueStr} due)`,
    overdue: `Overdue Notice: ${docLabel} ${docNumber} — Action Requested`,
    paid: `Payment Received — Thank You (${docLabel} ${docNumber})`,
    followup: `Follow-up: ${docLabel} ${docNumber} from ${businessName || 'SD Dynamics'}`,
  };

  return {
    subject: subjectMap[templateId] || subjectMap.invoice,
    body: lines.filter((l, i, arr) => !(l === '' && arr[i - 1] === '')).join('\n').trim(),
  };
}

export default function ShareDocumentModal({
  open,
  onClose,
  initialChannel = 'whatsapp',
  initialTemplate = 'invoice',
  docLabel = 'Invoice',
  docNumber = '',
  docDate = '',
  dueDate = '',
  clientName = '',
  clientPhone = '',
  clientEmail = '',
  businessName = '',
  currency = 'INR',
  totalAmount = 0,
  paidAmount = 0,
  upiId = '',
  onSendWhatsApp,
  onSendEmail,
  onDownloadPdf,
}) {
  const [channel, setChannel] = useState(initialChannel);
  const [templateId, setTemplateId] = useState(initialTemplate);
  const [phone, setPhone] = useState(clientPhone || '');
  const [email, setEmail] = useState(clientEmail || '');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [includeStatus, setIncludeStatus] = useState(true);
  const [includeUpi, setIncludeUpi] = useState(!!upiId);
  const [attachPdf, setAttachPdf] = useState(true);
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);

  const total = Number(totalAmount) || 0;
  const paid = Number(paidAmount) || 0;
  const due = Math.max(0, total - paid);
  const isPaid = total > 0 && due <= 0.005;
  const isPartial = paid > 0.005 && due > 0.005;

  const totalStr = useMemo(() => formatCurrency(total, currency), [total, currency]);
  const paidStr = useMemo(() => formatCurrency(paid, currency), [paid, currency]);
  const dueStr = useMemo(() => formatCurrency(due, currency), [due, currency]);

  useEffect(() => {
    if (!open) return;
    setChannel(initialChannel || 'whatsapp');
    const autoTpl = initialTemplate || (isPaid ? 'paid' : (/quotation|estimate/i.test(docLabel) ? 'followup' : 'invoice'));
    setTemplateId(autoTpl);
    setPhone(clientPhone || '');
    setEmail(clientEmail || '');
    setIncludeUpi(!!upiId && !isPaid && !/quotation|estimate/i.test(docLabel));
    setAttachPdf(true);
    setCopied(false);
    setSending(false);
  }, [open, initialChannel, initialTemplate, clientPhone, clientEmail, upiId, isPaid, docLabel]);

  useEffect(() => {
    if (!open) return;
    const built = buildTemplate({
      templateId,
      channel,
      docLabel,
      docNumber,
      docDate: fmtDate(docDate),
      dueDate: fmtDate(dueDate),
      clientName,
      businessName,
      totalStr,
      paidStr,
      dueStr,
      isPaid,
      isPartial,
      includeStatus,
      includeUpi,
      upiId,
    });
    setSubject(built.subject);
    setBody(built.body);
  }, [open, templateId, channel, docLabel, docNumber, docDate, dueDate, clientName, businessName, totalStr, paidStr, dueStr, isPaid, isPartial, includeStatus, includeUpi, upiId]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(channel === 'email' ? `${subject}\n\n${body}` : body);
      setCopied(true);
      toast('Message copied to clipboard', 'success', 1800);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast('Could not copy message', 'warning');
    }
  };

  const handleSend = async () => {
    setSending(true);
    try {
      if (channel === 'whatsapp') {
        if (typeof onSendWhatsApp === 'function') {
          await onSendWhatsApp({ phone: phone.trim(), message: body, attachPdf });
        }
      } else {
        if (!email.trim() || !email.includes('@')) {
          toast('Enter a valid recipient email address', 'warning');
          setSending(false);
          return;
        }
        if (typeof onSendEmail === 'function') {
          await onSendEmail({ to: email.trim(), subject: subject.trim(), body, attachPdf });
        }
      }
      onClose();
    } catch (e) {
      toast(e?.message || 'Share failed', 'error');
    } finally {
      setSending(false);
    }
  };

  const formatWaPreview = (text) =>
    text.split('\n').map((line, idx) => (
      <div key={idx} style={{ minHeight: line ? 'auto' : 8 }}>
        {line.split(/(\*[^*]+\*)/g).map((part, i) =>
          part.startsWith('*') && part.endsWith('*')
            ? <strong key={i}>{part.slice(1, -1)}</strong>
            : <span key={i}>{part}</span>
        )}
      </div>
    ));

  return (
    <div className="modal-overlay mac-modal-overlay" role="dialog" aria-modal="true" style={{ zIndex: 10060 }} onClick={onClose}>
      <div
        className="modal-content mac-sheet-card"
        onClick={(e) => e.stopPropagation()}
        style={{ width: 'min(820px, 95vw)', maxWidth: 820, maxHeight: '90vh', display: 'flex', flexDirection: 'column', padding: '18px 22px' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 36, height: 36, borderRadius: 10, display: 'grid', placeItems: 'center',
              background: channel === 'whatsapp' ? 'rgba(37, 211, 102, 0.14)' : 'rgba(37, 99, 235, 0.12)',
              color: channel === 'whatsapp' ? '#16a34a' : '#2563eb',
            }}>
              {channel === 'whatsapp' ? <MessageCircle size={19} /> : <Mail size={19} />}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Share {docLabel}</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {docNumber || 'Draft'} · {clientName || 'Client'} · <strong>{totalStr}</strong>
              </div>
            </div>
          </div>
          <button type="button" className="mac-toast-close" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        {/* Channel Switcher */}
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, background: 'var(--bg-secondary)', padding: 4, borderRadius: 12, border: '1px solid var(--border)', width: 'fit-content' }}>
          <button
            type="button"
            onClick={() => setChannel('whatsapp')}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 9, border: 'none', cursor: 'pointer',
              fontSize: 13, fontWeight: 600,
              background: channel === 'whatsapp' ? '#16a34a' : 'transparent',
              color: channel === 'whatsapp' ? '#fff' : 'var(--text-muted)',
            }}
          >
            <MessageCircle size={14} /> WhatsApp
          </button>
          <button
            type="button"
            onClick={() => setChannel('email')}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 14px', borderRadius: 9, border: 'none', cursor: 'pointer',
              fontSize: 13, fontWeight: 600,
              background: channel === 'email' ? '#2563eb' : 'transparent',
              color: channel === 'email' ? '#fff' : 'var(--text-muted)',
            }}
          >
            <Mail size={14} /> Email
          </button>
        </div>

        {/* Quick Template Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, color: 'var(--text-muted)', fontWeight: 600 }}>
            <Sparkles size={12} /> Template:
          </span>
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTemplateId(t.id)}
              className={`btn btn-sm ${templateId === t.id ? 'btn-primary' : 'btn-secondary'}`}
              style={{ borderRadius: 999, padding: '3px 10px', fontSize: 11.5 }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Split Editor + Live Preview */}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(280px, 1.2fr) minmax(240px, 1fr)', gap: 14, flex: 1, minHeight: 0, overflow: 'auto' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {channel === 'whatsapp' ? (
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Phone size={12} /> WhatsApp Number
                </label>
                <input
                  type="tel"
                  className="form-input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="91XXXXXXXXXX (leave blank to pick chat)"
                  style={{ fontSize: 13 }}
                />
              </div>
            ) : (
              <>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                    <AtSign size={12} /> Recipient Email *
                  </label>
                  <input
                    type="email"
                    className="form-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="client@company.com"
                    style={{ fontSize: 13 }}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: 12 }}>Subject</label>
                  <input
                    type="text"
                    className="form-input"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    style={{ fontSize: 13 }}
                  />
                </div>
              </>
            )}

            <div className="form-group" style={{ margin: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
              <label className="form-label" style={{ fontSize: 12 }}>Message</label>
              <textarea
                className="form-input"
                rows={channel === 'email' ? 7 : 8}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                style={{ fontSize: 12.8, lineHeight: 1.5, resize: 'vertical', flex: 1 }}
              />
            </div>

            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 12 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={includeStatus} onChange={(e) => setIncludeStatus(e.target.checked)} style={{ accentColor: 'var(--primary)' }} />
                Payment status
              </label>
              {upiId && !isPaid && (
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input type="checkbox" checked={includeUpi} onChange={(e) => setIncludeUpi(e.target.checked)} style={{ accentColor: 'var(--primary)' }} />
                  Include UPI ID
                </label>
              )}
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={attachPdf} onChange={(e) => setAttachPdf(e.target.checked)} style={{ accentColor: 'var(--primary)' }} />
                <Paperclip size={12} /> Attach / download PDF
              </label>
            </div>
          </div>

          {/* Live Branded Preview */}
          <div style={{
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: 12,
            background: channel === 'whatsapp' ? '#e7f3ea' : '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            overflow: 'auto',
          }}>
            <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#475569' }}>
              Live {channel === 'whatsapp' ? 'WhatsApp' : 'Email'} Preview
            </div>

            {channel === 'whatsapp' ? (
              <div style={{
                background: '#fff',
                borderRadius: '4px 12px 12px 12px',
                padding: '10px 12px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                fontSize: 12.5,
                lineHeight: 1.5,
                color: '#111827',
              }}>
                {attachPdf && (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', borderRadius: 8,
                    background: '#f1f5f9', border: '1px solid #e2e8f0', marginBottom: 8, fontSize: 12, fontWeight: 600,
                  }}>
                    <FileText size={15} style={{ color: '#dc2626', flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{docNumber || docLabel}.pdf</span>
                  </div>
                )}
                {formatWaPreview(body)}
                <div style={{ textAlign: 'right', fontSize: 10, color: '#64748b', marginTop: 6 }}>
                  {new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} ✓✓
                </div>
              </div>
            ) : (
              <div style={{
                background: '#fff',
                borderRadius: 10,
                overflow: 'hidden',
                border: '1px solid #e2e8f0',
                fontSize: 12,
                color: '#1e293b',
              }}>
                <div style={{ background: '#0f2d5e', color: '#fff', padding: '10px 14px', fontWeight: 700, fontSize: 13 }}>
                  {businessName || 'SD Dynamics'}
                </div>
                <div style={{ padding: '8px 14px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc', fontSize: 11.5 }}>
                  <div><strong>To:</strong> {email || <span style={{ color: '#94a3b8' }}>client@company.com</span>}</div>
                  <div><strong>Subject:</strong> {subject}</div>
                </div>
                <div style={{ padding: '12px 14px', whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>{body}</div>
                {attachPdf && (
                  <div style={{ margin: '0 14px 12px', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 10px', borderRadius: 6, background: '#f1f5f9', border: '1px solid #cbd5e1', fontSize: 11.5, fontWeight: 600 }}>
                    <Paperclip size={12} /> {docNumber || docLabel}.pdf
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopy} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy text'}
            </button>
            {typeof onDownloadPdf === 'function' && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onDownloadPdf} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Download size={13} /> Download PDF
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>Cancel</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={sending}
              onClick={handleSend}
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 145, justifyContent: 'center',
                background: channel === 'whatsapp' ? '#16a34a' : '#2563eb',
                borderColor: channel === 'whatsapp' ? '#16a34a' : '#2563eb',
              }}
            >
              <Send size={13} />
              {sending ? 'Preparing…' : (channel === 'whatsapp' ? 'Send on WhatsApp' : 'Send Email')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
