// ============================================================================
// Thermal Print Settings — app-wide defaults, stored in localStorage.
// Consumed by InvoicePreview (as fallback under per-invoice options) and
// PrintSettings.jsx (as the UI form state).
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
  pdfPrimaryText: '#0f172a',
  pdfMutedText: '#334155',
  pdfAccent: '#1e40af',
  pdfAccentText: '#ffffff',
  pdfHeaderBg: '#f8fafc',
  pdfDividerColor: '#334155',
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

// ============================================================================
// Multi-Template, Option-Reactive Native Vector PDF Builder
// Supports: 'saidurga' | 'tally' | 'boxed' | 'classic' | 'modern' | 'minimal'
// Honors every Customize toggle, accent color, paper size, and signature block.
// ============================================================================
function pdfCurrencySymbol(code) {
  const c = String(code || 'INR').toUpperCase();
  const map = { INR: 'Rs.', USD: '$', EUR: '\u20AC', GBP: '\u00A3', JPY: '\u00A5', AED: 'AED', SGD: 'S$', AUD: 'A$', CAD: 'C$' };
  return map[c] || c;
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
  const baseMargin = isA5 ? 7 : 10;
  const marginX = Math.max(6, Number(ps.marginLeft) || baseMargin);
  const marginTop = Math.max(6, Number(ps.marginTop) || baseMargin);
  const marginBottom = Math.max(6, Number(ps.marginBottom) || baseMargin);
  const boxW = pageW - marginX * 2;
  const fontFam = ['helvetica', 'times', 'courier'].includes(ps.pdfFontFamily) ? ps.pdfFontFamily : 'helvetica';

  // Resolve template style (per-invoice Customize pdfStyle wins over global Print Settings pdfTemplate)
  const invStyle = String(invoiceOptions.pdfStyle || invoiceOptions.pdfTemplate || '').toLowerCase();
  const settingsStyle = String(ps.pdfTemplate || '').toLowerCase();
  const allKnown = ['saidurga', 'tally', 'tally-v2', 'boxed', 'boxed-grid', 'classic', 'modern', 'minimal', 'corporate', 'minimalist'];
  const rawStyle = (allKnown.includes(invStyle) ? invStyle : (allKnown.includes(settingsStyle) ? settingsStyle : 'saidurga')).toLowerCase();
  const style = (rawStyle === 'boxed-grid' || rawStyle === 'boxed') ? 'boxed'
    : (rawStyle === 'tally-v2' || rawStyle === 'tally') ? 'tally'
    : (rawStyle === 'corporate') ? 'classic'
    : (rawStyle === 'minimalist') ? 'minimal'
    : ['saidurga', 'classic', 'modern', 'minimal'].includes(rawStyle) ? rawStyle : 'saidurga';

  const isDeliveryChallan = /challan|delivery/i.test(String(invoiceType || ''));
  const typeConfig = INVOICE_TYPES[invoiceType] || INVOICE_TYPES['tax-invoice'];
  const opt = (key, fallback = true) => invoiceOptions[key] !== undefined ? invoiceOptions[key] : fallback;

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
  const showDueDate = opt('showDueDate', true);
  const showHSN = opt('showHSN', true);
  const showItemQty = opt('showItemQty', true);
  const showItemUnit = opt('showItemUnit', true);
  const showRateColumn = isDeliveryChallan ? false : opt('showRateColumn', true);
  const showAmountCol = !isDeliveryChallan;
  const showGST = isDeliveryChallan ? false : opt('showGST', typeConfig.showGST !== false);
  const showSubtotal = isDeliveryChallan ? false : opt('showSubtotal', true);
  const showAmountWords = isDeliveryChallan ? false : opt('showAmountWords', true);
  const showRoundOff = isDeliveryChallan ? false : opt('showRoundOff', false);
  const showBankDetails = isDeliveryChallan ? false : opt('showBankDetails', true);
  const showAccountLabel = opt('showAccountLabel', false);
  const showUPI = isDeliveryChallan ? false : opt('showUPI', true);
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

  // Single uniform dark ink across sections unless custom colors/accent are explicitly enabled
  const hexToRgb = (hex, fallback = [17, 24, 39]) => {
    const m = String(hex || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : fallback;
  };
  const INK = ps.userColorsEnabled ? hexToRgb(ps.pdfPrimaryText, [17, 24, 39]) : [17, 24, 39];
  const MUTED = ps.userColorsEnabled ? hexToRgb(ps.pdfMutedText, [55, 65, 81]) : [55, 65, 81];
  const useAccent = Boolean(ps.userColorsEnabled || invoiceOptions.accentColor);
  const headingRgb = useAccent
    ? (invoiceOptions.accentColor ? hexToRgb(invoiceOptions.accentColor, INK) : hexToRgb(ps.pdfAccent, INK))
    : INK;
  const headerBgRgb = ps.userColorsEnabled ? hexToRgb(ps.pdfHeaderBg, [243, 244, 246]) : [243, 244, 246];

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
    return code ? `${s} (Code: ${code})` : s;
  };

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
    'credit-note': 'CREDIT NOTE',
    'debit-note': 'DEBIT NOTE',
    'delivery-challan': 'DELIVERY CHALLAN',
  };
  const docTitle = (invoiceOptions.customTitle || titleMap[invoiceType] || 'TAX INVOICE').toUpperCase();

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

  const setStroke = (w = 0.22) => {
    doc.setDrawColor(...INK);
    doc.setLineWidth(w);
  };
  const cellText = (txt, x, yy, opts = {}) => {
    doc.setFont(fontFam, opts.bold ? 'bold' : (opts.italic ? 'italic' : 'normal'));
    doc.setFontSize(opts.size || 7.6);
    doc.setTextColor(...(opts.color || INK));
    doc.text(String(txt ?? ''), x, yy, opts.align ? { align: opts.align } : undefined);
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
  if (tcsAmount > 0 && !isDeliveryChallan) taxRowsList.push([`TCS (${invoiceOptions.tcsSection || ''} @${invoiceOptions.tcsRate || 0}%)`, fmtAmt(tcsAmount)]);
  if (showRoundOff && Math.abs(roundOff) >= 0.005 && !isDeliveryChallan) taxRowsList.push(['Round Off', fmtAmt(roundOff)]);

  const upiId = acct.upiId || profile.upiId || '';
  let qrDataUrl = null;
  if (QRCodeMod && showUPI && ps.showUPI !== false && upiId && grandTotal > 0 && !isDeliveryChallan) {
    try {
      const upiUri = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(profile.businessName || '')}&am=${grandTotal.toFixed(2)}&cu=INR`;
      qrDataUrl = await QRCodeMod.toDataURL(upiUri, { errorCorrectionLevel: 'M', margin: 0, width: 180 });
    } catch { qrDataUrl = null; }
  }

  const drawBankAndQr = (x, startY, maxW, tallyHeading = false) => {
    let cy = startY;
    const hasBank = showBankDetails && (acct.bankName || profile.bankName);
    if (hasBank) {
      cellText(tallyHeading ? "Company's Bank Details" : 'BANK DETAILS', x, cy + 3.2, { bold: true, size: 7.4, color: headingRgb });
      cy += 4.2;
      if (showAccountLabel && acct.label) {
        cellText(`Pay via: ${acct.label}`, x, cy + 2.8, { italic: true, size: 6.8, color: MUTED });
        cy += 3.5;
      }
      const bankLines = [
        ['A/C Name', acct.accountHolderName || profile.businessName],
        ['Bank Name', acct.bankName || profile.bankName],
        ['A/c No.', `${acct.accountNumber || profile.accountNumber || ''}${acct.accountType ? ` (${acct.accountType.toUpperCase()})` : ''}`],
        ['IFSC', [acct.branch, acct.ifsc || profile.ifsc].filter(Boolean).join(' · ')],
        ['SWIFT', acct.swift || profile.swift],
        ['PAN', isIndia ? profile.pan : ''],
      ].filter(([, v]) => v);
      bankLines.forEach(([k, v]) => {
        const wrapped = doc.splitTextToSize(`${k}: ${v}`, maxW);
        doc.setFont(fontFam, 'normal'); doc.setFontSize(7.1); doc.setTextColor(...INK);
        doc.text(wrapped, x, cy + 2.8);
        cy += wrapped.length * 3.3;
      });
      cy += 1.5;
    }
    if (qrDataUrl) {
      const qrSize = 14;
      const textX = x + qrSize + 2.5;
      const textMaxW = Math.max(20, maxW - qrSize - 3);
      doc.addImage(qrDataUrl, 'PNG', x, cy, qrSize, qrSize);
      cellText('Scan to Pay (UPI)', textX, cy + 4.2, { bold: true, size: 6.8 });
      const upiLines = doc.splitTextToSize(upiId, textMaxW);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.5); doc.setTextColor(...MUTED);
      doc.text(upiLines, textX, cy + 7.8);
      cellText(`${curSym} ${fmtAmt(grandTotal)}`, textX, cy + 8.0 + upiLines.length * 3.1, { bold: true, size: 7.0 });
      cy += Math.max(qrSize, 8.5 + upiLines.length * 3.1) + 2;
    }
    setStroke(0.22);
    return cy;
  };

  const measureSignatureHeight = () => {
    if (!showSignature || ps.signatureShow === false) return 0;
    const sigImg = profile?.signature || ps.signatureImage;
    const hasImg = sigImg && String(sigImg).startsWith('data:image/');
    return 4.5 + (hasImg ? 10.5 : 4) + 14.5 + (showSignatoryText ? 4.5 : 1);
  };

  const drawSignatureStack = (rightX, topY) => {
    if (!showSignature || ps.signatureShow === false) return topY;
    let cy = topY + 3.5;
    cellText(`For ${profile.businessName || 'Company'}`, rightX, cy, { bold: true, size: 7.4, align: 'right' });
    cy += 2;

    const sigImg = profile?.signature || ps.signatureImage;
    if (sigImg && String(sigImg).startsWith('data:image/')) {
      try {
        const sFmt = String(sigImg).includes('png') ? 'PNG' : 'JPEG';
        doc.addImage(sigImg, sFmt, rightX - 26, cy, 25, 9);
        cy += 10;
      } catch { cy += 3; }
    } else {
      cy += 3;
    }

    const sigBoxW = 48;
    const sigBoxH = 13.5;
    const sigBoxX = rightX - sigBoxW;
    doc.setDrawColor(22, 163, 74);
    doc.setFillColor(240, 253, 244);
    doc.setLineWidth(0.22);
    doc.rect(sigBoxX, cy, sigBoxW, sigBoxH, 'FD');

    cellText('Signature Valid', sigBoxX + 1.8, cy + 3.0, { bold: true, size: 6.0, color: [21, 128, 61] });
    const stampDt = new Date().toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    cellText(`Digitally signed by: ${String(profile.businessName || '').slice(0, 25)}`, sigBoxX + 1.8, cy + 6.0, { size: 5.3, color: MUTED });
    cellText(`Date: ${stampDt}`, sigBoxX + 1.8, cy + 8.8, { size: 5.3, color: MUTED });
    cellText(`Location: ${profile.state || 'India'}`, sigBoxX + 1.8, cy + 11.5, { size: 5.3, color: MUTED });
    cy += sigBoxH + 3.5;

    if (showSignatoryText) {
      cellText(ps.signatureName || 'Authorised Signatory', rightX, cy, { bold: true, size: 7.1, align: 'right' });
      cy += 2;
    }
    setStroke(0.22);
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
    const rh = 5.8;

    setStroke(0.22);
    doc.setFillColor(...headerBgRgb);
    doc.rect(marginX, yy, boxW, rh, 'FD');
    let x = marginX;
    headers.forEach((h, i) => {
      if (i > 0) doc.line(x, yy, x, yy + rh);
      cellText(h, x + 1.5, yy + 4.0, { bold: true, size: 6.4 });
      x += colW[i];
    });
    yy += rh;
    const body0 = yy;
    rows.forEach((r) => {
      setStroke(0.18);
      doc.line(marginX, yy + rh, marginX + boxW, yy + rh);
      const vals = isInterstate
        ? [r.hsn, fmtAmt(r.taxable), `${r.rate}%`, fmtAmt(r.tax), fmtAmt(r.tax)]
        : [r.hsn, fmtAmt(r.taxable), `${r.rate / 2}%`, fmtAmt(r.tax / 2), `${r.rate / 2}%`, fmtAmt(r.tax / 2), fmtAmt(r.tax)];
      x = marginX;
      vals.forEach((v, i) => {
        cellText(v, x + 1.5, yy + 4.0, { size: 6.4 });
        x += colW[i];
      });
      yy += rh;
    });
    setStroke(0.22);
    doc.rect(marginX, body0 - rh, boxW, yy - (body0 - rh));
    x = marginX;
    colW.forEach((w, i) => { if (i > 0) doc.line(x, body0 - rh, x, yy); x += w; });
    return yy;
  };

  let y = marginTop;
  const pageFooterReserve = 12;

  if (style === 'saidurga' || style === 'boxed') {
    const isBoxed = style === 'boxed';
    const outerTop = y;
    setStroke(0.22);

    let bannerH = 13;
    if (showLogo && profile.logo && String(profile.logo).startsWith('data:image/')) bannerH = 17;
    doc.setFillColor(...headerBgRgb);
    doc.rect(marginX, y, boxW, bannerH, 'F');
    let by = y + 5.5;
    if (showLogo && profile.logo && String(profile.logo).startsWith('data:image/')) {
      try {
        const lFmt = String(profile.logo).includes('png') ? 'PNG' : 'JPEG';
        doc.addImage(profile.logo, lFmt, marginX + 3, y + 2, 18, 12);
      } catch { /* skip */ }
    }
    if (showBusinessName) {
      cellText(profile.businessName || 'Company', pageW / 2, by, { bold: true, size: 13.5, color: headingRgb, align: 'center' });
      by += 5.2;
    }
    cellText(docTitle, pageW / 2, by, { bold: true, size: 9.5, color: MUTED, align: 'center' });
    y += bannerH;
    doc.line(marginX, y, marginX + boxW, y);

    const metaStart = y;
    const splitX = marginX + boxW * 0.56;
    let sy = y + 4.2;
    const sx = marginX + 2.5;
    if (showBusinessName) { cellText(`M/s ${profile.businessName || ''}`, sx, sy, { bold: true, size: 9.0 }); sy += 3.8; }
    if (showBusinessAddress) {
      const addr = [profile.address, [profile.city, profile.state, profile.pin].filter(Boolean).join(', ')].filter(Boolean).join(', ');
      const al = doc.splitTextToSize(addr, boxW * 0.53);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.4); doc.setTextColor(...INK);
      doc.text(al, sx, sy); sy += al.length * 3.3;
    }
    if (showGSTIN && profile.gstin) { cellText(`GSTIN: ${profile.gstin}`, sx, sy, { bold: true, size: 7.4 }); sy += 3.4; }
    if (showState && profile.state) { cellText(`State: ${stateWithCode(profile.state, profile.gstin)}`, sx, sy, { size: 7.3 }); sy += 3.4; }
    if (profile.pan && isIndia) { cellText(`PAN: ${profile.pan}`, sx, sy, { size: 7.3 }); sy += 3.4; }
    if (showBusinessPhone && profile.phone) { cellText(`Mobile: ${profile.phone}`, sx, sy, { size: 7.3 }); sy += 3.3; }
    if (showBusinessEmail && profile.email) { cellText(`E-Mail: ${profile.email}`, sx, sy, { size: 7.3 }); sy += 3.3; }

    const metaRows = [];
    if (showInvoiceNumber) metaRows.push([`${typeConfig.label || 'Invoice'} No`, details.invoiceNumber || '']);
    if (showInvoiceDate) metaRows.push(['Date', shortDate(details.invoiceDate)]);
    if (showDueDate && details.dueDate) metaRows.push(['Due Date', shortDate(details.dueDate)]);
    if (details.workOrderNo || details.buyerOrderNo) metaRows.push(['Order / WO No', details.workOrderNo || details.buyerOrderNo]);
    if (details.periodStart || details.periodEnd) metaRows.push(['Bill Period', `${details.periodStart || '—'} to ${details.periodEnd || '—'}`]);
    if (invoiceType === 'credit-note' && details.originalInvoiceRef) metaRows.push(['Against Invoice', details.originalInvoiceRef]);
    if (isIndia && showGST && (invoiceType === 'tax-invoice' || invoiceType === 'credit-note')) {
      metaRows.push(['Reverse Charge', invoiceOptions.reverseCharge ? 'Yes' : 'No']);
    }

    const metaRowH = Math.max(5.8, (sy - metaStart + 2) / Math.max(metaRows.length, 1));
    let my = y;
    metaRows.forEach(([k, v], i) => {
      if (i > 0) { setStroke(0.18); doc.line(splitX, my, marginX + boxW, my); }
      cellText(`${k}:`, splitX + 2, my + metaRowH * 0.68, { bold: true, size: 7.2 });
      cellText(String(v || ''), marginX + boxW - 2, my + metaRowH * 0.68, { size: 7.5, align: 'right' });
      my += metaRowH;
    });
    const metaH = Math.max(sy - metaStart + 2, my - metaStart, 22);
    setStroke(0.22);
    doc.line(splitX, metaStart, splitX, metaStart + metaH);
    doc.line(marginX, metaStart + metaH, marginX + boxW, metaStart + metaH);
    y = metaStart + metaH;

    const partyStart = y;
    const midX = marginX + boxW * 0.50;
    doc.setFillColor(...headerBgRgb);
    doc.rect(marginX, y, boxW, 5.2, 'F');
    setStroke(0.22);
    doc.line(marginX, y + 5.2, marginX + boxW, y + 5.2);
    cellText('BILL TO', marginX + 2.5, y + 3.6, { bold: true, size: 7.5, color: headingRgb });
    cellText('SHIP TO', midX + 2.5, y + 3.6, { bold: true, size: 7.5, color: headingRgb });

    let py = y + 8.8, qy = y + 8.8;
    cellText(client.name || '', marginX + 2.5, py, { bold: true, size: 8.8 }); py += 3.7;
    if (showClientAddress && client.address) {
      const cl = doc.splitTextToSize(String(client.address), boxW * 0.47);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.4); doc.text(cl, marginX + 2.5, py); py += cl.length * 3.3;
    }
    if (client.city || client.pin) { cellText([client.city, client.pin].filter(Boolean).join(' - '), marginX + 2.5, py, { size: 7.4 }); py += 3.3; }
    if (showState && client.state) { cellText(`State: ${stateWithCode(client.state, client.gstin)}`, marginX + 2.5, py, { size: 7.3 }); py += 3.3; }
    if (showGSTIN && client.gstin) { cellText(`GSTIN: ${client.gstin}`, marginX + 2.5, py, { bold: true, size: 7.3 }); py += 3.3; }
    if (showClientPhone && client.phone) { cellText(`Ph: ${client.phone}`, marginX + 2.5, py, { size: 7.2 }); py += 3.2; }
    if (showClientEmail && client.email) { cellText(`E-Mail: ${client.email}`, marginX + 2.5, py, { size: 7.2 }); py += 3.2; }

    if (shipTo && (shipTo.name || shipTo.address)) {
      cellText(shipTo.name || client.name || '', midX + 2.5, qy, { bold: true, size: 8.5 }); qy += 3.7;
      if (shipTo.address) {
        const sl = doc.splitTextToSize(String(shipTo.address), boxW * 0.47);
        doc.setFont(fontFam, 'normal'); doc.setFontSize(7.4); doc.text(sl, midX + 2.5, qy); qy += sl.length * 3.3;
      }
      if (shipTo.city || shipTo.pin) { cellText([shipTo.city, shipTo.pin].filter(Boolean).join(' - '), midX + 2.5, qy, { size: 7.4 }); qy += 3.3; }
      if (shipTo.state) { cellText(`State: ${stateWithCode(shipTo.state, '')}`, midX + 2.5, qy, { size: 7.3 }); qy += 3.3; }
    } else {
      cellText(client.name || 'Same as billing address', midX + 2.5, qy, { bold: Boolean(client.name), size: 8.2 }); qy += 3.7;
      if (showClientAddress && client.address) {
        const sl = doc.splitTextToSize(String(client.address), boxW * 0.47);
        doc.setFont(fontFam, 'normal'); doc.setFontSize(7.4); doc.text(sl, midX + 2.5, qy); qy += sl.length * 3.3;
      }
    }
    if (showPlaceOfSupply && (details.placeOfSupply || client.state)) {
      cellText(`Place of Supply: ${stateWithCode(details.placeOfSupply || client.state, client.gstin)}`, midX + 2.5, qy, { bold: true, size: 7.3 }); qy += 3.5;
    }
    const partyH = Math.max(py, qy) - partyStart + 2;
    setStroke(0.22);
    doc.line(midX, partyStart, midX, partyStart + partyH);
    doc.line(marginX, partyStart + partyH, marginX + boxW, partyStart + partyH);
    y = partyStart + partyH;

    if (details.workDetails && String(details.workDetails).trim()) {
      const wdLines = doc.splitTextToSize(`Work Details: ${details.workDetails}`, boxW - 5);
      const wdH = Math.max(6.5, wdLines.length * 3.4 + 2.5);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.5); doc.setTextColor(...INK);
      doc.text(wdLines, marginX + 2.5, y + 4.2);
      setStroke(0.22);
      doc.line(marginX, y + wdH, marginX + boxW, y + wdH);
      y += wdH;
    }

    const cols = [{ key: 'sno', label: 'SI', w: 9, align: 'center' }, { key: 'desc', label: 'Description of Goods / Services', w: isBoxed ? 72 : 52, align: 'left' }];
    if (showHSN) cols.push({ key: 'hsn', label: 'HSN/SAC', w: 18, align: 'center' });
    if (isBoxed && showItemQty && showItemUnit) cols.push({ key: 'unit', label: 'UNIT', w: 14, align: 'center' });
    if (showItemQty) cols.push({ key: 'qty', label: 'QTY', w: 15, align: isBoxed ? 'center' : 'right' });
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

    const hH = 7.0;
    doc.setFillColor(...headerBgRgb);
    doc.rect(marginX, y, boxW, hH, 'F');
    setStroke(0.22);
    doc.line(marginX, y + hH, marginX + boxW, y + hH);
    let cx = marginX;
    cols.forEach((c, i) => {
      if (i > 0) doc.line(cx, y, cx, y + hH);
      const tx = c.align === 'right' ? cx + c.w - 1.5 : (c.align === 'center' ? cx + c.w / 2 : cx + 1.5);
      cellText(c.label, tx, y + 4.7, { bold: true, size: 6.8, color: headingRgb, align: c.align });
      cx += c.w;
    });
    y += hH;
    const tblStart = y;

    const totalsBlockRows = (showSubtotal ? 1 : 0) + taxRowsList.length + (showAmountCol ? 1 : 0) + (tdsAmount > 0 ? 1 : 0);
    const estTotalsH = isDeliveryChallan ? 0 : Math.max(totalsBlockRows * 6.0, showAmountWords ? 14 : 8);
    const estWordsH = (!isBoxed && showAmountWords && !isDeliveryChallan) ? 8 : 0;
    const leftBankLines = (showBankDetails && (acct.bankName || profile.bankName)) ? 5 : 0;
    const estBankQrH = (leftBankLines * 3.4 + (leftBankLines ? 5 : 0)) + (qrDataUrl ? 17 : 0);
    const termsText = showTerms ? stripHtml(customTerms) : '';
    const notesText = showNotes ? stripHtml(customNotes) : '';
    const termsLines = termsText ? doc.splitTextToSize(termsText, boxW * 0.54) : [];
    const notesLines = notesText ? doc.splitTextToSize(notesText, boxW * 0.54) : [];
    const estLeftFooterH = Math.max(
      28,
      (termsLines.length ? Math.min(termsLines.length, 9) * 3.1 + 6 : 0) +
      (notesLines.length ? Math.min(notesLines.length, 4) * 3.1 + 5 : 0) +
      (showDeclaration && isIndia ? 11 : 0) +
      (showCustomerSeal ? 12 : 0)
    );
    const estRightFooterH = Math.max(estBankQrH + measureSignatureHeight() + 6, 40);
    const estFooterH = Math.max(estLeftFooterH, estRightFooterH);
    const targetTableBottom = pageH - marginBottom - pageFooterReserve - estTotalsH - estWordsH - estFooterH - 2;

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
      const dLines = doc.splitTextToSize(full, dCol.w - 3);
      const rH = Math.max(6.8, dLines.length * 3.5 + 2.2);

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
        cellText(map[c.key] ?? '', tx, y + 4.3, { bold: c.key === 'amt', size: 7.2, align: c.align });
        x0 += c.w;
      });
      setStroke(0.18);
      doc.line(marginX, y + rH, marginX + boxW, y + rH);
      y += rH;
    });

    if (y < targetTableBottom) {
      if (isBoxed) {
        while (y + 6.5 <= targetTableBottom) {
          setStroke(0.16);
          doc.line(marginX, y + 6.5, marginX + boxW, y + 6.5);
          y += 6.5;
        }
      }
      y = Math.max(y, targetTableBottom);
    }

    setStroke(0.22);
    doc.line(marginX, y, marginX + boxW, y);
    let vx = marginX;
    cols.forEach((c, i) => { if (i > 0) doc.line(vx, tblStart, vx, y); vx += c.w; });

    if (!isDeliveryChallan) {
      const totStart = y;
      const tSplit = marginX + boxW * 0.56;
      const tRows = [];
      if (showSubtotal) tRows.push([isBoxed ? 'Subtotal' : 'Taxable Value', fmtAmt(subTotal), false]);
      if (totalDiscount > 0) tRows.push(['Discount', `- ${fmtAmt(totalDiscount)}`, false]);
      taxRowsList.forEach(([k, v]) => tRows.push([k, v, false]));
      if (showAmountCol) tRows.push([invoiceType === 'credit-note' ? 'Credit Amount' : 'Grand Total', `${curSym} ${fmtAmt(grandTotal)}`, true]);
      if (tdsAmount > 0) tRows.push([`Less: TDS (${invoiceOptions.tdsSection || ''}) · Net Recv.`, `${curSym} ${fmtAmt(netReceivable)}`, false]);

      const wordsLines = showAmountWords ? doc.splitTextToSize(wordsOf(grandTotal), boxW * 0.53) : [];
      const totH = Math.max((showAmountWords ? wordsLines.length * 3.6 + 8 : 8), tRows.length * 6.0, 15);
      setStroke(0.22);
      doc.line(tSplit, totStart, tSplit, totStart + totH);
      doc.line(marginX, totStart + totH, marginX + boxW, totStart + totH);

      if (showAmountWords) {
        cellText('AMOUNT IN WORDS:', marginX + 2.5, totStart + 4.2, { bold: true, size: 7.2 });
        cellText(wordsLines, marginX + 2.5, totStart + 8.2, { italic: true, size: 7.6 });
      }
      const step = totH / Math.max(tRows.length, 1);
      tRows.forEach(([k, v, bold], idx) => {
        const ry = totStart + idx * step;
        if (idx > 0) { setStroke(0.18); doc.line(tSplit, ry, marginX + boxW, ry); }
        if (bold) { doc.setFillColor(...headerBgRgb); doc.rect(tSplit, ry, boxW * 0.44, step, 'F'); }
        cellText(k, tSplit + 2, ry + step * 0.66, { bold, size: bold ? 8.3 : 7.4 });
        cellText(v, marginX + boxW - 2, ry + step * 0.66, { bold, size: bold ? 8.3 : 7.4, align: 'right' });
      });
      y = totStart + totH;
    }

    y = drawHsnSummary(y);

    const fStart = y;
    const fSplit = marginX + boxW * 0.56;

    let ry = fStart + 1.5;
    ry = drawBankAndQr(fSplit + 2.5, ry, boxW * 0.44 - 5, false);
    ry = drawSignatureStack(marginX + boxW - 2.5, ry + 1);

    let ly = fStart + 4.0;
    if (termsLines.length) {
      cellText('TERMS & CONDITIONS:', marginX + 2.5, ly, { bold: true, size: 7.2, color: headingRgb });
      ly += 3.6;
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.6); doc.setTextColor(...MUTED);
      doc.text(termsLines.slice(0, 10), marginX + 2.5, ly);
      ly += Math.min(termsLines.length, 10) * 3.1 + 2;
    }
    if (notesLines.length) {
      cellText('NOTES:', marginX + 2.5, ly, { bold: true, size: 7.2, color: headingRgb });
      ly += 3.6;
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.6); doc.setTextColor(...MUTED);
      doc.text(notesLines.slice(0, 5), marginX + 2.5, ly);
      ly += Math.min(notesLines.length, 5) * 3.1 + 2;
    }
    if (showDeclaration && isIndia) {
      cellText('Declaration:', marginX + 2.5, ly, { bold: true, size: 7.0 });
      ly += 3.3;
      const declLines = doc.splitTextToSize('Certified that the particulars given above are true and correct and the amount indicated represents the price actually charged.', boxW * 0.53);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.4); doc.setTextColor(...MUTED);
      doc.text(declLines, marginX + 2.5, ly);
      ly += declLines.length * 3.0 + 3;
    }
    if (showCustomerSeal) {
      ly = Math.max(ly + 4, ry - 8);
      cellText("Customer's Seal and Signature", marginX + 2.5, ly, { bold: true, size: 7.0, color: MUTED });
      ly += 3;
    }

    const fH = Math.max(ly - fStart + 2, ry - fStart + 2, 34);
    setStroke(0.22);
    doc.line(fSplit, fStart, fSplit, fStart + fH);
    const contentBottom = fStart + fH;
    doc.rect(marginX, outerTop, boxW, contentBottom - outerTop);
  } else if (style === 'tally') {
    setStroke(0.22);
    cellText(docTitle, pageW / 2, y + 4.5, { bold: true, size: 11.5, color: headingRgb, align: 'center' });
    y += 7;
    const outerTop = y;
    const midX = marginX + boxW * 0.50;
    const refW = boxW * 0.25;

    let ly = y + 4.2;
    if (showBusinessName) { cellText(profile.businessName || '', marginX + 2.5, ly, { bold: true, size: 9.5 }); ly += 4.0; }
    if (showBusinessAddress && profile.address) {
      const al = doc.splitTextToSize([profile.address, profile.city, profile.pin].filter(Boolean).join(', '), boxW * 0.47);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.4); doc.setTextColor(...INK);
      doc.text(al, marginX + 2.5, ly); ly += al.length * 3.3;
    }
    if (showGSTIN && profile.gstin) { cellText(`GSTIN/UIN: ${profile.gstin}`, marginX + 2.5, ly, { bold: true, size: 7.4 }); ly += 3.3; }
    if (showState && profile.state) { cellText(`State Name: ${stateWithCode(profile.state, profile.gstin)}`, marginX + 2.5, ly, { size: 7.3 }); ly += 3.3; }
    if (showBusinessPhone && profile.phone) { cellText(`Mobile: ${profile.phone}${profile.pan && isIndia ? ` | PAN: ${profile.pan}` : ''}`, marginX + 2.5, ly, { size: 7.3 }); ly += 3.3; }

    const refPairs = [
      ['Invoice No.', details.invoiceNumber || '', 'Dated', shortDate(details.invoiceDate)],
      ['Delivery Note', details.deliveryNote || '', 'Mode/Terms of Payment', details.paymentTerms || ''],
      ['Reference No. & Date.', details.referenceNo || '', 'Other References', details.otherReferences || ''],
      ["Buyer's Order No.", details.workOrderNo || details.buyerOrderNo || '', 'Dated', details.buyerOrderDate ? shortDate(details.buyerOrderDate) : ''],
      ['Dispatch Doc No.', details.dispatchDocNo || '', 'Delivery Note Date', details.deliveryNoteDate ? shortDate(details.deliveryNoteDate) : ''],
      ['Dispatched through', details.dispatchedThrough || '', 'Destination', details.destination || ''],
    ];
    const headerH = Math.max(ly - outerTop + 2, 34);
    const cellH = headerH / 4;
    for (let r = 0; r < 4; r++) {
      const ry = outerTop + r * cellH;
      const [k1, v1, k2, v2] = refPairs[r];
      setStroke(0.20);
      doc.rect(midX, ry, refW, cellH);
      doc.rect(midX + refW, ry, refW, cellH);
      cellText(k1, midX + 1.5, ry + 3.0, { size: 6.4, color: MUTED });
      cellText(v1, midX + 1.5, ry + 6.4, { bold: true, size: 7.4 });
      cellText(k2, midX + refW + 1.5, ry + 3.0, { size: 6.4, color: MUTED });
      cellText(v2, midX + refW + 1.5, ry + 6.4, { bold: true, size: 7.4 });
    }
    setStroke(0.22);
    doc.rect(marginX, outerTop, boxW * 0.50, headerH);
    y = outerTop + headerH;

    const bStart = y;
    let by = y + 4.0;
    cellText('Buyer (Bill to)', marginX + 2.5, by, { bold: true, size: 7.4, color: headingRgb }); by += 3.6;
    cellText(client.name || '', marginX + 2.5, by, { bold: true, size: 9.0 }); by += 3.6;
    if (showClientAddress && client.address) {
      const cl = doc.splitTextToSize([client.address, client.city, client.pin].filter(Boolean).join(', '), boxW * 0.47);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.4); doc.text(cl, marginX + 2.5, by); by += cl.length * 3.3;
    }
    if (showGSTIN && client.gstin) { cellText(`GSTIN/UIN: ${client.gstin}`, marginX + 2.5, by, { bold: true, size: 7.3 }); by += 3.3; }
    if (showState && client.state) { cellText(`State Name: ${stateWithCode(client.state, client.gstin)}`, marginX + 2.5, by, { size: 7.3 }); by += 3.3; }
    if (showPlaceOfSupply && (details.placeOfSupply || client.state)) {
      cellText(`Place of Supply: ${stateWithCode(details.placeOfSupply || client.state, client.gstin)}`, marginX + 2.5, by, { size: 7.3 }); by += 3.3;
    }
    const buyerH = Math.max(by - bStart + 2, 18);
    const bCellH = buyerH / 2;
    for (let r = 0; r < 2; r++) {
      const ry = bStart + r * bCellH;
      const [k1, v1, k2, v2] = refPairs[4 + r];
      setStroke(0.20);
      doc.rect(midX, ry, refW, bCellH);
      doc.rect(midX + refW, ry, refW, bCellH);
      cellText(k1, midX + 1.5, ry + 3.0, { size: 6.4, color: MUTED });
      cellText(v1, midX + 1.5, ry + 6.4, { bold: true, size: 7.4 });
      cellText(k2, midX + refW + 1.5, ry + 3.0, { size: 6.4, color: MUTED });
      cellText(v2, midX + refW + 1.5, ry + 6.4, { bold: true, size: 7.4 });
    }
    setStroke(0.22);
    doc.rect(marginX, bStart, boxW * 0.50, buyerH);
    y = bStart + buyerH;

    if (details.workDetails) {
      doc.rect(marginX, y, boxW, 6.8);
      cellText(`Work Details: ${details.workDetails}`, marginX + 2.5, y + 4.5, { size: 7.5 });
      y += 6.8;
    }

    const cols = [{ key: 'sno', label: 'Sl No.', w: 12, align: 'center' }, { key: 'desc', label: 'Description of Services / Goods', w: 74, align: 'left' }];
    if (showHSN) cols.push({ key: 'hsn', label: 'HSN/SAC', w: 22, align: 'center' });
    if (showItemQty) cols.push({ key: 'qty', label: 'Quantity', w: 22, align: 'right' });
    if (showRateColumn) cols.push({ key: 'rate', label: 'Rate', w: 24, align: 'right' });
    if (showAmountCol) cols.push({ key: 'amt', label: 'Amount', w: 28, align: 'right' });
    const sumW = cols.reduce((s, c) => s + c.w, 0);
    cols.forEach(c => { c.w = (c.w / sumW) * boxW; });

    const hH = 7.2;
    doc.setFillColor(...headerBgRgb);
    doc.rect(marginX, y, boxW, hH, 'FD');
    let cx = marginX;
    cols.forEach((c, i) => {
      if (i) doc.line(cx, y, cx, y + hH);
      const tx = c.align === 'right' ? cx + c.w - 1.5 : (c.align === 'center' ? cx + c.w / 2 : cx + 1.5);
      cellText(c.label, tx, y + 4.8, { bold: true, size: 7.1, align: c.align });
      cx += c.w;
    });
    y += hH;
    const bodyStart = y;

    validItems.forEach((it, idx) => {
      const qty = Number(it.quantity) || 0, rate = Number(it.rate) || 0;
      const dCol = cols.find(c => c.key === 'desc');
      const dLines = doc.splitTextToSize(String(it.name || ''), dCol.w - 3);
      const rH = Math.max(6.8, dLines.length * 3.5 + 2.2);
      const map = { sno: String(idx + 1), desc: dLines, hsn: String(it.hsn || ''), qty: `${qty}${showItemUnit && it.unit ? ` ${it.unit}` : ''}`, rate: fmtAmt(rate), amt: fmtAmt(qty * rate) };
      let x0 = marginX;
      cols.forEach(c => {
        const tx = c.align === 'right' ? x0 + c.w - 1.5 : (c.align === 'center' ? x0 + c.w / 2 : x0 + 1.5);
        cellText(map[c.key] ?? '', tx, y + 4.4, { bold: c.key === 'amt' || c.key === 'desc', size: 7.4, align: c.align });
        x0 += c.w;
      });
      y += rH;
    });

    if (showAmountCol && !isDeliveryChallan) {
      const descRightX = marginX + cols[0].w + cols[1].w - 2;
      cellText(fmtAmt(subTotal), marginX + boxW - 2, y + 4.4, { bold: true, size: 7.4, align: 'right' });
      y += 6.2;
      taxRowsList.forEach(([lab, val]) => {
        cellText(lab, descRightX, y + 4.4, { bold: true, italic: true, size: 7.4, align: 'right' });
        cellText(val, marginX + boxW - 2, y + 4.4, { bold: true, size: 7.4, align: 'right' });
        y += 6.2;
      });
    }

    const tallyFooterH = Math.max(46, measureSignatureHeight() + (qrDataUrl ? 18 : 6) + 18);
    const tallyWordsH = (!isDeliveryChallan && showAmountWords) ? 9 : 0;
    const targetTallyTotalY = pageH - marginBottom - pageFooterReserve - tallyFooterH - tallyWordsH - 8;
    if (y < targetTallyTotalY) y = targetTallyTotalY;

    if (showAmountCol && !isDeliveryChallan) {
      setStroke(0.22);
      doc.line(marginX, y, marginX + boxW, y);
      const descRightX = marginX + cols[0].w + cols[1].w - 2;
      cellText('Total', descRightX, y + 5.0, { bold: true, size: 8.5, align: 'right' });
      cellText(`${curSym} ${fmtAmt(grandTotal)}`, marginX + boxW - 2, y + 5.0, { bold: true, size: 8.8, align: 'right' });
      y += 7.5;
    }
    setStroke(0.22);
    doc.rect(marginX, bodyStart, boxW, y - bodyStart);
    let vx = marginX;
    cols.forEach((c, i) => { if (i) doc.line(vx, bodyStart, vx, y); vx += c.w; });

    if (showAmountWords && !isDeliveryChallan) {
      doc.rect(marginX, y, boxW, 9);
      cellText('Amount Chargeable (in words)', marginX + 2.5, y + 3.4, { size: 6.7, color: MUTED });
      cellText(wordsOf(grandTotal), marginX + 2.5, y + 7.1, { bold: true, size: 7.8 });
      cellText('E. & O.E', marginX + boxW - 2, y + 7.1, { italic: true, size: 7.0, align: 'right' });
      y += 9;
    }

    y = drawHsnSummary(y);

    const fStart = y;
    const fMid = marginX + boxW * 0.50;
    const rightTopUsed = drawBankAndQr(fMid + 2.5, fStart + 1.5, boxW * 0.50 - 5, true);
    const topBandH = Math.max(rightTopUsed - fStart + 2, 24);
    const sigBottom = drawSignatureStack(marginX + boxW - 2.5, fStart + topBandH + 1);
    const fH = Math.max(sigBottom - fStart + 2, topBandH + 22);

    setStroke(0.22);
    doc.rect(marginX, fStart, boxW, fH);
    doc.line(fMid, fStart, fMid, fStart + fH);
    doc.line(marginX, fStart + topBandH, marginX + boxW, fStart + topBandH);

    if (showTerms && stripHtml(customTerms)) {
      cellText('Terms & Conditions', marginX + 2.5, fStart + 3.8, { bold: true, size: 7.3 });
      const tl = doc.splitTextToSize(stripHtml(customTerms), boxW * 0.47);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.5); doc.setTextColor(...MUTED);
      doc.text(tl.slice(0, 6), marginX + 2.5, fStart + 7.6);
    }
    if (showCustomerSeal) {
      cellText("Customer's Seal and Signature", marginX + 2.5, fStart + topBandH + 4.2, { size: 7.1, color: MUTED });
    }
  } else {
    const isModern = style === 'modern';
    const isMinimal = style === 'minimal';
    if (isModern) {
      doc.setFillColor(...headingRgb);
      doc.rect(0, 0, pageW, 28, 'F');
      cellText(docTitle, marginX, 12, { bold: true, size: 14, color: [255, 255, 255] });
      if (showBusinessName) cellText(profile.businessName || '', pageW - marginX, 10, { bold: true, size: 10, color: [255, 255, 255], align: 'right' });
      if (showBusinessAddress) cellText([profile.address, profile.city, profile.pin].filter(Boolean).join(', '), pageW - marginX, 15, { size: 7.4, color: [255, 255, 255], align: 'right' });
      if (showGSTIN && profile.gstin) cellText(`GSTIN: ${profile.gstin}`, pageW - marginX, 19.5, { size: 7.4, color: [255, 255, 255], align: 'right' });
      y = 33;
    } else if (isMinimal) {
      if (showBusinessName) cellText(profile.businessName || '', marginX, y + 4, { bold: true, size: 11.5 });
      cellText(docTitle, marginX + boxW, y + 4, { bold: true, size: 11, color: headingRgb, align: 'right' });
      y += 8; setStroke(0.35); doc.line(marginX, y, marginX + boxW, y); y += 4.5;
    } else {
      doc.setFillColor(...headingRgb);
      doc.rect(marginX, y, boxW, 2.0, 'F');
      y += 5.5;
      if (showBusinessName) cellText(profile.businessName || '', marginX, y + 3, { bold: true, size: 12 });
      cellText(docTitle, marginX + boxW, y + 3, { bold: true, size: 11, color: headingRgb, align: 'right' });
      y += 8;
      if (showBusinessAddress) { cellText([profile.address, profile.city, profile.state, profile.pin].filter(Boolean).join(', '), marginX, y, { size: 7.5 }); y += 4; }
      if (showGSTIN && profile.gstin) { cellText(`GSTIN: ${profile.gstin}`, marginX, y, { size: 7.5 }); y += 4; }
      y += 2; setStroke(0.22); doc.line(marginX, y, marginX + boxW, y); y += 4.5;
    }

    const metaBits = [];
    if (showInvoiceNumber) metaBits.push(`No: ${details.invoiceNumber || ''}`);
    if (showInvoiceDate) metaBits.push(`Date: ${shortDate(details.invoiceDate)}`);
    if (showDueDate && details.dueDate) metaBits.push(`Due: ${shortDate(details.dueDate)}`);
    if (showPlaceOfSupply && (details.placeOfSupply || client.state)) metaBits.push(`Place of Supply: ${details.placeOfSupply || client.state}`);
    cellText(metaBits.join('   ·   '), marginX, y + 3, { size: 7.8, color: MUTED });
    y += 7;

    cellText(`Bill To: ${client.name || ''}`, marginX, y + 3, { bold: true, size: 9.2 });
    y += 5;
    if (showClientAddress && client.address) {
      const cl = doc.splitTextToSize([client.address, client.city, client.state, client.pin].filter(Boolean).join(', '), boxW * 0.65);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(7.5); doc.text(cl, marginX, y + 2);
      y += cl.length * 3.4 + 2;
    }
    if (showGSTIN && client.gstin) { cellText(`GSTIN: ${client.gstin}`, marginX, y + 2, { size: 7.5 }); y += 5; }

    const cols = [{ key: 'sno', label: 'SI', w: 10, align: 'center' }, { key: 'desc', label: 'Description', w: 80, align: 'left' }];
    if (showHSN) cols.push({ key: 'hsn', label: 'HSN/SAC', w: 20, align: 'center' });
    if (showItemQty) cols.push({ key: 'qty', label: 'Qty', w: 20, align: 'right' });
    if (showRateColumn) cols.push({ key: 'rate', label: 'Rate', w: 24, align: 'right' });
    if (showAmountCol) cols.push({ key: 'amt', label: 'Amount', w: 26, align: 'right' });
    const sumW = cols.reduce((s, c) => s + c.w, 0);
    cols.forEach(c => { c.w = (c.w / sumW) * boxW; });

    setStroke(0.22);
    if (isModern) { doc.setFillColor(...headingRgb); doc.rect(marginX, y, boxW, 7, 'F'); }
    else { doc.setFillColor(...headerBgRgb); doc.rect(marginX, y, boxW, 7, 'FD'); }
    let cx = marginX;
    cols.forEach((c, i) => {
      if (i) doc.line(cx, y, cx, y + 7);
      const tx = c.align === 'right' ? cx + c.w - 1.5 : (c.align === 'center' ? cx + c.w / 2 : cx + 1.5);
      cellText(c.label, tx, y + 4.6, { bold: true, size: 7.4, color: isModern ? [255, 255, 255] : headingRgb, align: c.align });
      cx += c.w;
    });
    y += 7;
    const bodyStart = y;

    validItems.forEach((it, idx) => {
      const qty = Number(it.quantity) || 0, rate = Number(it.rate) || 0;
      const dCol = cols.find(c => c.key === 'desc');
      const dLines = doc.splitTextToSize(String(it.name || ''), dCol.w - 3);
      const rH = Math.max(6.8, dLines.length * 3.6 + 2);
      const map = { sno: String(idx + 1), desc: dLines, hsn: String(it.hsn || ''), qty: `${qty}${showItemUnit && it.unit ? ` ${it.unit}` : ''}`, rate: fmtAmt(rate), amt: fmtAmt(qty * rate) };
      let x0 = marginX;
      cols.forEach(c => {
        const tx = c.align === 'right' ? x0 + c.w - 1.5 : (c.align === 'center' ? x0 + c.w / 2 : x0 + 1.5);
        cellText(map[c.key] ?? '', tx, y + 4.2, { size: 7.6, align: c.align, bold: c.key === 'amt' });
        x0 += c.w;
      });
      setStroke(0.18); doc.line(marginX, y + rH, marginX + boxW, y + rH);
      y += rH;
    });

    const cleanFooterReserve = Math.max(68, measureSignatureHeight() + 34);
    const targetCleanBottom = pageH - marginBottom - pageFooterReserve - cleanFooterReserve;
    if (y < targetCleanBottom) y = targetCleanBottom;

    setStroke(0.22);
    doc.rect(marginX, bodyStart, boxW, y - bodyStart);
    let vx = marginX;
    cols.forEach((c, i) => { if (i) doc.line(vx, bodyStart, vx, y); vx += c.w; });
    y += 3;

    if (!isDeliveryChallan) {
      const tX = marginX + boxW * 0.58;
      const tRows = [];
      if (showSubtotal) tRows.push(['Subtotal', fmtAmt(subTotal), false]);
      taxRowsList.forEach(([k, v]) => tRows.push([k, v, false]));
      if (showAmountCol) tRows.push(['Grand Total', `${curSym} ${fmtAmt(grandTotal)}`, true]);
      const totH = tRows.length * 6.5;
      setStroke(0.22);
      doc.rect(tX, y, boxW * 0.42, totH);
      tRows.forEach(([k, v, bold], idx) => {
        const ry = y + idx * 6.5;
        if (idx) doc.line(tX, ry, marginX + boxW, ry);
        if (bold) { doc.setFillColor(...headerBgRgb); doc.rect(tX, ry, boxW * 0.42, 6.5, 'F'); }
        cellText(k, tX + 2, ry + 4.3, { bold, size: bold ? 8.5 : 7.6 });
        cellText(v, marginX + boxW - 2, ry + 4.3, { bold, size: bold ? 8.5 : 7.6, align: 'right' });
      });
      if (showAmountWords) {
        cellText('Amount in Words:', marginX, y + 4.0, { bold: true, size: 7.4 });
        const wl = doc.splitTextToSize(wordsOf(grandTotal), boxW * 0.54);
        doc.setFont(fontFam, 'italic'); doc.setFontSize(7.5); doc.text(wl, marginX, y + 8.0);
      }
      y += Math.max(totH, 14) + 3;
    }

    const footBlockStart = y;
    const leftEnd = drawBankAndQr(marginX, footBlockStart, boxW * 0.54, false);
    if (showTerms && stripHtml(customTerms)) {
      const ty = leftEnd + 2;
      cellText('Terms & Conditions', marginX, ty + 3, { bold: true, size: 7.4 });
      const tl = doc.splitTextToSize(stripHtml(customTerms), boxW * 0.54);
      doc.setFont(fontFam, 'normal'); doc.setFontSize(6.8); doc.setTextColor(...MUTED);
      doc.text(tl.slice(0, 8), marginX, ty + 7);
    }
    drawSignatureStack(marginX + boxW, footBlockStart);
  }

  for (const sec of (extraSections || [])) {
    const body = stripHtml(sec?.content || '');
    if (!sec?.title && !body) continue;
    doc.addPage();
    let ey = marginTop + 8;
    cellText(String(sec.title || 'Annexure'), marginX, ey, { bold: true, size: 11, color: headingRgb });
    ey += 6;
    doc.setFont(fontFam, 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK);
    doc.text(doc.splitTextToSize(body, boxW), marginX, ey);
  }

  const totalPages = doc.getNumberOfPages() - startPage + 1;
  for (let p = startPage; p < startPage + totalPages; p++) {
    doc.setPage(p);
    if (p > startPage && ps.pageHeaderEnabled && profile.businessName) {
      cellText(`${profile.businessName} — ${docTitle} (${details.invoiceNumber || ''})`, marginX, 6.5, { bold: true, size: 8.5, color: headingRgb });
      setStroke(0.20);
      doc.line(marginX, 8, pageW - marginX, 8);
    }
    const footY = pageH - Math.max(7, marginBottom);
    setStroke(0.18);
    doc.line(marginX, footY - 4.5, marginX + boxW, footY - 4.5);
    cellText(`Not a certificate-based digital signature. This is a Computer Generated ${typeConfig.label || 'Document'}.`, pageW / 2, footY - 1.8, { size: 6.0, color: [100, 116, 139], align: 'center' });
    if (shaHex) {
      cellText(`SHA-256: ${shaHex}`, pageW / 2, footY + 1.4, { size: 5.4, color: [100, 116, 139], align: 'center' });
    }
    if (ps.pageNumbersEnabled && totalPages > 1) {
      cellText(`Page ${p - startPage + 1} of ${totalPages}`, pageW - marginX, footY - 1.8, { size: 6.5, color: [100, 116, 139], align: 'right' });
    }
  }

  return doc;
}

// ============================================================================
// Native Vector Purchase Order PDF Builder
// Includes CGST/SGST vs IGST split, invoice-style signature block, and footer SHA-256
// ============================================================================
export async function buildVectorPurchaseOrderPdf({ po = {}, profile = {}, printSettings = null }) {
  const { jsPDF } = await import('jspdf');
  const ps = printSettings || getPrintSettings();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  const pageW = 210, pageH = 297, marginX = 10, boxW = pageW - marginX * 2;
  const fontFam = ['helvetica', 'times', 'courier'].includes(ps.pdfFontFamily) ? ps.pdfFontFamily : 'helvetica';
  const fmtAmt = (n) => formatNumber(Number(n) || 0, { ...ps, decimalPlaces: 2 });

  const hexToRgb = (hex, fallback = [30, 64, 175]) => {
    const m = String(hex || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : fallback;
  };
  const accentHex = ps.userColorsEnabled ? ps.pdfAccent : '#1e40af';
  const accentRgb = hexToRgb(accentHex, [30, 64, 175]);
  const headerBgRgb = ps.userColorsEnabled ? hexToRgb(ps.pdfHeaderBg, [241, 245, 249]) : [241, 245, 249];

  let y = 10;
  doc.setFillColor(...accentRgb);
  doc.rect(marginX, y, boxW, 2, 'F');
  y += 2.5;
  doc.setFillColor(...headerBgRgb);
  doc.rect(marginX, y, boxW, 8, 'F');
  doc.setDrawColor(30, 41, 59);
  doc.setLineWidth(0.28);
  doc.rect(marginX, y, boxW, 8);
  doc.setFont(fontFam, 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...accentRgb);
  doc.text('PURCHASE ORDER', pageW / 2, y + 5.5, { align: 'center' });
  y += 8;

  const topStart = y, midX = marginX + boxW * 0.54;
  let ly = y + 4.5;
  doc.setFont(fontFam, 'bold'); doc.setFontSize(10); doc.setTextColor(15, 23, 42);
  doc.text(String(profile.businessName || 'Buyer'), marginX + 2.5, ly);
  ly += 4.2;
  doc.setFont(fontFam, 'normal'); doc.setFontSize(8);
  const bAddr = [profile.address, [profile.city, profile.state, profile.pin].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  if (bAddr) {
    const lines = doc.splitTextToSize(bAddr, boxW * 0.54 - 5);
    doc.text(lines, marginX + 2.5, ly);
    ly += lines.length * 3.6;
  }
  if (profile.gstin) { doc.setFont(fontFam, 'bold'); doc.text(`GSTIN: ${profile.gstin}`, marginX + 2.5, ly); ly += 3.6; doc.setFont(fontFam, 'normal'); }
  if (profile.phone || profile.email) { doc.text([profile.phone, profile.email].filter(Boolean).join(' · '), marginX + 2.5, ly); ly += 3.6; }

  const meta = [
    ['PO Number', po.poNumber || po.id || ''],
    ['PO Date', formatDate(po.date || po.poDate, ps)],
    ['Delivery Date', po.deliveryDate ? formatDate(po.deliveryDate, ps) : '—'],
    ['Status', String(po.status || 'issued').toUpperCase()],
  ];
  const metaH = meta.length * 6.5;
  const topH = Math.max(ly - topStart + 2, metaH);
  doc.rect(marginX, topStart, boxW, topH);
  doc.line(midX, topStart, midX, topStart + topH);
  meta.forEach(([k, v], i) => {
    const ry = topStart + i * 6.5;
    if (i > 0) doc.line(midX, ry, marginX + boxW, ry);
    doc.setFont(fontFam, 'normal'); doc.setFontSize(7.2); doc.setTextColor(71, 85, 105);
    doc.text(k, midX + 2, ry + 4.3);
    doc.setFont(fontFam, 'bold'); doc.setFontSize(8); doc.setTextColor(15, 23, 42);
    doc.text(String(v), marginX + boxW - 2, ry + 4.3, { align: 'right' });
  });
  y = topStart + topH;

  const partyStart = y;
  let sy = y + 4, dy = y + 4;
  doc.setFont(fontFam, 'bold'); doc.setFontSize(7.5); doc.setTextColor(...accentRgb);
  doc.text('SUPPLIER DETAILS (TO)', marginX + 2.5, sy);
  doc.text('DELIVERY DETAILS (SHIP TO)', midX + 2.5, dy);
  sy += 4; dy += 4;
  doc.setFont(fontFam, 'bold'); doc.setFontSize(9); doc.setTextColor(15, 23, 42);
  doc.text(String(po.vendorName || po.supplierName || ''), marginX + 2.5, sy);
  doc.text(String(po.shipToName || profile.businessName || ''), midX + 2.5, dy);
  sy += 4; dy += 4;
  doc.setFont(fontFam, 'normal'); doc.setFontSize(8);
  const sLines = doc.splitTextToSize([po.vendorAddress, po.vendorPhone ? `Phone: ${po.vendorPhone}` : '', po.vendorGstin ? `GSTIN: ${po.vendorGstin}` : ''].filter(Boolean).join('\n'), boxW * 0.54 - 5);
  const dLines = doc.splitTextToSize([po.site ? `Site: ${po.site}` : '', po.deliveryAddress || bAddr].filter(Boolean).join('\n'), boxW * 0.46 - 5);
  doc.text(sLines, marginX + 2.5, sy);
  doc.text(dLines, midX + 2.5, dy);
  const partyH = Math.max(sy + sLines.length * 3.6 - partyStart + 2, dy + dLines.length * 3.6 - partyStart + 2);
  doc.rect(marginX, partyStart, boxW, partyH);
  doc.line(midX, partyStart, midX, partyStart + partyH);
  y = partyStart + partyH;

  if (po.subject) {
    doc.rect(marginX, y, boxW, 6.5);
    doc.setFont(fontFam, 'bold'); doc.setFontSize(8);
    doc.text(`Subject: ${po.subject}`, marginX + 2.5, y + 4.3);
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

  doc.setFillColor(...headerBgRgb);
  doc.rect(marginX, y, boxW, 7.5, 'FD');
  let cx = marginX;
  doc.setFont(fontFam, 'bold'); doc.setFontSize(7.2); doc.setTextColor(...accentRgb);
  cols.forEach((c, idx) => {
    if (idx > 0) doc.line(cx, y, cx, y + 7.5);
    const tx = c.align === 'right' ? cx + c.w - 1.5 : (c.align === 'center' ? cx + c.w / 2 : cx + 1.5);
    doc.text(c.label, tx, y + 4.8, { align: c.align });
    cx += c.w;
  });
  doc.setTextColor(15, 23, 42);
  y += 7.5;
  const bodyStart = y;

  (po.items || []).forEach((it, idx) => {
    const qty = Number(it.quantity ?? it.qty) || 0;
    const rate = Number(it.rate) || 0;
    const amt = Number(it.amount) || qty * rate;
    const dLines = doc.splitTextToSize(String(it.description || it.name || ''), cols[1].w - 3);
    const rH = Math.max(6.5, dLines.length * 3.8 + 2.5);
    const vals = [String(idx + 1), dLines, String(it.hsn || it.sac || ''), String(it.unit || 'Nos'), String(qty), fmtAmt(rate), fmtAmt(amt)];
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

  doc.rect(marginX, bodyStart, boxW, y - bodyStart);
  cx = marginX;
  cols.forEach((c, idx) => { if (idx > 0) doc.line(cx, bodyStart, cx, y); cx += c.w; });

  const sub = Number(po.subtotal) || (po.items || []).reduce((s, it) => s + (Number(it.quantity ?? it.qty) || 0) * (Number(it.rate) || 0), 0);
  const gst = Number(po.taxAmount ?? po.gstAmount) || 0;
  const grand = Number(po.totalAmount ?? po.grandTotal) || (sub + gst);
  const rate = Number(po.taxRate) || 0;
  const vState = String(po.vendorState || '').trim().toLowerCase();
  const hState = String(profile.state || '').trim().toLowerCase();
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
  const termsText = po.terms || '1. Please quote PO number on all invoices and delivery challans.\n2. Goods/services subject to inspection and approval.\n3. Payment as per agreed terms.';
  const tLines = doc.splitTextToSize(termsText, fLeftW - 4);
  const rowStep = 6.5;
  const fH = Math.max(totRows.length * rowStep, tLines.length * 3.6 + 8);
  const actualStep = fH / totRows.length;

  doc.rect(marginX, fStart, boxW, fH);
  doc.line(fMidX, fStart, fMidX, fStart + fH);
  doc.setFont(fontFam, 'bold'); doc.setFontSize(7.5); doc.setTextColor(...accentRgb);
  doc.text('Terms & Conditions', marginX + 2, fStart + 4);
  doc.setFont(fontFam, 'normal'); doc.setFontSize(7.2); doc.setTextColor(51, 65, 85);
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
    doc.setTextColor(isBold ? accentRgb[0] : 15, isBold ? accentRgb[1] : 23, isBold ? accentRgb[2] : 42);
    doc.text(lbl, fMidX + 2, ry + actualStep * 0.68);
    doc.text(val, marginX + boxW - 2, ry + actualStep * 0.68, { align: 'right' });
  });
  y = fStart + fH + 5;

  if (ps.signatureShow !== false) {
    doc.setFont(fontFam, 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(15, 23, 42);
    doc.text(`For ${profile.businessName || ''}`, marginX + boxW - 2, y + 3, { align: 'right' });

    if (ps.signatureImage && String(ps.signatureImage).startsWith('data:image/')) {
      try {
        const sFmt = String(ps.signatureImage).includes('png') ? 'PNG' : 'JPEG';
        doc.addImage(ps.signatureImage, sFmt, marginX + boxW - 28, y + 5, 25, 9);
      } catch { /* skip */ }
    }

    const sigBoxW = 48;
    const sigBoxH = 14.5;
    const sigBoxX = marginX + boxW - sigBoxW - 2;
    const sigBoxY = y + 15.5;
    doc.setDrawColor(22, 163, 74);
    doc.setFillColor(240, 253, 244);
    doc.setLineWidth(0.25);
    doc.rect(sigBoxX, sigBoxY, sigBoxW, sigBoxH, 'FD');

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(21, 128, 61);
    doc.text('Signature Valid', sigBoxX + 1.8, sigBoxY + 3.2);

    doc.setFont(fontFam, 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(51, 65, 85);
    const stampDt = new Date().toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    doc.text(`Digitally signed by: ${String(profile.businessName || '').slice(0, 24)}`, sigBoxX + 1.8, sigBoxY + 6.3);
    doc.text(`Date: ${stampDt}`, sigBoxX + 1.8, sigBoxY + 9.2);
    doc.text(`Location: ${profile.state || 'India'}`, sigBoxX + 1.8, sigBoxY + 12.0);

    doc.setFont(fontFam, 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(ps.signatureName || 'Authorized Signatory', marginX + boxW - 2, sigBoxY + sigBoxH + 4, { align: 'right' });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 13, pageW - marginX, pageH - 13);

    doc.setFont(fontFam, 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(100, 116, 139);
    doc.text('Not a certificate-based digital signature. This is a Computer Generated Purchase Order.', pageW / 2, pageH - 9.5, { align: 'center' });
    if (po.fingerprint) {
      doc.text(`SHA-256: ${po.fingerprint}`, pageW / 2, pageH - 6, { align: 'center' });
    }
    if (ps.pageNumbersEnabled && totalPages > 1) {
      doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 6, { align: 'right' });
    }
  }

  return doc;
}


