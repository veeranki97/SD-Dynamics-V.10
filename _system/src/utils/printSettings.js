// ============================================================================
// Print Settings & Native Vector PDF Builders — app-wide defaults and PDF
// generation helpers for Invoices, Quotations, Proforma, Challans, and POs.
// ============================================================================

import { INVOICE_TYPES } from '../utils.js';

export const DEFAULT_PRINT_SETTINGS = {
  // ==== Thermal-only ====
  fontFamily: 'mono',    // 'mono' | 'sans'
  fontSize: 'medium',    // 'small' | 'medium' | 'large' | 'xlarge'
  fontWeight: 'bold',    // 'normal' | 'bold' | 'ultra'
  allCaps: false,

  // Layout
  lineSpacing: 'normal', // 'compact' | 'normal' | 'comfortable'
  headerAlign: 'center', // 'left' | 'center'
  contrast: 'normal',    // 'normal' | 'high' | 'ultra'

  // Content
  showHSN: true,
  roundOffInvoiceTotals: true,
  showRateLine: true,
  showAmountWords: true,
  showUPI: true,
  qrSize: 'medium',
  showLogo: true,
  showBankDetails: true,

  // Footer
  footerMessage: 'Thank you for your business!',
  cutMark: true,
  feedLines: 2,

  // Header
  headerCaps: true,
  showTagline: false,
  tagline: '',

  // ==== v1.9.0 PDF & universal print features ====
  autoPrintOnSave: false,

  // -- Watermark --
  watermarkEnabled: false,
  watermarkText: 'DUPLICATE',
  watermarkOpacity: 15,
  watermarkAngle: -35,
  watermarkFontSize: 90,

  // -- Multi-copy print (GST rule 48) --
  multiCopyEnabled: false,
  multiCopyCount: 3,
  multiCopyLabels: ['ORIGINAL FOR RECIPIENT', 'DUPLICATE FOR TRANSPORTER', 'TRIPLICATE FOR SUPPLIER'],

  // -- Page numbers + header on subsequent pages --
  pageNumbersEnabled: true,
  pageHeaderEnabled: true,

  // -- Print margins (mm) --
  marginTop: 0,
  marginBottom: 0,
  marginLeft: 0,
  marginRight: 0,

  // -- Font family (sheet PDFs) --
  pdfFontFamily: 'helvetica',

  // -- Barcode / QR of invoice number --
  invoiceBarcodeEnabled: false,
  invoiceQrEnabled: false,
  invoiceQrUrl: '',

  // -- Digital signature --
  signatureImage: '',
  signatureName: '',
  signatureShow: true,

  // -- T&C on separate page --
  termsSeparatePage: false,
  termsFormatMode: 'compact',

  // -- Feedback / Review QR --
  feedbackQrEnabled: false,
  feedbackQrUrl: '',
  feedbackQrLabel: 'Rate us · Give feedback',

  // -- Reprint indicator --
  reprintLabelEnabled: false,

  // ==== v1.9.1 additions ====
  pdfQuality: 'hd',

  // -- Dual currency display --
  dualCurrencyEnabled: false,
  dualCurrencyCode: 'USD',
  dualCurrencyRate: 83,
  dualCurrencyPosition: 'below',

  // -- PDF template style --
  pdfTemplate: 'saidurga',

  // -- Company letterhead --
  letterheadEnabled: false,
  letterheadImage: '',
  letterheadOpacity: 100,
  letterheadHideHeader: true,

  // -- Preview zoom --
  previewZoom: 100,

  // ==== v1.9.2 — full user control over PDF colours + font scale ====
  userColorsEnabled: false,
  pdfPrimaryText: '#111827',
  pdfMutedText: '#374151',
  pdfAccent: '#1e3a8a',
  pdfAccentText: '#ffffff',
  pdfHeaderBg: '#f3f4f6',
  pdfDividerColor: '#111827',
  pdfFontScale: 1.0,
  pdfDarkenOnPrint: true,

  // ==== v1.9.3 — Custom section labels ====
  labelLanguage: 'en',
  labelBillTo: '',
  labelPlaceOfSupply: '',
  labelAmountInWords: '',
  labelBankDetails: '',
  labelTerms: '',
  labelNotes: '',

  // -- Layout density --
  rowDensity: 'normal',

  // -- Currency + Number formatting --
  currencyPosition: 'before',
  numberFormat: 'indian',
  decimalPlaces: 2,

  // -- Date format --
  dateFormat: 'dd-mon-yyyy',

  // -- Watermark: custom text option --
  watermarkUseCustomText: false,
  watermarkCustomText: '',

  // -- Custom tax rate presets --
  customTaxRates: [],

  // -- Saved custom PDF templates --
  savedTemplates: [],

  // -- Setup / onboarding --
  onboardingComplete: false,
  activePresetId: '',

  customPrefixes: {
    'tax-invoice': '',
    'quotation': '',
    'proforma': '',
    'bill-of-supply': '',
    'composition': '',
    'credit-note': '',
    'delivery-challan': '',
  },

  headerCompact: false,
  thermalPrintMode: 'direct',
  thermalBufferSafe: false,
  reminderEnabled: true,
};

export function getPrintSettings() {
  try {
    const raw = localStorage.getItem('gst_printSettings');
    if (!raw) return { ...DEFAULT_PRINT_SETTINGS };
    return { ...DEFAULT_PRINT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PRINT_SETTINGS };
  }
}

export function savePrintSettings(settings) {
  try {
    localStorage.setItem('gst_printSettings', JSON.stringify(settings));
    // Keep new-invoice defaults in sync with Print Settings bank/UPI toggles.
    // Invoice Customize can still override per bill; this only updates the
    // shared freegstbill_invoiceOptions seed so the next new invoice follows
    // Settings without requiring a manual Customize toggle.
    try {
      if (settings && typeof settings === 'object') {
        var invRaw = localStorage.getItem('freegstbill_invoiceOptions');
        var inv = invRaw ? JSON.parse(invRaw) : {};
        if (typeof inv !== 'object' || inv === null) inv = {};
        if (Object.prototype.hasOwnProperty.call(settings, 'showBankDetails')) {
          inv.showBankDetails = !!settings.showBankDetails;
        }
        if (Object.prototype.hasOwnProperty.call(settings, 'showUPI')) {
          inv.showUPI = !!settings.showUPI;
        }
        delete inv.paymentAccountSnapshot;
        localStorage.setItem('freegstbill_invoiceOptions', JSON.stringify(inv));
        try {
          window.dispatchEvent(new CustomEvent('sd-print-bank-sync', {
            detail: {
              showBankDetails: inv.showBankDetails,
              showUPI: inv.showUPI,
            },
          }));
        } catch (_) {}
      }
    } catch (_) { /* ignore */ }
    try {
      fetch('/api/meta/printSettings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ value: settings }),
      }).catch(function () {});
    } catch (e) { /* ignore network */ }
    return true;
  } catch {
    return false;
  }
}

export const LABEL_PRESETS = {
  en: {
    billTo: 'BILL TO',
    shipTo: 'SHIP TO',
    placeOfSupply: 'PLACE OF SUPPLY',
    amountInWords: 'AMOUNT IN WORDS',
    bankDetails: 'BANK DETAILS',
    terms: 'TERMS & CONDITIONS',
    notes: 'NOTES',
    authorizedSignatory: 'Authorized Signatory',
    subtotal: 'Subtotal',
    total: 'Total',
    invoice: 'TAX INVOICE',
  },
  hi: {
    billTo: 'क्रेता (BILL TO)',
    shipTo: 'शिपिंग पता (SHIP TO)',
    placeOfSupply: 'आपूर्ति स्थान',
    amountInWords: 'शब्दों में राशि',
    bankDetails: 'बैंक विवरण',
    terms: 'नियम एवं शर्तें',
    notes: 'टिप्पणी',
    authorizedSignatory: 'अधिकृत हस्ताक्षरकर्ता',
    subtotal: 'उप-कुल',
    total: 'कुल',
    invoice: 'कर चालान',
  },
  ta: {
    billTo: 'விற்பனையாளர்',
    shipTo: 'அனுப்பும் முகவரி',
    placeOfSupply: 'விநியோக இடம்',
    amountInWords: 'சொற்களில் தொகை',
    bankDetails: 'வங்கி விவரங்கள்',
    terms: 'விதிமுறைகள்',
    notes: 'குறிப்புகள்',
    authorizedSignatory: 'அங்கீகரிக்கப்பட்ட கையொப்பம்',
    subtotal: 'மொத்தம்',
    total: 'மொத்தத்தொகை',
    invoice: 'வரி விலைப்பட்டியல்',
  },
  mr: {
    billTo: 'खरेदीदार',
    shipTo: 'शिपिंग पत्ता',
    placeOfSupply: 'पुरवठ्याचे ठिकाण',
    amountInWords: 'शब्दात रक्कम',
    bankDetails: 'बँक तपशील',
    terms: 'नियम व अटी',
    notes: 'नोट्स',
    authorizedSignatory: 'अधिकृत स्वाक्षरीकर्ता',
    subtotal: 'उप-एकूण',
    total: 'एकूण',
    invoice: 'कर चलन',
  },
  bn: {
    billTo: 'ক্রেতা',
    shipTo: 'শিপিং ঠিকানা',
    placeOfSupply: 'সরবরাহের স্থান',
    amountInWords: 'কথায় পরিমাণ',
    bankDetails: 'ব্যাংক বিবরণ',
    terms: 'শর্তাবলী',
    notes: 'নোট',
    authorizedSignatory: 'অনুমোদিত স্বাক্ষরকারী',
    subtotal: 'উপ-মোট',
    total: 'মোট',
    invoice: 'কর চালান',
  },
};

export function getLabel(settings, key) {
  const overrideKey = 'label' + key.charAt(0).toUpperCase() + key.slice(1);
  if (settings[overrideKey]) return settings[overrideKey];
  const preset = LABEL_PRESETS[settings.labelLanguage] || LABEL_PRESETS.en;
  return preset[key] || LABEL_PRESETS.en[key] || '';
}

export function formatNumber(n, settings) {
  const num = Number(n) || 0;
  const decimals = Number(settings.decimalPlaces ?? 2);
  const fmt = settings.numberFormat || 'indian';
  const abs = Math.abs(num);
  const rounded = abs.toFixed(decimals);

  if (fmt === 'western') {
    const [int, dec] = rounded.split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (num < 0 ? '-' : '') + (dec ? `${grouped}.${dec}` : grouped);
  }
  if (fmt === 'european') {
    const [int, dec] = rounded.split('.');
    const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (num < 0 ? '-' : '') + (dec ? `${grouped},${dec}` : grouped);
  }
  const [int, dec] = rounded.split('.');
  const last3 = int.slice(-3);
  const rest = int.slice(0, -3);
  const grouped = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  return (num < 0 ? '-' : '') + (dec ? `${grouped}.${dec}` : grouped);
}

export function formatCurrencyEx(n, currencyCode, settings) {
  const symbolMap = { INR: '₹', USD: '$', EUR: '€', GBP: '£', AED: 'د.إ', SGD: 'S$', AUD: 'A$', JPY: '¥', CAD: 'C$' };
  const sym = symbolMap[currencyCode] || currencyCode;
  const num = formatNumber(n, settings);
  return settings.currencyPosition === 'after' ? `${num}${sym}` : `${sym}${num}`;
}

export function formatDate(dateStr, settings) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
  const fmt = settings.dateFormat || 'dd-mon-yyyy';
  switch (fmt) {
    case 'dd-mm-yyyy': return `${dd}/${mm}/${yyyy}`;
    case 'mm-dd-yyyy': return `${mm}/${dd}/${yyyy}`;
    case 'yyyy-mm-dd': return `${yyyy}-${mm}-${dd}`;
    case 'iso': return d.toISOString().slice(0, 10);
    case 'dd-mmm-yyyy': return `${dd}-${mon}-${yyyy}`;
    case 'dd-mon-yyyy':
    default: return `${dd} ${mon} ${yyyy}`;
  }
}

export const BUSINESS_PRESETS = {
  retail_shop: {
    label: '🛒 Retail Shop / Kirana',
    hint: 'Small retail counter · thermal receipt · quick print',
    patch: {
      pdfTemplate: 'modern',
      fontSize: 'medium', fontWeight: 'bold', allCaps: true,
      autoPrintOnSave: true,
      showRateLine: true, showHSN: false,
      footerMessage: 'Thank you! Visit again!',
      cutMark: true, feedLines: 2,
      labelLanguage: 'en',
    },
  },
  freelancer: {
    label: '💻 Freelancer / Consultant',
    hint: 'A4 PDF · monthly retainer · professional feel',
    patch: {
      pdfTemplate: 'minimalist',
      showHSN: true, showAmountWords: true, showRateLine: true,
      pageNumbersEnabled: true, pageHeaderEnabled: true,
      pdfFontFamily: 'helvetica',
      pdfQuality: 'standard',
      labelLanguage: 'en',
    },
  },
  restaurant: {
    label: '🍽 Restaurant / Cafe / Bar',
    hint: '80mm thermal · compact receipt · UPI QR prominent',
    patch: {
      pdfTemplate: 'modern',
      fontSize: 'medium', fontWeight: 'bold', allCaps: false,
      autoPrintOnSave: true,
      showHSN: false, showRateLine: false, showAmountWords: false,
      showUPI: true, qrSize: 'large',
      cutMark: true, feedLines: 3,
      footerMessage: 'Thanks for dining with us!',
    },
  },
  wholesale: {
    label: '📦 Wholesale / Trading',
    hint: 'A5 landscape · multi-copy · GST rule 48 compliant',
    patch: {
      pdfTemplate: 'classic',
      multiCopyEnabled: true, multiCopyCount: 3,
      showHSN: true, showAmountWords: true,
      pdfDarkenOnPrint: true,
      pdfQuality: 'standard',
      labelLanguage: 'en',
    },
  },
  manufacturer: {
    label: '🏭 Manufacturing',
    hint: 'A4 · detailed items · e-Way Bill ready · multi-page headers',
    patch: {
      pdfTemplate: 'corporate',
      showHSN: true, showAmountWords: true, showRateLine: true,
      pageNumbersEnabled: true, pageHeaderEnabled: true,
      invoiceQrEnabled: true,
      multiCopyEnabled: true, multiCopyCount: 3,
    },
  },
  service: {
    label: '🛠 Service / Repair Shop',
    hint: 'A5 portrait · single copy · signature line prominent',
    patch: {
      pdfTemplate: 'classic',
      showHSN: false, showAmountWords: true,
      signatureShow: true,
      pdfFontFamily: 'helvetica',
      labelLanguage: 'en',
    },
  },
};

export function applyBusinessPreset(currentSettings, presetKey) {
  const preset = BUSINESS_PRESETS[presetKey];
  if (!preset) return currentSettings;
  return { ...currentSettings, ...preset.patch };
}

export const buildSampleInvoice = (profile) => ({
  profile: profile || {
    businessName: 'Your Business Name',
    address: 'Sample Street, Sample City',
    city: 'Sample City', state: 'Maharashtra', pin: '400001',
    phone: '+91-9999999999',
    gstin: '27AAAAA0000A1Z5',
    country: 'India',
  },
  client: { name: 'SAMPLE CUSTOMER', phone: '+91-9876543210', gstin: '', country: 'India' },
  details: { invoiceNumber: 'TEST/PRINT/0001', invoiceDate: new Date().toISOString().split('T')[0], placeOfSupply: '' },
  items: [
    { name: 'Sample Product One', hsn: '4820', quantity: 2, unit: 'Pcs', rate: 100, taxPercent: 18, discount: 0, cessPercent: 0 },
    { name: 'Sample Product Two', hsn: '9987', quantity: 1, unit: 'Nos', rate: 250, taxPercent: 12, discount: 0, cessPercent: 0 },
    { name: 'Sample Service Item', hsn: '9983', quantity: 1, unit: 'Hrs', rate: 500, taxPercent: 18, discount: 0, cessPercent: 0 },
  ],
  totals: {
    subtotal: 950, totalDiscount: 0, taxableAmount: 950,
    cgst: 90, sgst: 90, igst: 0, cess: 0,
    tcsAmount: 0, tdsAmount: 0, roundOff: 0,
    total: 1130,
  },
  invoiceType: 'tax-invoice',
});

