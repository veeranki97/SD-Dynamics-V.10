
import { promptAction } from '../components/ConfirmModal';

export function applyEmailTemplate(template, vars = {}) {
  let s = String(template?.subject || '');
  let b = String(template?.body || '');
  for (const [k, v] of Object.entries(vars)) {
    const re = new RegExp('\\{\\{' + k + '\\}\\}', 'g');
    s = s.replace(re, String(v ?? ''));
    b = b.replace(re, String(v ?? ''));
  }
  return { subject: s, body: b };
}

export async function loadEmailTemplates() {
  try {
    const r = await fetch('/api/meta/email-templates', { credentials: 'same-origin' });
    if (!r.ok) return {};
    const j = await r.json();
    // GET /api/meta/:key returns { value: stored }
    if (j && j.value && typeof j.value === 'object') return j.value;
    if (j && j.emailTemplates && typeof j.emailTemplates === 'object') return j.emailTemplates;
    if (j && (j.invoice || j.wo || j.po || j.reminder || j.statement)) return j;
    return {};
  } catch { return {}; }
}

/** Apply Settings template by key; use fallback if missing. */
export function resolveEmailTemplate(templates, key, vars, fallback = {}) {
  const bag = templates && typeof templates === 'object' ? templates : {};
  const tpl = bag[key] || bag[String(key || '').toLowerCase()] || null;
  if (tpl && (tpl.subject || tpl.body)) {
    const applied = applyEmailTemplate(tpl, vars);
    return {
      subject: applied.subject || fallback.subject || '',
      body: applied.body || fallback.body || '',
    };
  }
  return {
    subject: fallback.subject || '',
    body: fallback.body || '',
  };
}

/**
 * Prefer server SMTP (nodemailer). If no SMTP / send fails → Gmail compose in NEW tab.
 * If client email missing → promptForEmail (Swal or window.prompt).
 * Does NOT import from store.js (apiFetch is not exported there).
 */
import { invoiceEmailHtml, defaultInvoiceBody } from './emailTemplates';

async function postJson(path, body) {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const tok = sessionStorage.getItem('sd_session_token');
    if (tok) headers['Authorization'] = `Bearer ${tok}`;
  } catch (_) {}
  const res = await fetch(path, {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(body ?? {}),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = new Error(data?.error || `API ${res.status}`);
    err.status = res.status;
    err.body = data;
    throw err;
  }
  return data;
}

export async function promptForEmail(defaultEmail = '') {
  const existing = String(defaultEmail || '').trim();
  if (existing.includes('@')) return existing;
  if (typeof window !== 'undefined' && window.Swal) {
    const r = await window.Swal.fire({
      title: 'Client email missing',
      text: 'Enter the email address to send this message. You can also save it on the Client master.',
      input: 'email',
      inputPlaceholder: 'client@company.com',
      showCancelButton: true,
      confirmButtonText: 'Continue',
      inputValidator: (v) => {
        if (!v || !String(v).includes('@')) return 'Valid email required';
        return null;
      },
    });
    if (r.isDismissed) return null;
    return String(r.value || '').trim();
  }
  const v = await promptAction({
    title: 'Recipient email address',
    message: 'Client email is missing. Enter an email address to send this document.',
    placeholder: 'name@company.com',
    confirmLabel: 'Continue',
  });
  if (!v || !v.includes('@')) return null;
  return v.trim();
}

export async function sendMailPreferred({
  to,
  subject,
  body,
  html,
  businessName,
  pdfUrl,
  addressLine,
  useInvoiceTemplate = false,
  attachments = null,
  allowGmailFallback = true,
}) {
  let email = String(to || '').trim();
  if (!email.includes('@')) {
    email = await promptForEmail('');
    if (!email) return { ok: false, cancelled: true, error: 'No email' };
  }

  let htmlBody = html;
  if (useInvoiceTemplate || (!html && body)) {
    htmlBody = invoiceEmailHtml({
      businessName: businessName || 'SD Dynamics',
      bodyText: body || defaultInvoiceBody(subject, '', businessName),
      pdfUrl,
      addressLine,
    });
  }

  const attList = Array.isArray(attachments) ? attachments.filter(Boolean) : [];

  try {
    const res = await postJson('/api/mail/send', {
      to: email,
      subject: subject || 'Message from SD Dynamics',
      text: body || subject || '',
      html: htmlBody || undefined,
      attachments: attList.length ? attList : undefined,
    });
    if (res && (res.ok || res.messageId)) {
      const n = Number(res.attached != null ? res.attached : attList.length) || 0;
      return {
        ok: true,
        via: 'smtp',
        method: 'smtp',
        to: email,
        attached: n,
        attachedNames: res.attachedNames || attList.map((a) => a.filename),
        messageId: res.messageId,
        ...res,
      };
    }
    if (res && res.error) {
      return { ok: false, via: 'smtp-failed', method: 'smtp', error: res.error, smtpError: res.error };
    }
  } catch (e) {
    if (attList.length) {
      return {
        ok: false,
        via: 'smtp-failed',
        method: 'smtp',
        error: e?.message || 'SMTP send failed',
        smtpError: e?.message || 'SMTP failed (required for PDF attachment)',
      };
    }
  }

  if (!allowGmailFallback) {
    return { ok: false, error: 'SMTP not available', method: 'none' };
  }

  const note = attList.length
    ? '\n\n(Note: PDF could not be attached automatically — download PDF and attach in Gmail. Configure SMTP in Settings for auto-attach.)'
    : '';
  const gmail =
    'https://mail.google.com/mail/?view=cm&fs=1&to=' +
    encodeURIComponent(email) +
    '&su=' +
    encodeURIComponent(subject || '') +
    '&body=' +
    encodeURIComponent((body || '') + note);
  try {
    if (navigator.clipboard && body) await navigator.clipboard.writeText(body);
  } catch (_) {}
  window.open(gmail, '_blank', 'noopener,noreferrer');
  return {
    ok: true,
    via: 'gmail-compose',
    method: 'gmail',
    to: email,
    smtpError: attList.length ? 'SMTP required for PDF attachment' : undefined,
  };
}

export async function sendMonthlyReportNow() {
  try {
    return await postJson('/api/mail/monthly-report', {});
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/**
 * Alias used by Dashboard.jsx / PaymentReminders.
 * Accepts either (opts object) or legacy (to, subject, body).
 */
export async function sendMailSmart(a, b, c) {
  if (a && typeof a === 'object' && !Array.isArray(a)) {
    return sendMailPreferred(a);
  }
  return sendMailPreferred({
    to: a,
    subject: b,
    body: c,
    useInvoiceTemplate: true,
  });
}

export { sendMailPreferred as openMail };
