// Unified WhatsApp PDF share helper (mobile native file share + desktop hybrid download/copy/open).
import { buildVectorInvoicePdf, getPrintSettings } from './printSettings';
import { openWhatsAppShare } from './share';

export async function buildBillPdfBlob(bill, fallbackProfile = {}) {
  const data = bill?.data || {};
  const ps = getPrintSettings();
  const opts = {
    pdfStyle: ps.pdfTemplate || 'classic',
    accentColor: ps.accentColor,
    ...(data.invoiceOptions || {}),
    paidAmount: Number(bill?.paidAmount ?? data.paidAmount ?? 0) || 0,
  };
  const doc = await buildVectorInvoicePdf({
    profile: data.profile || fallbackProfile || {},
    client: data.client || { name: bill?.clientName || '' },
    details: data.details || { invoiceNumber: bill?.invoiceNumber || '' },
    items: data.items || [],
    totals: data.totals || { total: bill?.totalAmount || 0, grandTotal: bill?.totalAmount || 0 },
    invoiceType: data.invoiceType || bill?.invoiceType || 'tax-invoice',
    customTerms: data.customTerms,
    customNotes: data.customNotes,
    extraSections: data.extraSections || [],
    invoiceOptions: opts,
    printSettings: ps,
  });
  return doc.output('blob');
}

function safePdfName(raw, fallback = 'Invoice') {
  const clean = String(raw || fallback).trim().replace(/[\\/:*?"<>|]+/g, '-');
  return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/**
 * Share a PDF + prefilled message via WhatsApp:
 * - Mobile / PWA supporting Web Share Level 2: attaches the real PDF file directly.
 * - Desktop: downloads the PDF, copies message caption, opens WhatsApp Web/Desktop.
 */
export async function sharePdfOnWhatsApp({
  phone = '',
  message = '',
  title = 'Invoice PDF',
  filename = 'Invoice.pdf',
  getPdfBlob,
  toast,
  requirePhone = false,
}) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (requirePhone && digits.length < 10) {
    if (toast) toast('Add client mobile number (10 digits) to send WhatsApp message', 'warning');
    return { mode: 'missing-phone' };
  }

  const finalName = safePdfName(filename, 'Invoice');
  let blob = null;
  if (typeof getPdfBlob === 'function') {
    try {
      if (toast) toast('Preparing PDF…', 'info', 1400);
      blob = await getPdfBlob();
    } catch (e) {
      console.warn('[whatsappPdfShare] PDF build failed:', e);
    }
  }

  // 1) Try native OS share sheet with attached PDF (Android / iPhone / supported Edge/Safari)
  if (blob && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], finalName, { type: 'application/pdf' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ title, text: message, files: [file] });
        return { mode: 'native-file' };
      }
    } catch (e) {
      if (e?.name === 'AbortError') return { mode: 'cancelled' };
      console.warn('[whatsappPdfShare] Web Share failed, falling back to desktop hybrid:', e);
    }
  }

  // 2) Desktop hybrid: download PDF + copy caption + open WhatsApp chat
  if (blob) {
    try { triggerDownload(blob, finalName); } catch { /* ignore */ }
  }
  try {
    if (message && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(message);
    }
  } catch { /* clipboard unavailable */ }

  openWhatsAppShare(phone, message);
  if (toast) {
    toast(
      blob
        ? `${finalName} downloaded & caption copied — drag/attach the PDF in WhatsApp (auto-attaches on mobile).`
        : 'Opening WhatsApp with invoice message…',
      'info',
      6000
    );
  }
  return { mode: blob ? 'desktop-hybrid' : 'text-only' };
}