export async function hydratePrintSettingsFromServer() {
  try {
    const res = await fetch('/api/meta/printSettings', { cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return null;
    const body = await res.json();
    const value = body && body.value;
    if (!value || typeof value !== 'object') return null;
    let local = {};
    try { local = JSON.parse(localStorage.getItem('gst_printSettings') || '{}'); } catch (e) { local = {}; }
    const merged = {
      ...DEFAULT_PRINT_SETTINGS,
      ...local,
      ...value,
      customPrefixes: {
        ...(DEFAULT_PRINT_SETTINGS.customPrefixes || {}),
        ...(local.customPrefixes || {}),
        ...(value.customPrefixes || {}),
      },
    };
    localStorage.setItem('gst_printSettings', JSON.stringify(merged));
    try { window.dispatchEvent(new CustomEvent('sd-print-settings-hydrated', { detail: merged })); } catch (_) {}
    return merged;
  } catch (e) {
    return null;
  }
}

function pdfCurrencySymbol(code) {
  const c = String(code || 'INR').toUpperCase();
  const map = { INR: 'Rs.', USD: '$', EUR: '\u20AC', GBP: '\u00A3', JPY: '\u00A5', AED: 'AED', SGD: 'S$', AUD: 'A$', CAD: 'C$' };
  return map[c] || c;
}

function formatLongDate(dateStr) {
  if (!dateStr) {
    return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
  }
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
}

function formatStampIst() {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);
  const map = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${map.day}-${map.month}-${map.year} ${map.hour}:${map.minute}:${map.second} IST`;
}

export async function buildVectorInvoicePdf({
  profile = {},
  client = {},
  details = {},
  items = [],
  totals = {},
  invoiceType = 'tax-invoice',
  customTerms = '',
  customNotes = '',
  extraSections = [],
  invoiceOptions = {},
  printSettings = null,
  doc: existingDoc = null,
}) {
  const { jsPDF } = await import('jspdf');
  let QRCodeMod = null;
  try { QRCodeMod = (await import('qrcode')).default; } catch { /* optional */ }

  const ps = printSettings || getPrintSettings();

  const pKey = String(invoiceOptions.paperSize || 'a4');
  const isLandscape = pKey.toLowerCase().includes('landscape');
  const isA5 = pKey.toLowerCase().startsWith('a5');
  const format = isA5 ? 'a5' : 'a4';
  const orientation = isLandscape ? 'landscape' : 'portrait';

  const doc = existingDoc || new jsPDF({ orientation, unit: 'mm', format, compress: true });
  if (existingDoc) doc.addPage(format, orientation);
  const startPage = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const baseMargin = isA5 ? 7 : 9;
  const marginX = Math.max(5, Number(ps.marginLeft) || baseMargin);
  const marginTop = Math.max(5, Number(ps.marginTop) || baseMargin);
  const marginBottom = Math.max(5, Number(ps.marginBottom) || baseMargin);
  const boxW = pageW - marginX * 2;
  const fontFam = ['helvetica', 'times', 'courier'].includes(ps.pdfFontFamily) ? ps.pdfFontFamily : 'helvetica';

  const explicitStyle = String(invoiceOptions?.pdfStyle || ps?.pdfTemplate || 'classic').toLowerCase().trim();
  const style = (explicitStyle === 'boxed-grid' || explicitStyle === 'boxed') ? 'boxed'
    : (explicitStyle === 'tally-v2' || explicitStyle === 'tally') ? 'tally'
    : (explicitStyle === 'corporate') ? 'classic'
    : (explicitStyle === 'minimalist') ? 'minimal'
    : ['saidurga', 'classic', 'modern', 'minimal'].includes(explicitStyle) ? explicitStyle : 'classic';

  const isDeliveryChallan = /challan|delivery/i.test(String(invoiceType || ''));
  const isNonPayableDoc = /challan|delivery|quotation|estimate|credit/i.test(String(invoiceType || ''));
  const typeConfig = INVOICE_TYPES[invoiceType] || INVOICE_TYPES['tax-invoice'];
  const opt = (key, fallback = true) => {
    if (invoiceOptions && invoiceOptions[key] !== undefined) return invoiceOptions[key];
    if (key === 'showBankDetails' && ps && ps.showBankDetails !== undefined) return !!ps.showBankDetails;
    if (key === 'showUPI' && ps && ps.showUPI !== undefined) return !!ps.showUPI;
    return fallback;
  };

  const showLogo = opt('showLogo', true);
  const showBusinessName = opt('showBusinessName', true);
  const showBusinessAddress = opt('showBusinessAddress', true);
  const showBusinessPhone = opt('showBusinessPhone', true);
  const showBusinessEmail = opt('showBusinessEmail', true);
  const showState = opt('showState', true);
  const showGSTIN = opt('showGSTIN', true);
  const showClientAddress = opt('showClientAddress', true);
  const showClientPhone = opt('showClientPhone', true);
  const showClientEmail = opt('showClientEmail', true);
  const showPlaceOfSupply = opt('showPlaceOfSupply', true);
  const showInvoiceNumber = opt('showInvoiceNumber', true);
  const showInvoiceDate = opt('showInvoiceDate', true);
  const showDueDate = isNonPayableDoc ? false : opt('showDueDate', true);
  const showHSN = opt('showHSN', true);
  const showItemQty = opt('showItemQty', true);
  const showItemUnit = opt('showItemUnit', true);
  const showRateColumn = isDeliveryChallan ? false : opt('showRateColumn', true);
  const showAmountCol = !isDeliveryChallan;
  const showGST = isDeliveryChallan ? false : opt('showGST', typeConfig?.showGST !== false);
  const showSubtotal = isDeliveryChallan ? false : opt('showSubtotal', true);
  const showAmountWords = isDeliveryChallan ? false : opt('showAmountWords', true);
  const showRoundOff = isDeliveryChallan ? false : opt('showRoundOff', false);
  const showBankDetails = isNonPayableDoc ? false : opt('showBankDetails', true);
  const showAccountLabel = opt('showAccountLabel', false);
  // Industry standard (Zoho/Tally/Swipe): NO UPI payment QR on Quotations, Estimates, Delivery Challans, or Credit Notes
  const showUPI = isNonPayableDoc ? false : opt('showUPI', true);
  const showSignature = opt('showSignature', true);
  const showSignatoryText = opt('showSignatoryText', true);
  const showTerms = opt('showTerms', true);
  const showNotes = opt('showNotes', true);
  const showCustomerSeal = opt('showCustomerSeal', true);
  const showDeclaration = opt('showDeclaration', true);

  const isIndia = (profile?.country || 'India') === 'India';
  const businessState = (profile?.state || '').trim().toLowerCase();
  const clientState = (client?.state || '').trim().toLowerCase();
  const isInterstate = typeof totals?.isInterstate === 'boolean'
    ? totals.isInterstate
    : ((Number(totals?.igst) || 0) > 0
      || !!client?.isSEZ
      || (details?.placeOfSupply && businessState && details.placeOfSupply.toLowerCase() !== businessState)
      || (businessState && clientState && businessState !== clientState));

  const hexToRgb = (hex, fallback = [15, 23, 42]) => {
    const m = String(hex || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : fallback;
  };
  const typeAccents = {
    'tax-invoice': [30, 58, 138],
    'proforma': [109, 40, 217],
    'bill-of-supply': [15, 118, 110],
    'credit-note': [185, 28, 28],
  };
  const NAVY = [15, 23, 42];
  const INK = ps.userColorsEnabled ? hexToRgb(ps.pdfPrimaryText, [17, 24, 39]) : [17, 24, 39];
  const MUTED = ps.userColorsEnabled ? hexToRgb(ps.pdfMutedText, [55, 65, 81]) : [55, 65, 81];

  const accentRgb = invoiceOptions.accentColor
    ? hexToRgb(invoiceOptions.accentColor, NAVY)
    : (ps.userColorsEnabled && ps.pdfAccent)
      ? hexToRgb(ps.pdfAccent, NAVY)
      : (typeAccents[invoiceType] || NAVY);

  const thFillRgb = ps.userColorsEnabled ? hexToRgb(ps.pdfHeaderBg, [241, 245, 249]) : [241, 245, 249];
  const gridBorderRgb = ps.userColorsEnabled ? hexToRgb(ps.pdfDividerColor, [17, 24, 39]) : [17, 24, 39];
  const ruleRgb = ps.userColorsEnabled ? hexToRgb(ps.pdfDividerColor, [55, 65, 81]) : [55, 65, 81];

  const STATE_CODES = {
    'jammu and kashmir': '01', 'himachal pradesh': '02', 'punjab': '03', 'chandigarh': '04',
    'uttarakhand': '05', 'haryana': '06', 'delhi': '07', 'rajasthan': '08', 'uttar pradesh': '09',
    'bihar': '10', 'sikkim': '11', 'arunachal pradesh': '12', 'nagaland': '13', 'manipur': '14',
    'mizoram': '15', 'tripura': '16', 'meghalaya': '17', 'assam': '18', 'west bengal': '19',
    'jharkhand': '20', 'odisha': '21', 'chhattisgarh': '22', 'madhya pradesh': '23', 'gujarat': '24',
    'maharashtra': '27', 'karnataka': '29', 'goa': '30', 'kerala': '32', 'tamil nadu': '33',
    'puducherry': '34', 'telangana': '36', 'andhra pradesh': '37', 'ladakh': '38',
  };
  const stateWithCode = (st, gstin) => {
    const s = String(st || '').trim();
    if (!s) return '';
    const g = String(gstin || '').trim();
    const code = /^\d{2}/.test(g) ? g.slice(0, 2) : (STATE_CODES[s.toLowerCase()] || '');
    return code ? `${s}, Code : ${code}` : s;
  };

  // Proportional image sizing helper so logos never stretch or clip unexpectedly
  const fitImageBox = (imgSrc, maxW, maxH) => {
    let natW = maxW;
    let natH = maxH;
    try {
      const props = doc.getImageProperties ? doc.getImageProperties(imgSrc) : null;
      if (props && props.width > 0 && props.height > 0) {
        natW = props.width;
        natH = props.height;
      }
    } catch { /* fallback to bounding box */ }
    const scale = Math.min(maxW / natW, maxH / natH, 1);
    const w = Math.max(4, natW * scale);
    const h = Math.max(4, natH * scale);
    const fmt = String(imgSrc).includes('png') ? 'PNG' : 'JPEG';
    return { w, h, fmt };
  };

  // Prevent accidentally echoing supplier street/PIN when states differ
  const resolveClientAddressParts = () => {
    const sellerAddr = String(profile?.address || '').trim().toLowerCase();
    const sellerPin = String(profile?.pin || '').trim();
    const cliAddrRaw = String(client?.address || '').trim();
    const cliCityRaw = String(client?.city || '').trim();
    const cliPinRaw = String(client?.pin || '').trim();
    const cliStateLower = String(client?.state || '').trim().toLowerCase();
    const selStateLower = String(profile?.state || '').trim().toLowerCase();
    const stateMismatch = !!(cliStateLower && selStateLower && cliStateLower !== selStateLower);

    const isSellerEcho = stateMismatch && (
      (sellerAddr && cliAddrRaw.toLowerCase() === sellerAddr)
      || (sellerPin && cliPinRaw === sellerPin && (!cliAddrRaw || cliAddrRaw.toLowerCase() === sellerAddr))
    );

    if (isSellerEcho) {
      return {
        address: '',
        city: cliCityRaw.toLowerCase() === String(profile?.city || '').trim().toLowerCase() ? '' : cliCityRaw,
        pin: '',
      };
    }
    return { address: cliAddrRaw, city: cliCityRaw, pin: cliPinRaw };
  };
  const resolvedClientAddr = resolveClientAddressParts();

  const stripHtml = (html) => {
    if (!html) return '';
    return String(html)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<\/li>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const fmtAmt = (n) => formatNumber(Number(n) || 0, { ...ps, decimalPlaces: ps.decimalPlaces ?? 2 });
  const curSym = pdfCurrencySymbol(invoiceOptions.currency);
  const shortDate = (d) => formatDate(d, ps);

  const wordsOf = (num) => {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const under1000 = (v) => {
      const out = [];
      if (v >= 100) { out.push(ones[Math.floor(v / 100)], 'Hundred'); v %= 100; }
      if (v >= 10 && v < 20) out.push(ones[v]);
      else {
        if (v >= 20) out.push(tens[Math.floor(v / 10)]);
        if (v % 10) out.push(ones[v % 10]);
      }
      return out.filter(Boolean).join(' ');
    };
    const abs = Math.abs(Number(num) || 0);
    let major = Math.floor(abs + 0.0001);
    const minor = Math.round((abs - major) * 100) % 100;
    if (!major && !minor) return 'Zero Rupees Only';
    const parts = [];
    [['Crore', 10000000], ['Lakh', 100000], ['Thousand', 1000]].forEach(([label, sz]) => {
      if (major >= sz) {
        parts.push(`${under1000(Math.floor(major / sz))} ${label}`);
        major %= sz;
      }
    });
    if (major) parts.push(under1000(major));
    const curName = (invoiceOptions.currency || 'INR') === 'INR' ? 'Rupees' : (invoiceOptions.currency || 'INR');
    const paiseName = (invoiceOptions.currency || 'INR') === 'INR' ? 'Paise' : 'Cents';
    return `${parts.join(' ')} ${curName}${minor ? ` and ${under1000(minor)} ${paiseName}` : ''} Only`;
  };

  const titleMap = {
    'tax-invoice': 'TAX INVOICE',
    'proforma': 'PROFORMA INVOICE',
    'quotation': 'QUOTATION',
    'bill-of-supply': 'BILL OF SUPPLY',
    'composition': 'BILL OF SUPPLY',
    'credit-note': 'CREDIT NOTE',
    'debit-note': 'DEBIT NOTE',
    'delivery-challan': 'DELIVERY CHALLAN',
  };
  const docTitle = (invoiceOptions.customTitle || titleMap[invoiceType] || 'TAX INVOICE').toUpperCase();
  const isQuoteRevDoc = /quotation|estimate|proforma/i.test(String(invoiceType || ''));
  const revCodeRaw = details?.revisionCode || invoiceOptions?.revisionCode
    || (details?.revisionNumber != null ? `R${details.revisionNumber}` : '');
  const displayDocNumber = (details?.invoiceNumber || '')
    + (isQuoteRevDoc && revCodeRaw ? ` (${revCodeRaw})` : '');

  const acct = invoiceOptions.paymentAccountSnapshot
    || (Array.isArray(profile.paymentAccounts)
      ? (profile.paymentAccounts.find(a => a.id === invoiceOptions.selectedAccountId) || profile.paymentAccounts.find(a => a.isDefault) || profile.paymentAccounts[0])
      : null)
    || {};

  let shaHex = '';
  try {
    const rawFp = JSON.stringify({
      inv: details?.invoiceNumber, date: details?.invoiceDate,
      client: client?.name, gstin: client?.gstin, total: totals?.total,
      items: (items || []).map(i => [i.name, i.quantity, i.rate, i.hsn]),
    });
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = new TextEncoder().encode(rawFp);
      const hash = await crypto.subtle.digest('SHA-256', buf);
      shaHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch { /* fallback empty */ }

  const setStroke = (w = 0.28, rgb = gridBorderRgb) => {
    doc.setDrawColor(...rgb);
    doc.setLineWidth(w);
  };
  const resetWhiteFill = () => {
    doc.setFillColor(255, 255, 255);
  };
  const cellText = (txt, x, yy, opts = {}) => {
    doc.setFont(fontFam, opts.bold ? 'bold' : (opts.italic ? 'italic' : 'normal'));
    doc.setFontSize(opts.size || 8.0);
    doc.setTextColor(...(opts.color || INK));
    const textOpts = opts.align ? { align: opts.align } : undefined;
    if (Array.isArray(txt)) {
      const lines = txt.map(line => String(line ?? ''));
      if (!lines.length) return;
      doc.text(lines, x, yy, { ...(textOpts || {}), lineHeightFactor: opts.lineHeightFactor || 1.2 });
    } else {
      doc.text(String(txt ?? ''), x, yy, textOpts);
    }
  };
  // Measure & wrap with the exact font/size/weight used when rendering so long
  // descriptions never spill across adjacent columns (HSN/SAC, Qty, Rate, Amount).
  const wrapCellText = (txt, maxW, opts = {}) => {
    doc.setFont(fontFam, opts.bold ? 'bold' : (opts.italic ? 'italic' : 'normal'));
    doc.setFontSize(opts.size || 8.0);
    const safeW = Math.max(8, Number(maxW) || 20);
    const raw = String(txt ?? '');
    if (!raw) return [''];
    return doc.splitTextToSize(raw, safeW);
  };

  const shipTo = details?.shipToSameAsBilling === false
    ? {
        name: details.shippingName || client.name || '',
        address: details.shippingAddress || '',
        city: details.shippingCity || '',
        pin: details.shippingPin || '',
        state: details.shippingState || '',
      }
    : null;

  const validItems = (items || []).filter(it => (it.name || '').trim() || (Number(it.quantity) || 0) * (Number(it.rate) || 0) > 0);
  const subTotal = Number(totals.subtotal ?? totals.subTotal) || 0;
  const totalDiscount = Number(totals.totalDiscount) || 0;
  const invoiceDiscountAmt = Number(totals.invoiceDiscountAmount) || 0;
  const cgst = Number(totals.cgst) || 0;
  const sgst = Number(totals.sgst) || 0;
  const utgst = Number(totals.utgst) || 0;
  const igst = Number(totals.igst) || 0;
  const cess = Number(totals.cess) || 0;
  const tcsAmount = Number(totals.tcsAmount) || 0;
  const tdsAmount = Number(totals.tdsAmount) || 0;
  const roundOff = Number(totals.roundOff) || 0;
  const grandTotal = Number(totals.total) || 0;
  const netReceivable = Number(totals.netReceivable) || grandTotal;

  // Ordered strictly as Indian GST standard (TallyPrime / Zoho Books):
  // GST (CGST+SGST/UTGST or IGST) -> Cess -> TCS -> Invoice Discount -> Round Off (right before Grand Total)
  const distinctRates = [...new Set(validItems.map(it => Number(it.taxPercent) || 0).filter(r => r > 0))];
  const singleRate = distinctRates.length === 1 ? distinctRates[0] : null;
  const taxRowsList = [];
  if (showGST && !isDeliveryChallan) {
    if (isIndia && isInterstate) {
      taxRowsList.push([`IGST${singleRate != null ? ` (${singleRate}%)` : ''}`, fmtAmt(igst)]);
    } else if (isIndia) {
      const half = singleRate != null ? ` (${singleRate / 2}%)` : '';
      taxRowsList.push([`CGST${half}`, fmtAmt(cgst)]);
      taxRowsList.push([`${totals.isIntraUT ? 'UTGST' : 'SGST'}${half}`, fmtAmt(sgst + utgst)]);
    } else {
      const cc = getCountryConfig(profile?.country);
      taxRowsList.push([`${cc.taxLabel || 'Tax'}${singleRate != null ? ` (${singleRate}%)` : ''}`, fmtAmt(cgst + sgst + igst)]);
    }
  }
  if (cess > 0 && !isDeliveryChallan) taxRowsList.push(['GST Cess', fmtAmt(cess)]);
  if (tcsAmount > 0 && !isDeliveryChallan) taxRowsList.push([`TCS${invoiceOptions.tcsSection ? ` (${invoiceOptions.tcsSection} @${invoiceOptions.tcsRate || 0}%)` : ''}`, fmtAmt(tcsAmount)]);
  if (invoiceDiscountAmt > 0 && !isDeliveryChallan) taxRowsList.push(['Less : Discount on total', `- ${fmtAmt(invoiceDiscountAmt)}`]);
  if (!isDeliveryChallan && invoiceOptions?.showRoundOff !== false && (showRoundOff || Math.abs(roundOff) >= 0.005)) {
    const rSign = roundOff < -0.004 ? '-' : (roundOff > 0.004 ? '+' : '');
    taxRowsList.push(['Round Off', `${rSign}${curSym} ${fmtAmt(Math.abs(roundOff))}`]);
  }

  const upiId = acct.upiId || profile.upiId || '';
  const paidForQr = Number(invoiceOptions?.paidAmount ?? invoiceOptions?.billPaidAmount ?? 0) || 0;
  const upiPayAmt = Math.max(0, Math.round((grandTotal - paidForQr) * 100) / 100);
  let qrDataUrl = null;
  if (QRCodeMod && showUPI && ps.showUPI !== false && upiId && upiPayAmt > 0 && !isNonPayableDoc) {
    try {
      const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(profile.businessName || '')}&am=${upiPayAmt.toFixed(2)}&cu=INR`;
      qrDataUrl = await QRCodeMod.toDataURL(upiUri, { errorCorrectionLevel: 'M', margin: 0, width: 180 });
    } catch { qrDataUrl = null; }
  }

  // Side-by-side Bank Details + UPI QR without duplicate PAN
  const drawBankAndQr = (x, startY, maxW, tallyHeading = false) => {
    let cy = startY;
    const hasBank = showBankDetails && (acct.bankName || profile.bankName);
    const hasQr = !!qrDataUrl;
    if (!hasBank && !hasQr) return cy;

    if (hasBank && hasQr && maxW >= 68) {
      const qrSize = 14.5;
      const qrColW = qrSize + 18;
      const bankColW = Math.max(28, maxW - qrColW - 3);
      const qrColX = x + bankColW + 3;

      const bankHeading = tallyHeading ? "Company's Bank Details" : (getLabel(ps, 'bankDetails') || 'BANK DETAILS');
      cellText(bankHeading, x, cy + 3.2, { bold: true, size: 7.4, color: accentRgb });
      let bY = cy + 4.3;
      if (showAccountLabel && acct.label) {
        cellText(`Pay via: ${acct.label}`, x, bY + 2.8, { italic: true, size: 6.8, color: MUTED });
        bY += 3.5;
      }
      const bankLines = [
        ['A/C Name', acct.accountHolderName || profile.businessName],
        ['Bank Name', acct.bankName || profile.bankName],
        ['A/c No.', `${acct.accountNumber || profile.accountNumber || ''}${acct.accountType ? ` (${acct.accountType.toUpperCase()})` : ''}`],
        ['IFSC', [acct.branch, acct.ifsc || profile.ifsc].filter(Boolean).join(' & ')],
        ['SWIFT', acct.swift || profile.swift],
      ].filter(([, v]) => v);
      bankLines.forEach(([k, v]) => {
        const wrapped = doc.splitTextToSize(`${k}: ${v}`, bankColW);
        doc.setFont(fontFam, 'normal'); doc.setFontSize(7.0); doc.setTextColor(...INK);
        doc.text(wrapped, x, bY + 2.8);
        bY += wrapped.length * 3.2;
      });

      doc.addImage(qrDataUrl, 'PNG', qrColX, cy + 1.0, qrSize, qrSize);
      cellText('Scan to Pay (UPI)', qrColX, cy + qrSize + 3.8, { bold: true, size: 6.4, color: INK });
      const upiWrapped = doc.splitTextToSize(upiId, qrColW);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.1); doc.setTextColor(...MUTED);
      doc.text(upiWrapped, qrColX, cy + qrSize + 6.7);
      cellText(`${curSym} ${fmtAmt(upiPayAmt)}`, qrColX, cy + qrSize + 7.0 + upiWrapped.length * 2.8, { bold: true, size: 6.6, color: INK });

      const qEnd = cy + qrSize + 7.5 + upiWrapped.length * 2.8;
      cy = Math.max(bY, qEnd) + 1.5;
      setStroke(0.28);
      return cy;
    }

    if (hasBank) {
      const bankHeading = tallyHeading ? "Company's Bank Details" : (getLabel(ps, 'bankDetails') || 'BANK DETAILS');
      cellText(bankHeading, x, cy + 3.2, { bold: true, size: 7.4, color: accentRgb });
      cy += 4.3;
      if (showAccountLabel && acct.label) {
        cellText(`Pay via: ${acct.label}`, x, cy + 2.8, { italic: true, size: 6.8, color: MUTED });
        cy += 3.5;
      }
      const bankLines = [
        ['A/C Name', acct.accountHolderName || profile.businessName],
        ['Bank Name', acct.bankName || profile.bankName],
        ['A/c No.', `${acct.accountNumber || profile.accountNumber || ''}${acct.accountType ? ` (${acct.accountType.toUpperCase()})` : ''}`],
        ['IFSC', [acct.branch, acct.ifsc || profile.ifsc].filter(Boolean).join(' & ')],
        ['SWIFT', acct.swift || profile.swift],
      ].filter(([, v]) => v);
      bankLines.forEach(([k, v]) => {
        const wrapped = doc.splitTextToSize(`${k}: ${v}`, maxW);
        doc.setFont(fontFam, 'normal'); doc.setFontSize(7.1); doc.setTextColor(...INK);
        doc.text(wrapped, x, cy + 2.8);
        cy += wrapped.length * 3.3;
      });
      cy += 1.5;
    }
    if (hasQr) {
      const qrSize = 13.5;
      const textX = x + qrSize + 2.5;
      const textMaxW = Math.max(20, maxW - qrSize - 3);
      doc.addImage(qrDataUrl, 'PNG', x, cy, qrSize, qrSize);
      cellText('Scan to Pay (UPI)', textX, cy + 4.0, { bold: true, size: 6.8, color: INK });
      const upiLines = doc.splitTextToSize(upiId, textMaxW);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.5); doc.setTextColor(...MUTED);
      doc.text(upiLines, textX, cy + 7.5);
      cellText(`${curSym} ${fmtAmt(upiPayAmt)}`, textX, cy + 7.7 + upiLines.length * 3.0, { bold: true, size: 7.0, color: INK });
      cy += Math.max(qrSize, 8.2 + upiLines.length * 3.0) + 2;
    }
    setStroke(0.28);
    return cy;
  };

  const drawSignatureStack = (rightX, topY, align = 'right') => {
    if (!showSignature || ps.signatureShow === false) return topY;
    const isRight = align === 'right';
    const ax = rightX;
    let cy = topY + 3.0;

    const authDateText = formatLongDate(details?.invoiceDate);
    const sigTitleText = ps.signatureName || 'Authorised Signatory';
    const signerEntity = profile.businessName || '';
    const stampIst = formatStampIst();
    const locStr = [profile.state, profile.country || 'India'].filter(Boolean).join(', ');

    const sigImg = profile?.signature || ps.signatureImage;
    if (sigImg && String(sigImg).startsWith('data:image/')) {
      try {
        const fit = fitImageBox(sigImg, 26, 8.5);
        const imgX = isRight ? ax - fit.w : ax;
        doc.addImage(sigImg, fit.fmt, imgX, cy, fit.w, fit.h);
        cy += fit.h + 1.5;
      } catch { cy += 2.0; }
    }

    cellText(sigTitleText, ax, cy, { bold: true, size: 8.2, align, color: INK });
    cy += 3.8;

    cellText(`Digitally authorised on ${authDateText}`, ax, cy, { size: 6.8, align, color: MUTED });
    cy += 3.8;

    cellText(`Digitally signed by: ${signerEntity}`, ax, cy, { bold: true, size: 6.5, align, color: INK });
    cy += 3.3;

    cellText(`Date: ${stampIst}`, ax, cy, { size: 6.3, align, color: MUTED });
    cy += 3.3;

    cellText(`Location: ${locStr}`, ax, cy, { size: 6.3, align, color: MUTED });
    cy += 4.0;

    const badgeText = 'PDF signature verification details';
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(7.1);
    const textW = doc.getTextWidth(badgeText);
    const ringR = 1.65;
    const gap = 2.4;
    const blockW = ringR * 2 + gap + textW;
    const startX = isRight ? (ax - blockW) : ax;
    const circleCenterX = startX + ringR;
    const circleCenterY = cy - 1.1;

    doc.setDrawColor(22, 163, 74);
    doc.setLineWidth(0.32);
    doc.circle(circleCenterX, circleCenterY, ringR, 'S');
    doc.line(circleCenterX - 0.75, circleCenterY - 0.05, circleCenterX - 0.15, circleCenterY + 0.65);
    doc.line(circleCenterX - 0.15, circleCenterY + 0.65, circleCenterX + 0.85, circleCenterY - 0.65);

    cellText(badgeText, startX + ringR * 2 + gap, cy, { bold: true, size: 7.1, align: 'left', color: [21, 128, 61] });
    cy += 3.5;

    resetWhiteFill();
    setStroke(0.28);
    return cy;
  };

  const drawHsnSummary = (startY) => {
    if (invoiceOptions.hideHsnSummary === true || !showHSN || !showGST || !isIndia || isDeliveryChallan) return startY;
    const map = {};
    validItems.forEach((it) => {
      const hsn = String(it.hsn || '-');
      const rate = Number(it.taxPercent) || 0;
      const qty = Number(it.quantity) || 0;
      const line = qty * (Number(it.rate) || 0);
      const taxable = totals.taxInclusive ? line / (1 + rate / 100) : line;
      const tax = totals.taxInclusive ? line - taxable : (taxable * rate) / 100;
      const key = `${hsn}|${rate}`;
      if (!map[key]) map[key] = { hsn, rate, taxable: 0, tax: 0 };
      map[key].taxable += taxable;
      map[key].tax += tax;
    });
    const rows = Object.values(map);
    if (!rows.length) return startY;

    let yy = startY;
    const colW = isInterstate
      ? [boxW * 0.22, boxW * 0.22, boxW * 0.14, boxW * 0.20, boxW * 0.22]
      : [boxW * 0.18, boxW * 0.18, boxW * 0.10, boxW * 0.14, boxW * 0.10, boxW * 0.14, boxW * 0.16];
    const headers = isInterstate
      ? ['HSN/SAC', 'Taxable Value', 'IGST %', 'IGST Amt', 'Total Tax']
      : ['HSN/SAC', 'Taxable Value', 'CGST %', 'CGST Amt', 'SGST %', 'SGST Amt', 'Total Tax'];
    const rh = 5.6;

    setStroke(0.28);
    doc.setFillColor(...thFillRgb);
    doc.rect(marginX, yy, boxW, rh, 'FD');
    let x = marginX;
    headers.forEach((h, i) => {
      if (i > 0) doc.line(x, yy, x, yy + rh);
      cellText(h, x + 1.5, yy + 3.9, { bold: true, size: 6.4, color: accentRgb });
      x += colW[i];
    });
    yy += rh;
    resetWhiteFill();
    const body0 = yy;
    rows.forEach((r) => {
      setStroke(0.24);
      doc.rect(marginX, yy, boxW, rh, 'S');
      const vals = isInterstate
        ? [r.hsn, fmtAmt(r.taxable), `${r.rate}%`, fmtAmt(r.tax), fmtAmt(r.tax)]
        : [r.hsn, fmtAmt(r.taxable), `${r.rate / 2}%`, fmtAmt(r.tax / 2), `${r.rate / 2}%`, fmtAmt(r.tax / 2), fmtAmt(r.tax)];
      x = marginX;
      vals.forEach((v, i) => {
        if (i > 0) doc.line(x, yy, x, yy + rh);
        cellText(v, x + 1.5, yy + 3.9, { size: 6.4, color: INK });
        x += colW[i];
      });
      yy += rh;
    });
    setStroke(0.28);
    doc.rect(marginX, body0 - rh, boxW, yy - (body0 - rh), 'S');
    return yy;
  };

  let y = marginTop;

  if (style === 'saidurga' || style === 'boxed') {
    const isBoxed = style === 'boxed';
    const outerTop = y;
    resetWhiteFill();
    setStroke(0.35);

    const hasTopLogo = !!(showLogo && profile.logo && String(profile.logo).startsWith('data:image/'));
    const topLogoFit = hasTopLogo ? fitImageBox(profile.logo, 16, 11) : null;
    const bannerH = hasTopLogo ? Math.max(13.5, topLogoFit.h + 5.0) : 13.0;
    doc.rect(marginX, y, boxW, bannerH, 'S');

    let by = y + 5.8;
    if (hasTopLogo && topLogoFit) {
      try {
        doc.addImage(profile.logo, topLogoFit.fmt, marginX + 3, y + (bannerH - topLogoFit.h) / 2, topLogoFit.w, topLogoFit.h);
      } catch { /* skip */ }
    }
    const bannerTextCenterX = hasTopLogo && topLogoFit
      ? Math.max(pageW / 2, marginX + 5 + topLogoFit.w + (boxW - topLogoFit.w - 8) / 2)
      : pageW / 2;
    if (showBusinessName) {
      cellText(profile.businessName || 'Your Business', bannerTextCenterX, by, {
        bold: true,
        size: isBoxed ? 13.5 : 13.2,
        color: accentRgb,
        align: 'center',
      });
      by += 4.8;
    }
    cellText(docTitle, bannerTextCenterX, by, { bold: true, size: 9.0, color: NAVY, align: 'center' });
    y += bannerH;

    const metaStart = y;
    const splitX = marginX + boxW * 0.55;
    const rightMetaW = marginX + boxW - splitX;

    const sellerLines = [];
    if (showBusinessName) {
      sellerLines.push({
        text: isBoxed ? (profile.businessName || '') : (`M/s ${profile.businessName || ''}`),
        bold: true,
        size: isBoxed ? 9.5 : 8.8,
        color: accentRgb,
      });
    }
    if (showBusinessAddress) {
      const addr = [profile.address, [profile.city, profile.state, profile.pin].filter(Boolean).join(', ')].filter(Boolean).join(', ');
      if (addr) doc.splitTextToSize(addr, splitX - marginX - 5).forEach(t => sellerLines.push({ text: t, size: 7.2 }));
    }
    if (showGSTIN && profile.gstin) sellerLines.push({ text: `GSTIN: ${profile.gstin}`, bold: true, size: 7.2 });
    if (showState && profile.state) sellerLines.push({ text: `State: ${stateWithCode(profile.state, profile.gstin)}`, size: 7.1 });
    if (profile.pan && isIndia) sellerLines.push({ text: `PAN: ${profile.pan}`, size: 7.1 });
    if (showBusinessPhone && profile.phone) sellerLines.push({ text: `Mobile: ${profile.phone}`, size: 7.1 });
    if (showBusinessEmail && profile.email) sellerLines.push({ text: `E-Mail: ${profile.email}`, size: 7.1 });
    const leftTopH = sellerLines.length * 3.4 + 4;

    const metaRows = [];
    if (showInvoiceNumber && details.invoiceNumber) metaRows.push([`${typeConfig?.label || 'Invoice'} No`, displayDocNumber]);
    if (showInvoiceDate && details.invoiceDate) metaRows.push(['Invoice Date', shortDate(details.invoiceDate)]);
    if (showDueDate && details.dueDate) metaRows.push(['Due Date', shortDate(details.dueDate)]);
    const woNo = details.workOrderNo || details.workOrderNumber || details.buyerOrderNo || details.woNumber || '';
    if (woNo) metaRows.push(['Order No', woNo]);
    const pFrom = details.periodStart || details.periodFrom || details.billPeriodFrom || '';
    const pTo = details.periodEnd || details.periodTo || details.billPeriodTo || '';
    if (pFrom || pTo) metaRows.push(['Bill Period', `${pFrom || '—'} to ${pTo || '—'}`]);
    if (invoiceType === 'credit-note' && details.originalInvoiceRef) metaRows.push(['Against Invoice', details.originalInvoiceRef]);
    if (isIndia && showGST && (invoiceType === 'tax-invoice' || invoiceType === 'credit-note')) {
      metaRows.push(['Reverse Charge', invoiceOptions.reverseCharge ? 'Yes' : 'No']);
    }

    const metaRowH = 5.4;
    const rightTopH = Math.max(metaRows.length * metaRowH, 12);
    const topBandH = Math.max(leftTopH, rightTopH);

    setStroke(0.28);
    doc.rect(marginX, metaStart, splitX - marginX, topBandH, 'S');
    doc.rect(splitX, metaStart, rightMetaW, topBandH, 'S');

    let sy = metaStart + 3.8;
    sellerLines.forEach(sl => {
      cellText(sl.text, marginX + 2.5, sy, { bold: sl.bold, size: sl.size, color: sl.color || INK });
      sy += 3.4;
    });

    const actualMetaStep = topBandH / Math.max(metaRows.length, 1);
    metaRows.forEach(([k, v], i) => {
      const ry = metaStart + i * actualMetaStep;
      if (i > 0) { setStroke(0.24); doc.line(splitX, ry, marginX + boxW, ry); }
      cellText(`${k}:`, splitX + 2, ry + actualMetaStep * 0.68, { bold: true, size: 7.0, color: INK });
      const valWrapped = doc.splitTextToSize(String(v || ''), rightMetaW * 0.56);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.2); doc.setTextColor(...INK);
      doc.text(valWrapped, marginX + boxW - 2, ry + actualMetaStep * 0.68, { align: 'right' });
    });
    y = metaStart + topBandH;

    const partyStart = y;

    const leftPartyEntries = [];
    leftPartyEntries.push({ text: isBoxed ? 'Billing To:' : (getLabel(ps, 'billTo') || 'BILL TO'), bold: true, size: 7.3, color: accentRgb });
    leftPartyEntries.push({ text: client.name || 'Client Name', bold: true, size: 8.5, color: INK });
    if (showClientAddress && resolvedClientAddr.address) {
      doc.splitTextToSize(resolvedClientAddr.address, splitX - marginX - 5).forEach(t => leftPartyEntries.push({ text: t, size: 7.2 }));
    }
    if (resolvedClientAddr.city || resolvedClientAddr.pin) {
      leftPartyEntries.push({ text: [resolvedClientAddr.city, resolvedClientAddr.pin].filter(Boolean).join(' - '), size: 7.2 });
    }
    if (showState && client.state) leftPartyEntries.push({ text: `State: ${stateWithCode(client.state, client.gstin)}`, size: 7.1 });
    if (showGSTIN && client.gstin) leftPartyEntries.push({ text: `GSTIN: ${client.gstin}`, bold: true, size: 7.1 });
    if (showClientPhone && client.phone) leftPartyEntries.push({ text: `Ph: ${client.phone}`, size: 7.0 });
    if (showClientEmail && client.email) leftPartyEntries.push({ text: `E-Mail: ${client.email}`, size: 7.0 });

    const rightPartyEntries = [];
    rightPartyEntries.push({ text: isBoxed ? 'Shipping To:' : (getLabel(ps, 'shipTo') || 'SHIP TO'), bold: true, size: 7.3, color: accentRgb });
    if (shipTo && (shipTo.name || shipTo.address)) {
      rightPartyEntries.push({ text: shipTo.name || client.name || '', bold: true, size: 8.2 });
      if (shipTo.address) {
        doc.splitTextToSize(String(shipTo.address), rightMetaW - 5).forEach(t => rightPartyEntries.push({ text: t, size: 7.2 }));
      }
      if (shipTo.city || shipTo.pin) rightPartyEntries.push({ text: [shipTo.city, shipTo.pin].filter(Boolean).join(' - '), size: 7.2 });
      if (shipTo.state) rightPartyEntries.push({ text: `State: ${stateWithCode(shipTo.state, '')}`, size: 7.1 });
    } else {
      rightPartyEntries.push({ text: 'Same as billing address', size: 7.3, color: MUTED });
    }
    if (showPlaceOfSupply && (details.placeOfSupply || client.state)) {
      rightPartyEntries.push({ text: `Place of Supply: ${stateWithCode(details.placeOfSupply || client.state, client.gstin)}`, bold: true, size: 7.1 });
    }

    const partyBodyH = Math.max(leftPartyEntries.length * 3.3 + 4, rightPartyEntries.length * 3.3 + 4, 18);
    setStroke(0.28);
    doc.rect(marginX, partyStart, splitX - marginX, partyBodyH, 'S');
    doc.rect(splitX, partyStart, rightMetaW, partyBodyH, 'S');

    let py = partyStart + 3.8, qy = partyStart + 3.8;
    leftPartyEntries.forEach(en => {
      cellText(en.text, marginX + 2.5, py, { bold: en.bold, size: en.size, color: en.color || INK });
      py += 3.3;
    });
    rightPartyEntries.forEach(en => {
      cellText(en.text, splitX + 2.5, qy, { bold: en.bold, size: en.size, color: en.color || INK });
      qy += 3.3;
    });
    y = partyStart + partyBodyH;

    if (details.workDetails && String(details.workDetails).trim()) {
      const wdLines = wrapCellText(`Work Details: ${details.workDetails}`, boxW - 5, { size: 7.3 });
      const wdH = Math.max(6.2, wdLines.length * 3.3 + 2.2);
      setStroke(0.28);
      doc.rect(marginX, y, boxW, wdH, 'S');
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.3); doc.setTextColor(...INK);
      doc.text(wdLines, marginX + 2.5, y + 4.1);
      y += wdH;
    }

    const cols = [{ key: 'sno', label: isBoxed ? 'SI' : '#', w: 9, align: 'center' }, { key: 'desc', label: isBoxed ? 'Description' : 'Description of Goods / Services', w: isBoxed ? 72 : 52, align: 'left' }];
    if (showHSN) cols.push({ key: 'hsn', label: 'HSN/SAC', w: 18, align: 'center' });
    if (isBoxed && showItemQty && showItemUnit) cols.push({ key: 'unit', label: 'UNIT', w: 14, align: 'center' });
    if (showItemQty) cols.push({ key: 'qty', label: isBoxed ? 'QTY' : 'Qty', w: 15, align: isBoxed ? 'center' : 'right' });
    if (showRateColumn) cols.push({ key: 'rate', label: 'Rate', w: 18, align: 'right' });
    if (!isBoxed && showAmountCol) cols.push({ key: 'taxable', label: 'Taxable', w: 20, align: 'right' });
    if (!isBoxed && showGST && showAmountCol) {
      if (isInterstate) {
        cols.push({ key: 'igstPct', label: 'IGST%', w: 12, align: 'center' });
        cols.push({ key: 'igstAmt', label: 'IGST Amt', w: 18, align: 'right' });
      } else {
        cols.push({ key: 'cgstPct', label: 'CGST%', w: 11, align: 'center' });
        cols.push({ key: 'cgstAmt', label: 'CGST', w: 15, align: 'right' });
        cols.push({ key: 'sgstPct', label: 'SGST%', w: 11, align: 'center' });
        cols.push({ key: 'sgstAmt', label: 'SGST', w: 15, align: 'right' });
      }
    }
    if (showAmountCol) cols.push({ key: 'amt', label: 'Amount', w: 22, align: 'right' });
    const sumW = cols.reduce((s, c) => s + c.w, 0);
    cols.forEach(c => { c.w = (c.w / sumW) * boxW; });

    const hH = 6.6;
    doc.setFillColor(...thFillRgb);
    doc.rect(marginX, y, boxW, hH, 'FD');
    setStroke(0.28);
    let cx = marginX;
    cols.forEach((c, i) => {
      if (i > 0) doc.line(cx, y, cx, y + hH);
      const tx = c.align === 'right' ? cx + c.w - 1.5 : (c.align === 'center' ? cx + c.w / 2 : cx + 1.5);
      cellText(c.label, tx, y + 4.4, { bold: true, size: 6.8, color: accentRgb, align: c.align });
      cx += c.w;
    });
    y += hH;
    resetWhiteFill();
    const tblStart = y;

    validItems.forEach((it, idx) => {
      const qty = Number(it.quantity) || 0;
      const rate = Number(it.rate) || 0;
      const taxRate = Number(it.taxPercent) || 0;
      const line = qty * rate;
      const taxable = totals.taxInclusive && showGST ? line / (1 + taxRate / 100) : line;
      const taxAmt = totals.taxInclusive && showGST ? line - taxable : (taxable * taxRate) / 100;
      const lineTot = isBoxed ? taxable : (taxable + (showGST ? taxAmt : 0));
      const dCol = cols.find(c => c.key === 'desc');
      const full = it.description ? `${it.name || ''}\n${it.description}` : String(it.name || '');
      const dLines = wrapCellText(full, dCol.w - 3, { size: 7.2 });
      const rH = Math.max(6.2, dLines.length * 3.2 + 2.2);

      const map = {
        sno: String(idx + 1),
        desc: dLines,
        hsn: String(it.hsn || ''),
        unit: String(it.unit || ''),
        qty: isBoxed ? String(qty) : `${qty}${showItemUnit && it.unit ? ` ${it.unit}` : ''}`,
        rate: fmtAmt(rate),
        taxable: fmtAmt(taxable),
        igstPct: `${taxRate}%`,
        igstAmt: fmtAmt(taxAmt),
        cgstPct: `${taxRate / 2}%`,
        cgstAmt: fmtAmt(taxAmt / 2),
        sgstPct: `${taxRate / 2}%`,
        sgstAmt: fmtAmt(taxAmt / 2),
        amt: fmtAmt(lineTot),
      };
      let x0 = marginX;
      cols.forEach(c => {
        const tx = c.align === 'right' ? x0 + c.w - 1.5 : (c.align === 'center' ? x0 + c.w / 2 : x0 + 1.5);
        cellText(map[c.key] ?? '', tx, y + 4.0, { bold: c.key === 'amt', size: 7.2, align: c.align, color: INK });
        x0 += c.w;
      });
      setStroke(0.24);
      doc.line(marginX, y + rH, marginX + boxW, y + rH);
      y += rH;
    });

    if (isBoxed && validItems.length < 3) {
      const fillCount = Math.min(2, 3 - validItems.length);
      for (let f = 0; f < fillCount; f++) {
        setStroke(0.22);
        doc.line(marginX, y + 5.8, marginX + boxW, y + 5.8);
        y += 5.8;
      }
    }

    setStroke(0.28);
    doc.rect(marginX, tblStart, boxW, y - tblStart, 'S');
    let vx = marginX;
    cols.forEach((c, i) => { if (i > 0) doc.line(vx, tblStart, vx, y); vx += c.w; });

    let sdOuterTop = outerTop;
    const sdPageLimit = pageH - Math.max(18, marginBottom + 12);

    if (!isDeliveryChallan) {
      const tRows = [];
      if (showSubtotal) tRows.push([isBoxed ? 'Subtotal' : 'Taxable Value', `${curSym} ${fmtAmt(subTotal)}`, false]);
      if (totalDiscount > 0) tRows.push(['Discount', `- ${curSym} ${fmtAmt(totalDiscount)}`, false]);
      taxRowsList.forEach(([k, v]) => tRows.push([k, k === 'Round Off' ? v : `${curSym} ${v}`, false]));
      if (showAmountCol) tRows.push([invoiceType === 'credit-note' ? 'Credit Amount' : 'Grand Total', `${curSym} ${fmtAmt(grandTotal)}`, true]);
      if (tdsAmount > 0) tRows.push([`Less: TDS (${invoiceOptions.tdsSection || ''}) · Net Recv.`, `${curSym} ${fmtAmt(netReceivable)}`, false]);

      const wordsLines = showAmountWords ? wrapCellText(wordsOf(grandTotal), splitX - marginX - 5, { italic: true, size: 7.4 }) : [];
      const totH = Math.max((showAmountWords ? wordsLines.length * 3.4 + 8 : 8), tRows.length * 5.8, 15);
      // Executive keep-together: close outer border and start fresh page if totals box would clip
      if (y + totH + 14 > sdPageLimit) {
        setStroke(0.35);
        doc.rect(marginX, sdOuterTop, boxW, y - sdOuterTop, 'S');
        doc.addPage();
        y = Math.max(12, marginTop + 8);
        sdOuterTop = y;
      }
      const totStart = y;
      setStroke(0.28);
      doc.rect(marginX, totStart, splitX - marginX, totH, 'S');
      doc.rect(splitX, totStart, rightMetaW, totH, 'S');

      if (showAmountWords) {
        cellText('AMOUNT IN WORDS:', marginX + 2.5, totStart + 3.9, { bold: true, size: 7.0, color: accentRgb });
        cellText(wordsLines, marginX + 2.5, totStart + 7.5, { italic: true, size: 7.4, color: INK });
      }
      const step = totH / Math.max(tRows.length, 1);
      tRows.forEach(([k, v, bold], idx) => {
        const ry = totStart + idx * step;
        if (idx > 0) { setStroke(0.24); doc.line(splitX, ry, marginX + boxW, ry); }
        if (bold) {
          setStroke(0.28);
          doc.line(splitX, ry, marginX + boxW, ry);
        }
        cellText(k, splitX + 2, ry + step * 0.66, { bold, size: bold ? 8.1 : 7.2, color: bold ? accentRgb : INK });
        cellText(v, marginX + boxW - 2, ry + step * 0.66, { bold, size: bold ? 8.1 : 7.2, align: 'right', color: bold ? accentRgb : INK });
      });
      y = totStart + totH;
    }

    y = drawHsnSummary(y);

    // Estimate footer block height so Bank/UPI/Terms/Signature never split across page break
    const estTermsText = showTerms ? stripHtml(customTerms) : '';
    const estNotesText = showNotes ? stripHtml(customNotes) : '';
    const estTermsLines = estTermsText ? doc.splitTextToSize(estTermsText, splitX - marginX - 5) : [];
    const estNotesLines = estNotesText ? doc.splitTextToSize(estNotesText, splitX - marginX - 5) : [];
    const estFootH = Math.max(38, (estTermsLines.length * 3.0 + (estTermsLines.length ? 8 : 0)) + (estNotesLines.length * 3.0 + (estNotesLines.length ? 7 : 0)) + (showDeclaration && isIndia ? 14 : 0));
    if (y + estFootH > sdPageLimit) {
      setStroke(0.35);
      doc.rect(marginX, sdOuterTop, boxW, y - sdOuterTop, 'S');
      doc.addPage();
      y = Math.max(12, marginTop + 8);
      sdOuterTop = y;
    }

    const fStart = y;

    const termsText = estTermsText;
    const notesText = estNotesText;
    const termsLines = estTermsLines;
    const notesLines = estNotesLines;

    let ly = fStart + 3.8;
    if (termsLines.length) {
      cellText(getLabel(ps, 'terms') || 'TERMS & CONDITIONS:', marginX + 2.5, ly, { bold: true, size: 7.1, color: accentRgb });
      ly += 3.5;
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.6); doc.setTextColor(...MUTED);
      doc.text(termsLines, marginX + 2.5, ly);
      ly += termsLines.length * 3.0 + 2.5;
    }
    if (notesLines.length) {
      cellText(getLabel(ps, 'notes') || 'NOTES:', marginX + 2.5, ly, { bold: true, size: 7.1, color: accentRgb });
      ly += 3.5;
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.6); doc.setTextColor(...MUTED);
      doc.text(notesLines, marginX + 2.5, ly);
      ly += notesLines.length * 3.0 + 2.5;
    }
    if (showDeclaration && isIndia) {
      cellText('Declaration:', marginX + 2.5, ly, { bold: true, size: 7.0, color: INK });
      ly += 3.2;
      const declLines = doc.splitTextToSize('Certified that the particulars given above are true and correct and the amount indicated represents the price actually charged.', splitX - marginX - 5);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.4); doc.setTextColor(...MUTED);
      doc.text(declLines, marginX + 2.5, ly);
      ly += declLines.length * 3.0 + 3.0;
    }

    let ry = fStart + 1.5;
    ry = drawBankAndQr(splitX + 2.5, ry, rightMetaW - 5, false);
    ry = drawSignatureStack(marginX + boxW - 2.5, ry + 1, 'right');

    if (showCustomerSeal) {
      ly = Math.max(ly + 3, ry - 7);
      cellText("Customer's Seal and Signature", marginX + 2.5, ly, { bold: true, size: 7.0, color: MUTED });
      ly += 4;
    }

    const fH = Math.max(ly - fStart + 2, ry - fStart + 2, 32);
    setStroke(0.28);
    doc.rect(marginX, fStart, splitX - marginX, fH, 'S');
    doc.rect(splitX, fStart, rightMetaW, fH, 'S');
    const contentBottom = fStart + fH;
    setStroke(0.35);
    doc.rect(marginX, sdOuterTop, boxW, contentBottom - sdOuterTop, 'S');
    y = contentBottom;
  } else if (style === 'tally') {
    // Tally layout with dynamic logo box height & safe text clearance so logo never stretches or overlaps
    resetWhiteFill();
    setStroke(0.35);
    cellText(docTitle, pageW / 2, y + 4.2, { bold: true, size: 11.2, color: accentRgb, align: 'center' });
    y += 6.5;
    const outerTop = y;
    const midX = marginX + boxW * 0.50;
    const halfRightW = boxW * 0.25;

    const hasTallyLogo = !!(showLogo && profile.logo && String(profile.logo).startsWith('data:image/'));
    const tallyLogoFit = hasTallyLogo ? fitImageBox(profile.logo, 16, 10) : null;
    const sellerTextWrapW = hasTallyLogo && tallyLogoFit ? (boxW * 0.50 - 7 - tallyLogoFit.w) : (boxW * 0.46);
    const sellerTextX = hasTallyLogo && tallyLogoFit ? (marginX + 3.5 + tallyLogoFit.w) : (marginX + 2.5);

    const sellerItems = [];
    if (showBusinessName) sellerItems.push({ text: profile.businessName || 'Your Business', bold: true, size: 9.0, color: accentRgb });
    if (showBusinessAddress && profile.address) {
      doc.splitTextToSize([profile.address, [profile.city, profile.pin].filter(Boolean).join(' - ')].filter(Boolean).join('\n'), sellerTextWrapW)
        .forEach(t => sellerItems.push({ text: t, size: 7.1 }));
    }
    if (showGSTIN && profile.gstin) sellerItems.push({ text: `GSTIN/UIN: ${profile.gstin}`, bold: true, size: 7.1 });
    if (showState && profile.state) sellerItems.push({ text: `State Name : ${stateWithCode(profile.state, profile.gstin)}`, size: 7.0 });
    const contactLine = [
      showBusinessPhone && profile.phone ? `Mobile: ${profile.phone}` : '',
      profile.pan && isIndia ? `PAN: ${profile.pan}` : '',
    ].filter(Boolean).join(' | ');
    if (contactLine) sellerItems.push({ text: contactLine, size: 7.0 });
    if (showBusinessEmail && profile.email) sellerItems.push({ text: `E-Mail : ${profile.email}`, size: 7.0 });

    const pFrom = details.periodStart || details.periodFrom || details.billPeriodFrom || '';
    const pTo = details.periodEnd || details.periodTo || details.billPeriodTo || '';
    const servicePeriodText = (pFrom || pTo)
      ? `${pFrom ? shortDate(pFrom) : '—'} to ${pTo ? shortDate(pTo) : '—'}`
      : '';

    const woNo = details.workOrderNo || details.workOrderNumber || details.buyerOrderNo || details.woNumber || '';
    const delivNote = details.deliveryNote || '';
    const delivNoteDate = details.deliveryNoteDate ? shortDate(details.deliveryNoteDate) : '';

    const topRightRows = [
      ['Invoice No.', displayDocNumber, 'Invoice Date', shortDate(details.invoiceDate)],
      ['Service Period', servicePeriodText, "Buyer's Order No.", woNo],
      ['Delivery Note', delivNote, 'Delivery Note Date', delivNoteDate],
      ['Due Date', showDueDate && details.dueDate ? shortDate(details.dueDate) : '', 'Reverse Charge', (isIndia && showGST && (invoiceType === 'tax-invoice' || invoiceType === 'credit-note')) ? (invoiceOptions.reverseCharge ? 'Yes' : 'No') : ''],
    ];

    const sellerTextHeight = sellerItems.length * 3.4 + 4;
    const tallyLogoHeight = tallyLogoFit ? (tallyLogoFit.h + 4) : 0;
    const headerH = Math.max(sellerTextHeight, tallyLogoHeight, 4 * 7.4);
    const cellH = headerH / 4;
    setStroke(0.28);
    doc.rect(marginX, outerTop, boxW * 0.50, headerH, 'S');

    if (hasTallyLogo && tallyLogoFit) {
      try {
        doc.addImage(profile.logo, tallyLogoFit.fmt, marginX + 2.5, outerTop + 2.2, tallyLogoFit.w, tallyLogoFit.h);
      } catch { /* skip */ }
    }

    let ly = outerTop + 3.8;
    sellerItems.forEach(it => {
      cellText(it.text, sellerTextX, ly, { bold: it.bold, size: it.size, color: it.color || INK });
      ly += 3.3;
    });

    for (let r = 0; r < 4; r++) {
      const ry = outerTop + r * cellH;
      const [k1, v1, k2, v2] = topRightRows[r];
      setStroke(0.26);
      doc.rect(midX, ry, halfRightW, cellH, 'S');
      doc.rect(midX + halfRightW, ry, halfRightW, cellH, 'S');
      cellText(k1, midX + 1.5, ry + 2.8, { size: 6.2, color: MUTED });
      cellText(String(v1 || ''), midX + 1.5, ry + Math.min(6.0, cellH - 1.5), { bold: r === 0, size: 7.0, color: INK });
      cellText(k2, midX + halfRightW + 1.5, ry + 2.8, { size: 6.2, color: MUTED });
      cellText(String(v2 || ''), midX + halfRightW + 1.5, ry + Math.min(6.0, cellH - 1.5), { bold: r === 0, size: 7.0, color: INK });
    }
    y = outerTop + headerH;

    // Buyer (Bill to) & Consignee (Ship to) in clean double-box layout
    const bStart = y;
    const buyerLines = [];
    buyerLines.push({ text: 'Buyer (Bill to)', bold: true, size: 7.4, color: accentRgb });
    buyerLines.push({ text: client.name || 'Client Name', bold: true, size: 8.5, color: INK });
    if (showClientAddress && resolvedClientAddr.address) {
      doc.splitTextToSize(resolvedClientAddr.address, boxW * 0.46)
        .forEach(t => buyerLines.push({ text: t, size: 7.1 }));
    }
    if (resolvedClientAddr.city || resolvedClientAddr.pin) {
      buyerLines.push({ text: [resolvedClientAddr.city, resolvedClientAddr.pin].filter(Boolean).join(' - '), size: 7.1 });
    }
    if (showGSTIN && client.gstin) buyerLines.push({ text: `GSTIN/UIN : ${client.gstin}`, bold: true, size: 7.1 });
    if (showState && client.state) buyerLines.push({ text: `State Name : ${stateWithCode(client.state, client.gstin)}`, size: 7.1 });
    if (showClientPhone && client.phone) buyerLines.push({ text: `Ph: ${client.phone}`, size: 7.0 });
    if (showClientEmail && client.email) buyerLines.push({ text: `E-Mail : ${client.email}`, size: 7.0 });

    const consigneeLines = [];
    consigneeLines.push({ text: 'Consignee (Ship to)', bold: true, size: 7.4, color: accentRgb });
    if (shipTo && (shipTo.name || shipTo.address)) {
      consigneeLines.push({ text: shipTo.name || client.name || '', bold: true, size: 8.2, color: INK });
      if (shipTo.address) {
        doc.splitTextToSize([shipTo.address, [shipTo.city, shipTo.pin].filter(Boolean).join(' - ')].filter(Boolean).join(', '), boxW * 0.46)
          .forEach(t => consigneeLines.push({ text: t, size: 7.0 }));
      }
      if (shipTo.state) consigneeLines.push({ text: `State Name : ${stateWithCode(shipTo.state, '')}`, size: 7.0 });
    } else {
      consigneeLines.push({ text: client.name || 'Client Name', bold: true, size: 8.0, color: INK });
      consigneeLines.push({ text: 'Same as Buyer (Bill to)', size: 7.0, color: MUTED });
    }
    if (showPlaceOfSupply && (details.placeOfSupply || client.state)) {
      consigneeLines.push({ text: `Place of Supply : ${stateWithCode(details.placeOfSupply || client.state, client.gstin)}`, bold: true, size: 7.0 });
    }
    const siteVal = client.site || details.site || '';
    if (siteVal) {
      consigneeLines.push({ text: `Site : ${siteVal}`, size: 7.0, color: INK });
    }

    const buyerH = Math.max(buyerLines.length * 3.4 + 5, consigneeLines.length * 3.4 + 5, 22);
    setStroke(0.28);
    doc.rect(marginX, bStart, boxW * 0.50, buyerH, 'S');
    doc.rect(midX, bStart, boxW * 0.50, buyerH, 'S');

    let by = bStart + 3.8;
    buyerLines.forEach(bl => {
      cellText(bl.text, marginX + 2.5, by, { bold: bl.bold, size: bl.size, color: bl.color || INK });
      by += 3.4;
    });

    let cyRight = bStart + 3.8;
    consigneeLines.forEach(cl => {
      cellText(cl.text, midX + 2.5, cyRight, { bold: cl.bold, size: cl.size, color: cl.color || INK });
      cyRight += 3.4;
    });
    y = bStart + buyerH;

    if (details.workDetails) {
      const wdLines = wrapCellText(`Work Details: ${details.workDetails}`, boxW - 5, { bold: true, size: 7.3 });
      const wdH = Math.max(6.2, wdLines.length * 3.3 + 2.2);
      setStroke(0.28);
      doc.rect(marginX, y, boxW, wdH, 'S');
      cellText(wdLines, marginX + 2.5, y + 4.1, { bold: true, size: 7.3, color: INK });
      y += wdH;
    }

    const cols = [
      { key: 'sno', label: 'Sl No.', w: 12, align: 'center' },
      { key: 'desc', label: `Description of ${isDeliveryChallan ? 'Goods' : 'Services / Goods'}`, w: 74, align: 'left' },
    ];
    if (showHSN) cols.push({ key: 'hsn', label: 'HSN/SAC', w: 22, align: 'center' });
    if (showItemQty) cols.push({ key: 'qty', label: 'Quantity', w: 22, align: 'right' });
    if (showRateColumn) cols.push({ key: 'rate', label: 'Rate', w: 24, align: 'right' });
    if (showAmountCol) cols.push({ key: 'amt', label: 'Amount', w: 28, align: 'right' });
    const sumW = cols.reduce((s, c) => s + c.w, 0);
    cols.forEach(c => { c.w = (c.w / sumW) * boxW; });

    const hH = 6.8;
    doc.setFillColor(...thFillRgb);
    doc.rect(marginX, y, boxW, hH, 'FD');
    setStroke(0.28);
    let cx = marginX;
    cols.forEach((c, i) => {
      if (i) doc.line(cx, y, cx, y + hH);
      const tx = c.align === 'right' ? cx + c.w - 1.5 : (c.align === 'center' ? cx + c.w / 2 : cx + 1.5);
      cellText(c.label, tx, y + 4.6, { bold: true, size: 7.0, color: accentRgb, align: c.align });
      cx += c.w;
    });
    y += hH;
    resetWhiteFill();
    const bodyStart = y;

    // No horizontal line between individual item rows
    validItems.forEach((it, idx) => {
      const qty = Number(it.quantity) || 0, rate = Number(it.rate) || 0;
      const dCol = cols.find(c => c.key === 'desc');
      const fullDesc = it.description ? `${it.name || ''}\n${it.description}` : String(it.name || '');
      const dLines = wrapCellText(fullDesc, dCol.w - 3, { bold: true, size: 7.2 });
      const rH = Math.max(6.2, dLines.length * 3.2 + 2.2);
      const lineAmt = Number(it.amount) > 0 ? Number(it.amount) : (qty * rate);
      const map = {
        sno: String(idx + 1),
        desc: dLines,
        hsn: String(it.hsn || ''),
        qty: `${qty}${showItemUnit && it.unit ? ` ${it.unit}` : ''}`,
        rate: fmtAmt(rate),
        amt: fmtAmt(lineAmt),
      };
      let x0 = marginX;
      cols.forEach(c => {
        const tx = c.align === 'right' ? x0 + c.w - 1.5 : (c.align === 'center' ? x0 + c.w / 2 : x0 + 1.5);
        cellText(map[c.key] ?? '', tx, y + 4.1, { bold: c.key === 'amt' || c.key === 'desc', size: 7.2, align: c.align, color: INK });
        x0 += c.w;
      });
      y += rH;
    });

    if (showAmountCol && !isDeliveryChallan) {
      const descRightX = marginX + cols[0].w + cols[1].w - 2;
      setStroke(0.24);
      doc.line(marginX, y, marginX + boxW, y);
      cellText(fmtAmt(subTotal - totalDiscount), marginX + boxW - 2, y + 4.1, { bold: true, size: 7.2, align: 'right', color: INK });
      y += 5.6;
      taxRowsList.forEach(([lab, val]) => {
        cellText(lab, descRightX, y + 4.1, { bold: true, italic: true, size: 7.1, align: 'right', color: INK });
        cellText(val, marginX + boxW - 2, y + 4.1, { bold: true, size: 7.1, align: 'right', color: INK });
        y += 5.6;
      });
    }

    if (showAmountCol && !isDeliveryChallan) {
      setStroke(0.28);
      doc.line(marginX, y, marginX + boxW, y);
      const descRightX = marginX + cols[0].w + cols[1].w - 2;
      cellText('Total', descRightX, y + 4.7, { bold: true, size: 8.2, align: 'right', color: accentRgb });
      cellText(`${curSym} ${fmtAmt(grandTotal)}`, marginX + boxW - 2, y + 4.7, { bold: true, size: 8.5, align: 'right', color: accentRgb });
      y += 6.8;
    } else if (isDeliveryChallan) {
      setStroke(0.28);
      doc.line(marginX, y, marginX + boxW, y);
      const descRightX = marginX + cols[0].w + cols[1].w - 2;
      cellText('— End of list —', descRightX, y + 4.4, { bold: true, size: 7.4, align: 'right', color: INK });
      y += 6.4;
    }
    setStroke(0.28);
    doc.rect(marginX, bodyStart, boxW, y - bodyStart, 'S');
    let vx = marginX;
    cols.forEach((c, i) => {
      if (i) doc.line(vx, bodyStart, vx, y);
      vx += c.w;
    });

    if (showAmountWords && !isDeliveryChallan) {
      const wordsLines = wrapCellText(wordsOf(grandTotal), boxW - 24, { bold: true, size: 7.5 });
      const wordsH = Math.max(8.5, wordsLines.length * 3.3 + 5.2);
      doc.rect(marginX, y, boxW, wordsH, 'S');
      cellText('Amount Chargeable (in words)', marginX + 2.5, y + 3.2, { size: 6.5, color: MUTED });
      cellText(wordsLines, marginX + 2.5, y + 6.8, { bold: true, size: 7.5, color: INK });
      cellText('E. & O.E', marginX + boxW - 2, y + wordsH - 1.7, { italic: true, size: 6.8, align: 'right', color: MUTED });
      y += wordsH;
    }

    y = drawHsnSummary(y);

    // Keep Bank/UPI/Terms/Signature block intact across page breaks
    const tallyFootLimit = pageH - Math.max(18, marginBottom + 12);
    if (y + 42 > tallyFootLimit) {
      doc.addPage();
      y = Math.max(12, marginTop + 8);
    }

    const fStart = y;
    const fMid = marginX + boxW * 0.50;
    const rightTopUsed = drawBankAndQr(fMid + 2.5, fStart + 1.5, boxW * 0.50 - 5, true);
    const termsText = showTerms ? stripHtml(customTerms) : '';
    const notesText = showNotes ? stripHtml(customNotes) : '';
    const termsLines = termsText ? doc.splitTextToSize(termsText, boxW * 0.46) : [];
    const notesLines = notesText ? doc.splitTextToSize(notesText, boxW * 0.46) : [];

    let leftTopY = fStart + 3.8;
    if (termsLines.length) {
      cellText(getLabel(ps, 'terms') || 'Terms & Conditions', marginX + 2.5, leftTopY, { bold: true, size: 7.1, color: accentRgb });
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.5); doc.setTextColor(...MUTED);
      doc.text(termsLines, marginX + 2.5, leftTopY + 3.4);
      leftTopY += termsLines.length * 3.0 + 3.5;
    }
    if (notesLines.length) {
      cellText(getLabel(ps, 'notes') || 'Notes', marginX + 2.5, leftTopY, { bold: true, size: 7.0, color: accentRgb });
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.4); doc.setTextColor(...MUTED);
      doc.text(notesLines, marginX + 2.5, leftTopY + 3.2);
      leftTopY += notesLines.length * 3.0 + 3.0;
    }

    const sigBottom = drawSignatureStack(marginX + boxW - 2.5, fStart + Math.max(rightTopUsed - fStart + 1, 12), 'right');
    const fH = Math.max(sigBottom - fStart + 2, leftTopY - fStart + 4, 32);

    setStroke(0.28);
    doc.rect(marginX, fStart, boxW, fH, 'S');
    doc.line(fMid, fStart, fMid, fStart + fH);

    if (showCustomerSeal) {
      const sealY = Math.max(leftTopY + 2, fStart + fH - 7);
      cellText("Customer's Seal and Signature", marginX + 2.5, sealY, { bold: true, size: 7.0, color: MUTED });
    }
    y = fStart + fH;
  } else {
    // Classic / Modern / Minimal — proportional logo sizing & clean spacing across all formats
    const isModern = style === 'modern';
    const isMinimal = style === 'minimal';
    const hasLogoImg = !!(showLogo && profile.logo && String(profile.logo).startsWith('data:image/'));
    const logoFit = hasLogoImg ? fitImageBox(profile.logo, 16, 10) : null;

    if (isModern) {
      const modHdrH = hasLogoImg && logoFit ? Math.max(28, logoFit.h + 15) : 28;
      doc.setFillColor(...accentRgb);
      doc.rect(0, 0, pageW, modHdrH, 'F');
      if (hasLogoImg && logoFit) {
        try {
          doc.addImage(profile.logo, logoFit.fmt, marginX, 4, logoFit.w, logoFit.h);
        } catch { /* skip */ }
      }
      const titleX = (hasLogoImg && logoFit) ? marginX + logoFit.w + 3 : marginX;
      cellText(docTitle, titleX, 11.5, { bold: true, size: 13.5, color: [255, 255, 255] });
      if (invoiceType === 'proforma') {
        cellText('For estimation purposes only', titleX, 16, { italic: true, size: 6.8, color: [226, 232, 240] });
      }
      if (showBusinessName) cellText(profile.businessName || 'Your Business', pageW - marginX, 9.5, { bold: true, size: 10.2, color: [255, 255, 255], align: 'right' });
      if (showBusinessAddress) cellText([profile.address, [profile.city, profile.pin].filter(Boolean).join(' - ')].filter(Boolean).join(', '), pageW - marginX, 14, { size: 7.2, color: [241, 245, 249], align: 'right' });
      if (showState && profile.state) cellText(profile.state, pageW - marginX, 18, { size: 7.0, color: [241, 245, 249], align: 'right' });
      if (showGSTIN && profile.gstin) cellText(`GSTIN: ${profile.gstin}`, pageW - marginX, 22, { size: 7.2, color: [255, 255, 255], align: 'right' });
      if (showBusinessPhone && profile.phone) cellText(`Ph: ${profile.phone}`, pageW - marginX, 26, { size: 7.0, color: [241, 245, 249], align: 'right' });
      y = modHdrH + 2.5;

      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, boxW, 6.2, 'F');
      setStroke(0.24, ruleRgb);
      doc.line(marginX, y + 6.2, marginX + boxW, y + 6.2);
      const barBits = [];
      if (showInvoiceNumber && details.invoiceNumber) barBits.push(`No: ${displayDocNumber}`);
      if (showInvoiceDate && details.invoiceDate) barBits.push(`Date: ${shortDate(details.invoiceDate)}`);
      if (details.periodStart || details.periodEnd) barBits.push(`Bill Period: ${details.periodStart || '—'} to ${details.periodEnd || '—'}`);
      const wo = details.workOrderNo || details.orderNo || invoiceOptions?.workOrderNo;
      if (wo) barBits.push(`Order No: ${wo}`);
      if (details.site || client.site) barBits.push(`Site: ${details.site || client.site}`);
      if (showDueDate && details.dueDate) barBits.push(`Due: ${shortDate(details.dueDate)}`);
      if (isIndia && showGST && (invoiceType === 'tax-invoice' || invoiceType === 'credit-note')) {
        barBits.push(`Reverse Charge: ${invoiceOptions.reverseCharge ? 'Yes' : 'No'}`);
      }
      cellText(barBits.join('   ·   '), marginX + 2, y + 4.1, { size: 7.2, color: INK });
      y += 8.2;
      resetWhiteFill();
    } else if (isMinimal) {
      if (hasLogoImg && logoFit) {
        try {
          doc.addImage(profile.logo, logoFit.fmt, marginX, y, logoFit.w, logoFit.h);
          y += logoFit.h + 1.5;
        } catch { /* skip */ }
      }
      if (showBusinessName) cellText(profile.businessName || 'Your Business', marginX, y + 3.5, { bold: true, size: 11.0, color: accentRgb });
      cellText(docTitle, marginX + boxW, y + 3.5, { bold: true, size: 10.5, color: NAVY, align: 'right' });
      y += 7.2;
      if (showBusinessAddress) { cellText([profile.address, [profile.city, profile.pin].filter(Boolean).join(' - ')].filter(Boolean).join(', '), marginX, y, { size: 7.2, color: MUTED }); y += 3.4; }
      if (showState && profile.state) { cellText(profile.state, marginX, y, { size: 7.2, color: MUTED }); y += 3.4; }
      if (showGSTIN && profile.gstin) { cellText(`GSTIN: ${profile.gstin}`, marginX, y, { size: 7.2, color: MUTED }); y += 3.4; }
      if (showBusinessEmail && profile.email) { cellText(profile.email, marginX, y, { size: 7.2, color: MUTED }); y += 3.4; }
      if (showBusinessPhone && profile.phone) { cellText(`Ph: ${profile.phone}`, marginX, y, { size: 7.2, color: MUTED }); y += 3.4; }
      setStroke(0.45, accentRgb);
      doc.line(marginX, y + 0.8, marginX + boxW, y + 0.8);
      y += 4.2;
    } else {
      doc.setFillColor(...accentRgb);
      doc.rect(marginX, y, boxW, 2.2, 'F');
      y += 5.0;
      if (hasLogoImg && logoFit) {
        try {
          doc.addImage(profile.logo, logoFit.fmt, marginX, y - 0.5, logoFit.w, logoFit.h);
          y += logoFit.h + 1.2;
        } catch { /* skip */ }
      }
      cellText(docTitle, marginX, y + 3.5, { bold: true, size: 12.2, color: accentRgb });
      if (showBusinessName) cellText(profile.businessName || 'Your Business', marginX + boxW, y + 3.5, { bold: true, size: 11.0, color: accentRgb, align: 'right' });
      y += 7.2;
      if (showBusinessAddress) { cellText([profile.address, [profile.city, profile.pin].filter(Boolean).join(' - ')].filter(Boolean).join(', '), marginX + boxW, y, { size: 7.3, color: MUTED, align: 'right' }); }
      if (showInvoiceNumber && details.invoiceNumber) cellText(`No: ${displayDocNumber}`, marginX, y, { bold: true, size: 7.5, color: INK });
      y += 3.5;
      if (showState && profile.state) { cellText(profile.state, marginX + boxW, y, { size: 7.3, color: MUTED, align: 'right' }); }
      if (showInvoiceDate && details.invoiceDate) cellText(`Date: ${shortDate(details.invoiceDate)}`, marginX, y, { bold: true, size: 7.5, color: INK });
      y += 3.5;
      if (showGSTIN && profile.gstin) { cellText(`GSTIN: ${profile.gstin}`, marginX + boxW, y, { bold: true, size: 7.3, color: MUTED, align: 'right' }); }
      if (showDueDate && details.dueDate) cellText(`Due: ${shortDate(details.dueDate)}`, marginX, y, { size: 7.4, color: INK });
      y += 3.5;
      if (showBusinessEmail && profile.email) { cellText(profile.email, marginX + boxW, y, { size: 7.2, color: MUTED, align: 'right' }); }
      if (isIndia && showGST && (invoiceType === 'tax-invoice' || invoiceType === 'credit-note')) {
        cellText(`Reverse Charge: ${invoiceOptions.reverseCharge ? 'Yes' : 'No'}`, marginX, y, { size: 7.2, color: MUTED });
      }
      y += 3.5;
      if (showBusinessPhone && profile.phone) { cellText(`Ph: ${profile.phone}`, marginX + boxW, y, { size: 7.2, color: MUTED, align: 'right' }); y += 3.5; }
      setStroke(0.32, accentRgb);
      doc.line(marginX, y + 0.8, marginX + boxW, y + 0.8);
      y += 4.0;
    }

    if (!isModern) {
      const metaBits = [];
      if (isMinimal && showInvoiceNumber && details.invoiceNumber) metaBits.push(`No: ${displayDocNumber}`);
      if (isMinimal && showInvoiceDate && details.invoiceDate) metaBits.push(`Date: ${shortDate(details.invoiceDate)}`);
      if (isMinimal && showDueDate && details.dueDate) metaBits.push(`Due: ${shortDate(details.dueDate)}`);
      if (details.periodStart || details.periodEnd) metaBits.push(`Period: ${details.periodStart || '—'} to ${details.periodEnd || '—'}`);
      const wo = details.workOrderNo || details.orderNo;
      if (wo) metaBits.push(`Order No: ${wo}`);
      if (details.site || client.site) metaBits.push(`Site: ${details.site || client.site}`);
      if (metaBits.length) {
        cellText(metaBits.join('   ·   '), marginX, y + 2.4, { size: 7.3, color: MUTED });
        y += 5.2;
      }
    }

    const partyTop = y;
    const partyMidX = marginX + boxW * (shipTo ? 0.36 : 0.58);
    let pLeftY = y + 3.4;
    cellText(getLabel(ps, 'billTo') || 'BILL TO', marginX, pLeftY, { bold: true, size: 7.2, color: accentRgb }); pLeftY += 3.7;
    cellText(client.name || 'Client Name', marginX, pLeftY, { bold: true, size: 9.0, color: INK }); pLeftY += 3.7;
    if (showClientAddress && resolvedClientAddr.address) {
      const cl = doc.splitTextToSize(resolvedClientAddr.address, boxW * 0.52);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.3); doc.setTextColor(...INK);
      doc.text(cl, marginX, pLeftY); pLeftY += cl.length * 3.2;
    }
    if (resolvedClientAddr.city || resolvedClientAddr.pin) {
      cellText([resolvedClientAddr.city, resolvedClientAddr.pin].filter(Boolean).join(' - '), marginX, pLeftY, { size: 7.2, color: INK });
      pLeftY += 3.2;
    }
    if (showState && client.state) { cellText(client.state, marginX, pLeftY, { size: 7.2, color: MUTED }); pLeftY += 3.2; }
    if (showGSTIN && client.gstin) { cellText(`GSTIN: ${client.gstin}`, marginX, pLeftY, { bold: true, size: 7.2, color: MUTED }); pLeftY += 3.2; }
    if (showClientEmail && client.email) { cellText(client.email, marginX, pLeftY, { size: 7.1, color: MUTED }); pLeftY += 3.1; }
    if (showClientPhone && client.phone) { cellText(`Ph: ${client.phone}`, marginX, pLeftY, { size: 7.1, color: MUTED }); pLeftY += 3.1; }

    let pRightY = y + 3.4;
    if (shipTo) {
      cellText(getLabel(ps, 'shipTo') || 'SHIP TO', partyMidX, pRightY, { bold: true, size: 7.2, color: accentRgb }); pRightY += 3.7;
      cellText(shipTo.name || client.name || '', partyMidX, pRightY, { bold: true, size: 8.5, color: INK }); pRightY += 3.5;
      if (shipTo.address) {
        const sl = doc.splitTextToSize([shipTo.address, [shipTo.city, shipTo.pin].filter(Boolean).join(' - ')].filter(Boolean).join(', '), boxW * 0.30);
        doc.setFont(fontFam, 'normal'); doc.setFontSize(7.2); doc.setTextColor(...INK);
        doc.text(sl, partyMidX, pRightY); pRightY += sl.length * 3.1;
      }
      if (shipTo.state) { cellText(shipTo.state, partyMidX, pRightY, { size: 7.1, color: MUTED }); pRightY += 3.2; }
    }
    if (showPlaceOfSupply && (details.placeOfSupply || client.state)) {
      const posX = shipTo ? (marginX + boxW * 0.70) : partyMidX;
      cellText(getLabel(ps, 'placeOfSupply') || 'PLACE OF SUPPLY', posX, y + 3.4, { bold: true, size: 7.2, color: accentRgb });
      cellText(details.placeOfSupply || client.state || '-', posX, y + 7.1, { bold: true, size: 8.2, color: INK });
    }
    y = Math.max(pLeftY, pRightY, partyTop + 13) + 1.8;

    if (details.workDetails && String(details.workDetails).trim()) {
      const wdLines = doc.splitTextToSize(`Work Details: ${details.workDetails}`, boxW);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.4); doc.setTextColor(...INK);
      doc.text(wdLines, marginX, y + 2.4);
      y += wdLines.length * 3.3 + 2.5;
    }

    const cols = [{ key: 'sno', label: '#', w: 10, align: 'center' }, { key: 'desc', label: 'Description', w: 76, align: 'left' }];
    if (showHSN) cols.push({ key: 'hsn', label: 'HSN/SAC', w: 18, align: 'center' });
    if (showItemQty) cols.push({ key: 'qty', label: 'Qty', w: 18, align: 'right' });
    if (showRateColumn) cols.push({ key: 'rate', label: 'Rate', w: 22, align: 'right' });
    if (showGST && showAmountCol) {
      if (isIndia && isInterstate) {
        cols.push({ key: 'igstPct', label: 'IGST %', w: 12, align: 'center' });
        cols.push({ key: 'igstAmt', label: 'IGST Amt', w: 18, align: 'right' });
      } else if (isIndia) {
        cols.push({ key: 'cgstPct', label: 'CGST %', w: 11, align: 'center' });
        cols.push({ key: 'cgstAmt', label: 'CGST Amt', w: 16, align: 'right' });
        cols.push({ key: 'sgstPct', label: 'SGST %', w: 11, align: 'center' });
        cols.push({ key: 'sgstAmt', label: 'SGST Amt', w: 16, align: 'right' });
      }
    }
    if (showAmountCol) cols.push({ key: 'amt', label: 'Amount', w: 24, align: 'right' });
    const sumW = cols.reduce((s, c) => s + c.w, 0);
    cols.forEach(c => { c.w = (c.w / sumW) * boxW; });

    const hH = 6.8;
    if (isModern) {
      doc.setFillColor(...accentRgb);
      doc.rect(marginX, y, boxW, hH, 'F');
    } else if (isMinimal) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y, boxW, hH, 'F');
      setStroke(0.24, ruleRgb);
      doc.line(marginX, y + hH, marginX + boxW, y + hH);
    } else {
      doc.setFillColor(...thFillRgb);
      doc.rect(marginX, y, boxW, hH, 'F');
      setStroke(0.24, ruleRgb);
      doc.line(marginX, y, marginX + boxW, y);
      doc.line(marginX, y + hH, marginX + boxW, y + hH);
    }
    let cx = marginX;
    cols.forEach((c, i) => {
      if (i && !isMinimal && !isModern) { setStroke(0.20, ruleRgb); doc.line(cx, y, cx, y + hH); }
      const tx = c.align === 'right' ? cx + c.w - 1.5 : (c.align === 'center' ? cx + c.w / 2 : cx + 1.5);
      cellText(c.label, tx, y + 4.6, { bold: true, size: 7.0, color: isModern ? [255, 255, 255] : (isMinimal ? INK : accentRgb), align: c.align });
      cx += c.w;
    });
    y += hH;
    resetWhiteFill();

    validItems.forEach((it, idx) => {
      const qty = Number(it.quantity) || 0, rate = Number(it.rate) || 0, taxRate = Number(it.taxPercent) || 0;
      const line = qty * rate;
      const taxable = totals.taxInclusive && showGST ? line / (1 + taxRate / 100) : line;
      const taxAmt = totals.taxInclusive && showGST ? line - taxable : (taxable * taxRate) / 100;
      const dCol = cols.find(c => c.key === 'desc');
      const fullDesc = it.description ? `${it.name || ''}\n${it.description}` : String(it.name || '');
      const dLines = wrapCellText(fullDesc, dCol.w - 3, { size: 7.3 });
      const rH = Math.max(6.2, dLines.length * 3.25 + 2.2);
      const map = {
        sno: String(idx + 1),
        desc: dLines,
        hsn: String(it.hsn || ''),
        qty: `${qty}${showItemUnit && it.unit ? ` ${it.unit}` : ''}`,
        rate: fmtAmt(rate),
        igstPct: `${taxRate}%`,
        igstAmt: fmtAmt(taxAmt),
        cgstPct: `${taxRate / 2}%`,
        cgstAmt: fmtAmt(taxAmt / 2),
        sgstPct: `${taxRate / 2}%`,
        sgstAmt: fmtAmt(taxAmt / 2),
        amt: fmtAmt(taxable),
      };
      let x0 = marginX;
      cols.forEach(c => {
        const tx = c.align === 'right' ? x0 + c.w - 1.5 : (c.align === 'center' ? x0 + c.w / 2 : x0 + 1.5);
        cellText(map[c.key] ?? '', tx, y + 4.1, { size: 7.3, align: c.align, bold: c.key === 'amt', color: INK });
        x0 += c.w;
      });
      setStroke(0.18, ruleRgb);
      doc.line(marginX, y + rH, marginX + boxW, y + rH);
      y += rH;
    });
    y += 3.0;

    // Executive keep-together: keep totals + amount-in-words together on the same page
    const modPageLimit = pageH - Math.max(18, marginBottom + 12);
    if (!isDeliveryChallan && y + 48 > modPageLimit) {
      if (isModern) {
        doc.setFillColor(...accentRgb);
        doc.rect(0, pageH - 2.5, pageW, 2.5, 'F');
      }
      doc.addPage();
      y = Math.max(12, marginTop + 8);
    }

    let leftTotY = y + 3.0;
    let totH = 0;
    if (!isDeliveryChallan) {
      const tX = marginX + boxW * 0.56;
      const tW = boxW * 0.44;
      const tRows = [];
      if (showSubtotal) tRows.push(['Subtotal', `${curSym} ${fmtAmt(subTotal)}`, false]);
      if (totalDiscount > 0) tRows.push(['Discount', `- ${curSym} ${fmtAmt(totalDiscount)}`, false]);
      taxRowsList.forEach(([k, v]) => tRows.push([k, k === 'Round Off' ? v : `${curSym} ${v}`, false]));
      if (showAmountCol) tRows.push([invoiceType === 'credit-note' ? 'Credit Amount' : 'Total Due', `${curSym} ${fmtAmt(grandTotal)}`, true]);
      if (tdsAmount > 0) tRows.push([`Less: TDS (${invoiceOptions.tdsSection || ''})`, `- ${curSym} ${fmtAmt(tdsAmount)}`, false]);
      if (tdsAmount > 0) tRows.push(['Net Receivable', `${curSym} ${fmtAmt(netReceivable)}`, false]);

      const rowH = 6.0;
      totH = tRows.length * rowH;
      tRows.forEach(([k, v, bold], idx) => {
        const ry = y + idx * rowH;
        if (bold && isModern) {
          doc.setFillColor(...accentRgb);
          doc.rect(tX, ry, tW, rowH, 'F');
        } else if (bold) {
          setStroke(0.28, accentRgb);
          doc.line(tX, ry, marginX + boxW, ry);
        }
        if (!bold && !isMinimal && idx > 0) {
          setStroke(0.16, ruleRgb);
          doc.line(tX, ry, marginX + boxW, ry);
        }
        const rowColor = (bold && isModern) ? [255, 255, 255] : (bold ? accentRgb : INK);
        cellText(k, tX + 2, ry + 4.0, { bold, size: bold ? 8.2 : 7.4, color: rowColor });
        cellText(v, marginX + boxW - 2, ry + 4.0, { bold, size: bold ? 8.2 : 7.4, color: rowColor, align: 'right' });
      });
      if (!isMinimal) {
        setStroke(0.28, ruleRgb);
        doc.line(tX, y + totH, marginX + boxW, y + totH);
      }
      resetWhiteFill();

      if (showAmountWords) {
        cellText(getLabel(ps, 'amountInWords') || 'AMOUNT IN WORDS', marginX, leftTotY, { bold: true, size: 7.2, color: isMinimal ? MUTED : accentRgb });
        const wl = doc.splitTextToSize(wordsOf(grandTotal), boxW * 0.52);
        doc.setFont(fontFam, 'italic'); doc.setFontSize(7.4); doc.setTextColor(...INK);
        doc.text(wl, marginX, leftTotY + 3.7);
        leftTotY += wl.length * 3.3 + 4.5;
      }
      y = Math.max(y + totH, leftTotY) + 3.0;
    }

    // Keep Bank/UPI/Terms/Signature intact across page breaks
    const estModTerms = showTerms && stripHtml(customTerms) ? doc.splitTextToSize(stripHtml(customTerms), boxW * 0.54).length * 2.95 + 6 : 0;
    const estModNotes = showNotes && stripHtml(customNotes) ? doc.splitTextToSize(stripHtml(customNotes), boxW * 0.54).length * 2.95 + 4 : 0;
    if (y + Math.max(44, estModTerms + estModNotes + 20) > modPageLimit) {
      if (isModern) {
        doc.setFillColor(...accentRgb);
        doc.rect(0, pageH - 2.5, pageW, 2.5, 'F');
      }
      doc.addPage();
      y = Math.max(12, marginTop + 8);
    }

    const footBlockStart = y;
    const leftEnd = drawBankAndQr(marginX, footBlockStart, boxW * 0.54, false);
    let lFootY = leftEnd + 1.2;
    if (showTerms && stripHtml(customTerms)) {
      cellText(getLabel(ps, 'terms') || 'TERMS & CONDITIONS', marginX, lFootY + 2.8, { bold: true, size: 7.2, color: isMinimal ? MUTED : accentRgb });
      const tl = doc.splitTextToSize(stripHtml(customTerms), boxW * 0.54);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.7); doc.setTextColor(...MUTED);
      doc.text(tl, marginX, lFootY + 6.2);
      lFootY += tl.length * 2.95 + 6.0;
    }
    if (showNotes && stripHtml(customNotes)) {
      cellText(getLabel(ps, 'notes') || 'NOTES', marginX, lFootY + 2.8, { bold: true, size: 7.2, color: isMinimal ? MUTED : accentRgb });
      const nl = doc.splitTextToSize(stripHtml(customNotes), boxW * 0.54);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.7); doc.setTextColor(...MUTED);
      doc.text(nl, marginX, lFootY + 6.2);
      lFootY += nl.length * 2.95 + 4.0;
    }
    drawSignatureStack(marginX + boxW, footBlockStart, 'right');

    if (isModern) {
      doc.setFillColor(...accentRgb);
      doc.rect(0, pageH - 2.5, pageW, 2.5, 'F');
    }
  }

  for (const sec of (extraSections || [])) {
    const body = stripHtml(sec?.content || '');
    if (!sec?.title && !body) continue;
    doc.addPage();
    let ey = marginTop + 8;
    cellText(String(sec.title || 'Annexure'), marginX, ey, { bold: true, size: 11, color: accentRgb });
    ey += 6;
    doc.setFont(fontFam, 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK);
    doc.text(doc.splitTextToSize(body, boxW), marginX, ey);
  }

  // True bottom-of-page barcode / QR and centered footer strip
  const invCodeText = String(details?.invoiceNumber || '');
  const finalPageNum = doc.getNumberOfPages();
  doc.setPage(finalPageNum);
  const actualFootY = pageH - Math.max(9, marginBottom + 2);

  if (QRCodeMod && ps.invoiceQrEnabled && invCodeText) {
    try {
      const qrPayload = ps.invoiceQrUrl
        ? ps.invoiceQrUrl.replace(/\{invoice_number\}/g, encodeURIComponent(invCodeText))
        : invCodeText;
      const invQrImg = await QRCodeMod.toDataURL(qrPayload, { errorCorrectionLevel: 'M', margin: 0, width: 180 });
      const qrSz = 11.5;
      const qx = pageW - marginX - qrSz;
      const qy = actualFootY - qrSz - 7.5;
      doc.addImage(invQrImg, 'PNG', qx, qy, qrSz, qrSz);
      cellText('Invoice QR', qx + qrSz / 2, qy + qrSz + 2.4, { bold: true, size: 5.6, color: MUTED, align: 'center' });
    } catch { /* skip on error */ }
  }

  if (ps.invoiceBarcodeEnabled && invCodeText) {
    const bcX = marginX;
    const bcY = actualFootY - 12.0;
    const bcH = 5.2;
    const barW = 0.40;
    let curX = bcX;
    doc.setFillColor(17, 24, 39);
    const seedStr = `${invCodeText}|${details?.invoiceDate || ''}`;
    for (let i = 0; i < seedStr.length; i++) {
      const code = seedStr.charCodeAt(i);
      const pattern = [
        (code % 2) + 1,
        ((code >> 1) % 2) + 1,
        ((code >> 2) % 2) + 1,
      ];
      for (let pIdx = 0; pIdx < pattern.length; pIdx++) {
        const segW = pattern[pIdx] * barW;
        if (curX + segW <= marginX + 52) {
          if (pIdx % 2 === 0) doc.rect(curX, bcY, segW, bcH, 'F');
          curX += segW;
        }
      }
      if (curX + barW <= marginX + 52) curX += barW;
    }
    cellText(`*${invCodeText}*`, bcX, bcY + bcH + 2.8, { bold: true, size: 6.2, color: INK });
    resetWhiteFill();
  }

  const totalPages = doc.getNumberOfPages() - startPage + 1;
  const genTimestamp = new Date().toLocaleString('en-IN');
  for (let p = startPage; p < startPage + totalPages; p++) {
    doc.setPage(p);
    if (p > startPage && ps.pageHeaderEnabled && profile.businessName) {
      cellText(`${profile.businessName} — ${docTitle} (${details.invoiceNumber || ''})`, marginX, 6.5, { bold: true, size: 8.5, color: accentRgb });
      setStroke(0.24, ruleRgb);
      doc.line(marginX, 8, pageW - marginX, 8);
    }
    const footAnchorY = pageH - Math.max(10.5, marginBottom + 4);
    setStroke(0.22, ruleRgb);
    doc.line(marginX, footAnchorY - 3.6, marginX + boxW, footAnchorY - 3.6);
    cellText(`Computer-generated ${typeConfig?.label || 'Document'} · SD Dynamics v2.5.15 · Generated ${genTimestamp}`, marginX, footAnchorY - 0.5, { size: 6.0, color: MUTED, align: 'left' });
    if (ps.pageNumbersEnabled && totalPages > 1) {
      cellText(`Page ${p - startPage + 1} of ${totalPages}`, marginX + boxW, footAnchorY - 0.5, { bold: true, size: 6.4, color: INK, align: 'right' });
    } else {
      cellText('Subject to local jurisdiction', marginX + boxW, footAnchorY - 0.5, { italic: true, size: 6.0, color: MUTED, align: 'right' });
    }
    if (shaHex) {
      doc.setFont('courier', 'normal');
      doc.setFontSize(5.7);
      doc.setTextColor(100, 116, 139);
      doc.text(`SHA-256: ${shaHex}`, pageW / 2, footAnchorY + 2.9, { align: 'center' });
      doc.setFont(fontFam, 'normal');
    }
  }

  return doc;
}

/** Strip control chars / collapse whitespace for jsPDF text. */

/** Resolve signature/stamp data-URL from profile + print settings (invoice + PO + statements). */
export function resolveSignatureImage(profile, printSettings) {
  const ps = printSettings || {};
  const cands = [
    profile?.signature,
    profile?.signatureImage,
    profile?.digitalSignature,
    ps.signatureImage,
    ps.signature,
  ];
  for (const c of cands) {
    if (typeof c === 'string' && c.startsWith('data:image/')) return c;
  }
  return '';
}

export function resolveStampImage(profile, printSettings) {
  const ps = printSettings || {};
  const cands = [profile?.stamp, profile?.stampImage, ps.stampImage, ps.stamp];
  for (const c of cands) {
    if (typeof c === 'string' && c.startsWith('data:image/')) return c;
  }
  return '';
}

/** Fit image into max box; safe for PO/invoice when called with jsPDF doc. */
export function fitPdfImage(doc, imgSrc, maxW, maxH) {
  let natW = maxW;
  let natH = maxH;
  try {
    const props = doc.getImageProperties ? doc.getImageProperties(imgSrc) : null;
    if (props && props.width > 0 && props.height > 0) {
      natW = props.width;
      natH = props.height;
    }
  } catch { /* use max box */ }
  const scale = Math.min(maxW / natW, maxH / natH, 1);
  const w = Math.max(4, natW * scale);
  const h = Math.max(4, natH * scale);
  const lower = String(imgSrc).toLowerCase();
  const fmt = lower.includes('png') || lower.includes('image/png') ? 'PNG' : 'JPEG';
  return { w, h, fmt };
}

export function cleanPdfText(value) {
  if (value == null) return '';
  return String(value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function buildVectorPurchaseOrderPdf({ po = {}, profile = {}, printSettings = null }) {
  const { jsPDF } = await import('jspdf');
  const ps = printSettings || getPrintSettings();
  const safePo = po || {};
  const safeProfile = profile || {};
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210, pageH = 297, marginX = 10, boxW = pageW - marginX * 2;
  const fontFam = ['helvetica', 'times', 'courier'].includes(ps.pdfFontFamily) ? ps.pdfFontFamily : 'helvetica';
  const fmtAmt = (n) => formatNumber(Number(n) || 0, { ...ps, decimalPlaces: 2 });

  const hexToRgb = (hex, fallback = [15, 23, 42]) => {
    const m = String(hex || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : fallback;
  };
  const accentHex = ps.userColorsEnabled ? ps.pdfAccent : '#1e3a8a';
  const accentRgb = hexToRgb(accentHex, [15, 23, 42]);
  const headerBgRgb = ps.userColorsEnabled ? hexToRgb(ps.pdfHeaderBg, [241, 245, 249]) : [241, 245, 249];

  let y = 10;
  doc.setFillColor(...accentRgb);
  doc.rect(marginX, y, boxW, 2, 'F');
  y += 2.5;
  doc.setFillColor(...headerBgRgb);
  doc.rect(marginX, y, boxW, 8, 'F');
  doc.setDrawColor(17, 24, 39);
  doc.setLineWidth(0.28);
  doc.rect(marginX, y, boxW, 8);
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...accentRgb);
  doc.text('PURCHASE ORDER', pageW / 2, y + 5.5, { align: 'center' });
  y += 8;

  const topStart = y, midX = marginX + boxW * 0.54;
  let ly = y + 4.5;
  doc.setFont(fontFam, 'bold'); doc.setFontSize(10); doc.setTextColor(17, 24, 39);
  doc.text(cleanPdfText(safeProfile.businessName || 'Buyer'), marginX + 2.5, ly);
  ly += 4.2;
  doc.setFont(fontFam, 'normal'); doc.setFontSize(8);
  const bAddr = [safeProfile.address, [safeProfile.city, safeProfile.state, safeProfile.pin].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  if (bAddr) {
    const lines = doc.splitTextToSize(cleanPdfText(bAddr), boxW * 0.54 - 5);
    doc.text(lines, marginX + 2.5, ly);
    ly += lines.length * 3.6;
  }
  if (safeProfile.gstin) { doc.setFont(fontFam, 'bold'); doc.text(`GSTIN: ${cleanPdfText(safeProfile.gstin)}`, marginX + 2.5, ly); ly += 3.6; doc.setFont(fontFam, 'normal'); }
  if (safeProfile.phone || safeProfile.email) { doc.text([safeProfile.phone, safeProfile.email].filter(Boolean).join(' · '), marginX + 2.5, ly); ly += 3.6; }

  const meta = [
    ['PO Number', safePo.poNumber || safePo.id || ''],
    ['PO Date', formatDate(safePo.date || safePo.poDate, ps)],
    ['Delivery Date', safePo.deliveryDate ? formatDate(safePo.deliveryDate, ps) : '—'],
    ['Status', String(safePo.status || 'issued').toUpperCase()],
  ];
  const metaH = meta.length * 6.5;
  const topH = Math.max(ly - topStart + 2, metaH);
  doc.rect(marginX, topStart, boxW, topH);
  doc.line(midX, topStart, midX, topStart + topH);
  meta.forEach(([k, v], i) => {
    const ry = topStart + i * 6.5;
    if (i > 0) doc.line(midX, ry, marginX + boxW, ry);
    doc.setFont(fontFam, 'normal'); doc.setFontSize(7.2); doc.setTextColor(55, 65, 81);
    doc.text(k, midX + 2, ry + 4.3);
    doc.setFont(fontFam, 'bold'); doc.setFontSize(8); doc.setTextColor(17, 24, 39);
    doc.text(cleanPdfText(v), marginX + boxW - 2, ry + 4.3, { align: 'right' });
  });
  y = topStart + topH;

  const partyStart = y;
  let sy = y + 4, dy = y + 4;
  doc.setFont(fontFam, 'bold'); doc.setFontSize(7.5); doc.setTextColor(...accentRgb);
  doc.text('SUPPLIER DETAILS (TO)', marginX + 2.5, sy);
  doc.text('DELIVERY DETAILS (SHIP TO)', midX + 2.5, dy);
  sy += 4; dy += 4;
  doc.setFont(fontFam, 'bold'); doc.setFontSize(9); doc.setTextColor(17, 24, 39);
  doc.text(cleanPdfText(safePo.vendorName || safePo.supplierName || ''), marginX + 2.5, sy);
  doc.text(cleanPdfText(safePo.shipToName || safeProfile.businessName || ''), midX + 2.5, dy);
  sy += 4; dy += 4;
  doc.setFont(fontFam, 'normal'); doc.setFontSize(8);
  const sLines = doc.splitTextToSize([safePo.vendorAddress, safePo.vendorPhone ? `Phone: ${safePo.vendorPhone}` : '', safePo.vendorGstin ? `GSTIN: ${safePo.vendorGstin}` : ''].filter(Boolean).join('\n'), boxW * 0.54 - 5);
  const dLines = doc.splitTextToSize([safePo.site ? `Site: ${safePo.site}` : '', safePo.deliveryAddress || bAddr].filter(Boolean).join('\n'), boxW * 0.46 - 5);
  doc.text(sLines, marginX + 2.5, sy);
  doc.text(dLines, midX + 2.5, dy);
  const partyH = Math.max(sy + sLines.length * 3.6 - partyStart + 2, dy + dLines.length * 3.6 - partyStart + 2);
  doc.rect(marginX, partyStart, boxW, partyH);
  doc.line(midX, partyStart, midX, partyStart + partyH);
  y = partyStart + partyH;

  if (safePo.subject) {
    doc.rect(marginX, y, boxW, 6.5);
    doc.setFont(fontFam, 'bold'); doc.setFontSize(8);
    doc.text(`Subject: ${cleanPdfText(safePo.subject)}`, marginX + 2.5, y + 4.3);
    y += 6.5;
  }

  const cols = [
    { label: 'SL', w: 10, align: 'center' },
    { label: 'DESCRIPTION / MATERIAL', w: 76, align: 'left' },
    { label: 'HSN/SAC', w: 20, align: 'center' },
    { label: 'UNIT', w: 14, align: 'center' },
    { label: 'QTY', w: 16, align: 'right' },
    { label: 'UNIT RATE', w: 26, align: 'right' },
    { label: 'AMOUNT (Rs.)', w: 28, align: 'right' },
  ];
  const sumW = cols.reduce((s, c) => s + c.w, 0);
  cols.forEach(c => { c.w = (c.w / sumW) * boxW; });

  const drawPoTableHeader = (topY) => {
    doc.setFillColor(...headerBgRgb);
    doc.rect(marginX, topY, boxW, 7.5, 'FD');
    let hcx = marginX;
    doc.setFont(fontFam, 'bold'); doc.setFontSize(7.2); doc.setTextColor(...accentRgb);
    cols.forEach((c, idx) => {
      if (idx > 0) doc.line(hcx, topY, hcx, topY + 7.5);
      const tx = c.align === 'right' ? hcx + c.w - 1.5 : (c.align === 'center' ? hcx + c.w / 2 : hcx + 1.5);
      doc.text(c.label, tx, topY + 4.8, { align: c.align });
      hcx += c.w;
    });
    doc.setTextColor(17, 24, 39);
    return topY + 7.5;
  };
  const closePoTablePageBox = (startY, endY) => {
    const hEnd = Math.max(startY + 6.5, endY);
    doc.rect(marginX, startY, boxW, hEnd - startY);
    let colX = marginX;
    cols.forEach((c, idx) => {
      if (idx > 0) doc.line(colX, startY, colX, hEnd);
      colX += c.w;
    });
    return hEnd;
  };

  y = drawPoTableHeader(y);
  let bodyStart = y;

  const poItems = Array.isArray(safePo.items) ? safePo.items : [];
  poItems.forEach((it, idx) => {
    const item = it || {};
    const qty = Number(item.quantity ?? item.qty) || 0;
    const rate = Number(item.rate) || 0;
    const amt = Number(item.amount) || qty * rate;
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(8);
    const dLines = doc.splitTextToSize(cleanPdfText(item.description || item.name || ''), cols[1].w - 3);
    const rH = Math.max(6.5, dLines.length * 3.8 + 2.5);
    if (y + rH > pageH - 22) {
      closePoTablePageBox(bodyStart, y);
      doc.addPage();
      y = drawPoTableHeader(12);
      bodyStart = y;
    }
    const vals = [String(idx + 1), dLines, cleanPdfText(item.hsn || item.sac || ''), cleanPdfText(item.unit || 'Nos'), String(qty), fmtAmt(rate), fmtAmt(amt)];
    let x0 = marginX;
    cols.forEach((c, ci) => {
      doc.setFont(fontFam, ci === 1 || ci === 6 ? 'bold' : 'normal');
      doc.setFontSize(8);
      const tx = c.align === 'right' ? x0 + c.w - 1.5 : (c.align === 'center' ? x0 + c.w / 2 : x0 + 1.5);
      doc.text(vals[ci], tx, y + 4.2, { align: c.align });
      x0 += c.w;
    });
    y += rH;
  });

  y = closePoTablePageBox(bodyStart, y);
  if (y > pageH - 65) {
    doc.addPage();
    y = 12;
  }

  const sub = Number(safePo.subtotal) || poItems.reduce((s, it) => s + (Number(it?.quantity ?? it?.qty) || 0) * (Number(it?.rate) || 0), 0);
  const gst = Number(safePo.taxAmount ?? safePo.gstAmount) || 0;
  const grand = Number(safePo.totalAmount ?? safePo.grandTotal) || (sub + gst);
  const rate = Number(safePo.taxRate) || 0;
  const vState = String(safePo.vendorState || '').trim().toLowerCase();
  const hState = String(safeProfile.state || '').trim().toLowerCase();
  const isSameState = Boolean(vState && hState && vState === hState);

  const totRows = [['Subtotal', fmtAmt(sub), false]];
  if (isSameState && gst > 0) {
    const cgst = +(gst / 2).toFixed(2);
    const sgst = +(gst - cgst).toFixed(2);
    totRows.push([`CGST (${rate / 2}%)`, `Rs. ${fmtAmt(cgst)}`, false]);
    totRows.push([`SGST (${rate / 2}%)`, `Rs. ${fmtAmt(sgst)}`, false]);
  } else {
    totRows.push([`IGST (${rate}%)`, `Rs. ${fmtAmt(gst)}`, false]);
  }
  totRows.push(['Grand Total', `Rs. ${fmtAmt(grand)}`, true]);

  const fStart = y;
  const fLeftW = boxW * 0.58;
  const fMidX = marginX + fLeftW;
  const termsText = safePo.terms || '1. Please quote PO number on all invoices and delivery challans.\n2. Goods/services subject to inspection and approval.\n3. Payment as per agreed terms.';
  const tLines = doc.splitTextToSize(termsText, fLeftW - 4);
  const rowStep = 6.5;
  const fH = Math.max(totRows.length * rowStep, tLines.length * 3.6 + 8);
  const actualStep = fH / totRows.length;

  doc.rect(marginX, fStart, boxW, fH);
  doc.line(fMidX, fStart, fMidX, fStart + fH);
  doc.setFont(fontFam, 'bold'); doc.setFontSize(7.5); doc.setTextColor(...accentRgb);
  doc.text('Terms & Conditions', marginX + 2, fStart + 4);
  doc.setFont(fontFam, 'normal'); doc.setFontSize(7.2); doc.setTextColor(55, 65, 81);
  doc.text(tLines, marginX + 2, fStart + 8);

  totRows.forEach(([lbl, val, isBold], idx) => {
    const ry = fStart + idx * actualStep;
    if (idx > 0) doc.line(fMidX, ry, marginX + boxW, ry);
    if (isBold) {
      doc.setFillColor(...headerBgRgb);
      doc.rect(fMidX, ry, boxW - fLeftW, actualStep, 'F');
      doc.rect(fMidX, ry, boxW - fLeftW, actualStep, 'S');
    }
    doc.setFont(fontFam, isBold ? 'bold' : 'normal');
    doc.setFontSize(isBold ? 8.5 : 8);
    doc.setTextColor(isBold ? accentRgb[0] : 17, isBold ? accentRgb[1] : 24, isBold ? accentRgb[2] : 39);
    doc.text(lbl, fMidX + 2, ry + actualStep * 0.68);
    doc.text(val, marginX + boxW - 2, ry + actualStep * 0.68, { align: 'right' });
  });
  y = fStart + fH + 5;

  if (ps.signatureShow !== false) {
    const sigRightX = marginX + boxW - 2;
    let syPos = y + 3.5;

    // Module-level helpers (fitImageBox inside invoice builder is NOT in scope here)
    const sigSrc = resolveSignatureImage(safeProfile, ps);
    if (sigSrc) {
      try {
        const fit = fitPdfImage(doc, sigSrc, 32, 12);
        doc.addImage(sigSrc, fit.fmt, sigRightX - fit.w, syPos, fit.w, fit.h);
        syPos += fit.h + 1.5;
      } catch (e) {
        console.warn('[PO PDF] signature image failed', e);
        syPos += 2.0;
      }
    }
    const stampSrc = resolveStampImage(safeProfile, ps);
    if (stampSrc) {
      try {
        const fit = fitPdfImage(doc, stampSrc, 18, 18);
        doc.addImage(stampSrc, fit.fmt, Math.max(marginX, sigRightX - fit.w - 32), y + 1, fit.w, fit.h);
      } catch (e) {
        console.warn('[PO PDF] stamp image failed', e);
      }
    }

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(17, 24, 39);
    doc.text(cleanPdfText(ps.signatureName || 'Authorised Signatory'), sigRightX, syPos, { align: 'right' });
    syPos += 3.8;

    doc.setFont(fontFam, 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(55, 65, 81);
    doc.text(`Digitally authorised on ${formatLongDate(safePo.date || safePo.poDate)}`, sigRightX, syPos, { align: 'right' });
    syPos += 3.8;

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(17, 24, 39);
    doc.text(`Digitally signed by: ${cleanPdfText(safeProfile.businessName || '')}`, sigRightX, syPos, { align: 'right' });
    syPos += 3.3;

    doc.setFont(fontFam, 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(55, 65, 81);
    doc.text(`Date: ${formatStampIst()}`, sigRightX, syPos, { align: 'right' });
    syPos += 3.3;

    doc.text(`Location: ${cleanPdfText([safeProfile.state, safeProfile.country || 'India'].filter(Boolean).join(', '))}`, sigRightX, syPos, { align: 'right' });
    syPos += 4.0;

    const badgeTxt = 'PDF signature verification details';
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(7.1);
    const bw = doc.getTextWidth(badgeTxt);
    const bx0 = sigRightX - (bw + 4.0);
    doc.setDrawColor(22, 163, 74);
    doc.setLineWidth(0.32);
    doc.circle(bx0 + 1.65, syPos - 1.1, 1.65, 'S');
    doc.line(bx0 + 0.9, syPos - 1.15, bx0 + 1.5, syPos - 0.45);
    doc.line(bx0 + 1.5, syPos - 0.45, bx0 + 2.5, syPos - 1.75);
    doc.setTextColor(21, 128, 61);
    doc.text(badgeTxt, bx0 + 4.0, syPos);
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 13, pageW - marginX, pageH - 13);

    doc.setFont(fontFam, 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139);
    doc.text('This is a Computer Generated Purchase Order.', pageW / 2, pageH - 9.5, { align: 'center' });
    if (safePo.fingerprint) {
      doc.setFontSize(6.8);
      doc.setTextColor(17, 24, 39);
      doc.text(`SHA-256: ${safePo.fingerprint}`, pageW / 2, pageH - 6, { align: 'center' });
    }
    if (ps.pageNumbersEnabled && totalPages > 1) {
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 6, { align: 'right' });
    }
  }

  return doc;
}