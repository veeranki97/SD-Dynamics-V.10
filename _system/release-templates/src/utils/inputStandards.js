// Global input standards: native Windows/browser spellchecker + industry-standard
// smart capitalization applied cleanly on blur without disrupting typing or cursor position.
// Opt out on any individual element via `data-no-autocap="true"` or override mode via
// `data-capitalize="title|sentence|uppercase|lowercase|none"`.

const NON_TEXT_TYPES = new Set([
  'password', 'number', 'range', 'date', 'datetime-local', 'month', 'week', 'time',
  'color', 'file', 'checkbox', 'radio', 'hidden', 'submit', 'button', 'reset', 'image',
  'tel',
]);

// Explicit whitelist of genuine acronyms that stay ALL CAPS in Title Case names.
const KNOWN_ACRONYMS = new Set([
  'BHEL', 'NTPC', 'SBI', 'HDFC', 'ICICI', 'AXIS', 'PNB', 'BOB', 'IOCL', 'BPCL', 'HPCL',
  'ONGC', 'SAIL', 'GAIL', 'NHPC', 'PGCIL', 'SECI', 'IREDA', 'PSU', 'SEZ', 'LLP', 'LLC',
  'PLC', 'OPC', 'HUF', 'AOP', 'BOI', 'NGO', 'AMC', 'GST', 'GSTIN', 'PAN', 'TAN', 'CIN',
  'DIN', 'HSN', 'SAC', 'IFSC', 'SWIFT', 'UPI', 'NEFT', 'RTGS', 'IMPS', 'TDS', 'TCS',
  'MSME', 'LUT', 'ERP', 'CRM', 'HQ', 'IT', 'HR', 'AC', 'TV', 'PC', 'LED', 'UPS', 'CCTV',
  'HVAC', 'DG', 'ROI', 'PDF', 'ID', 'PO', 'WO', 'DC', 'PI', 'CN', 'DN', 'II', 'III', 'IV',
  'IS', 'ISO', 'BIS', 'MNRE', 'AP', 'TS', 'TN', 'KA', 'KL', 'MH', 'GJ', 'RJ', 'UP', 'MP',
  'WB', 'DL', 'PB', 'OD', 'UK', 'HP', 'JK', 'CG', 'JH', 'BR', 'AS', 'GA', 'EPC', 'O&M',
  'MW', 'KW', 'KWP', 'MWP', 'KVA', 'MVA', 'HT', 'LT',
]);

// Words kept lowercase inside Title Case phrases (unless they are the first word).
const MINOR_WORDS = new Set(['of', 'and', 'or', 'for', 'in', 'on', 'at', 'to', 'by', 'with', 'a', 'an', 'the', 'as', 'per', 'from']);

// Always keep standard casing for these Indian business / tax tokens.
const CANONICAL_TOKENS = {
  'm/s': 'M/s',
  'm/s.': 'M/s.',
  'pvt': 'Pvt',
  'pvt.': 'Pvt.',
  'ltd': 'Ltd',
  'ltd.': 'Ltd.',
  'llp': 'LLP',
  'llc': 'LLC',
  'inc': 'Inc',
  'inc.': 'Inc.',
  'co.': 'Co.',
  'c/o': 'C/o',
  's/o': 'S/o',
  'd/o': 'D/o',
  'w/o': 'W/o',
  'po': 'PO',
  'wo': 'WO',
  'dc': 'DC',
  'pi': 'PI',
  'cn': 'CN',
  'dn': 'DN',
  'amc': 'AMC',
  'gst': 'GST',
  'gstin': 'GSTIN',
  'igst': 'IGST',
  'cgst': 'CGST',
  'sgst': 'SGST',
  'utgst': 'UTGST',
  'pan': 'PAN',
  'tan': 'TAN',
  'cin': 'CIN',
  'din': 'DIN',
  'hsn': 'HSN',
  'sac': 'SAC',
  'ifsc': 'IFSC',
  'swift': 'SWIFT',
  'upi': 'UPI',
  'neft': 'NEFT',
  'rtgs': 'RTGS',
  'imps': 'IMPS',
  'tds': 'TDS',
  'tcs': 'TCS',
  'sez': 'SEZ',
  'msme': 'MSME',
  'lut': 'LUT',
  'erp': 'ERP',
  'crm': 'CRM',
  'hq': 'HQ',
  'it': 'IT',
  'hr': 'HR',
  'ac': 'AC',
  'tv': 'TV',
  'pc': 'PC',
  'led': 'LED',
  'ups': 'UPS',
  'cctv': 'CCTV',
  'hvac': 'HVAC',
  'dg': 'DG',
  'roi': 'ROI',
  'pdf': 'PDF',
  'id': 'ID',
  'no.': 'No.',
  'ii': 'II',
  'iii': 'III',
  'iv': 'IV',
};

const LOWERCASE_HINT = /\b(e-?mail|url|website|webpage|uri|upi|vpa|smtp|imap|host|hostname|domain|webhook|slug)\b/i;
const UPPERCASE_HINT = /\b(gstin|gst\s*(no|num|number|id)|pan\b|ifsc|ifs\s*code|swift|bic|hsn|sac|udyam|msme|vehicle\s*(no|num|number)|irn\b|cin\b|tan\b|lut\b|uan\b|esic\b|epfo\b|pf\s*no)\b/i;
const NO_AUTOCAP_HINT = /\b(invoice\s*(no|num|number)|po\s*(no|num|number)|order\s*(no|num|number)|bill\s*(no|num|number)|voucher\s*(no|num|number)|receipt\s*(no|num|number)|challan\s*(no|num|number)|quote\s*(no|num|number)|quotation\s*(no|num|number)|work\s*order\s*(no|num|number)|wo\s*(no|num|number)|ref(erence)?\s*(no|num|number)?|utr\b|txn\b|transaction\s*id|account\s*(no|num|number)|a\/c\s*(no|num|number)|pin\s*code|pincode|zip\b|postal|phone|mobile|whatsapp|fax|otp\b|pass(word|phrase)?|secret|token|api\s*key|client\s*id|user\s*name|username|sku\b|barcode|serial|prefix|suffix|ack\b|e-?way|path\b|folder|dir(ectory)?|file\s*name|filename|search|filter|json|csv|xml|html|regex|code\b|sites\b)\b/i;
const SENTENCE_HINT = /\b(desc(ription)?|notes?|remarks?|narration|comment|reason|message|body|terms?|declaration|work\s*details?|subject|summary|details?|particulars?|instructions?)\b/i;
const TITLE_HINT = /\b(name|client|vendor|supplier|buyer|business|company|firm|party|customer|employee|staff|owner|person|contact|address|street|locality|area|landmark|city|town|district|village|state|country|branch|bank|holder|designation|department|category|service\s*type|site|destination|transporter|item|product|title|heading|location|place)\b/i;

function getFieldHint(el) {
  const parts = [
    el.getAttribute('name') || '',
    el.id || '',
    el.getAttribute('placeholder') || '',
    el.getAttribute('aria-label') || '',
    el.getAttribute('autocomplete') || '',
  ];
  try {
    if (el.id) {
      const lbl = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (lbl?.textContent) parts.push(lbl.textContent);
    }
    const group = el.closest('.form-group, .field, .input-group');
    if (group) {
      const lbl = group.querySelector('label, .form-label');
      if (lbl?.textContent) parts.push(lbl.textContent);
    }
  } catch { /* ignore selector errors */ }
  return parts.join(' ').replace(/[_-]+/g, ' ').trim();
}

/**
 * Determine capitalization mode & spellcheck setting for a form control.
 * @returns {{ mode: 'uppercase'|'lowercase'|'title'|'sentence'|'none', spellCheck: boolean }}
 */
export function classifyInput(el) {
  if (!el || el.nodeType !== 1) return { mode: 'none', spellCheck: false };

  const explicit = el.getAttribute('data-capitalize');
  if (explicit && ['uppercase', 'lowercase', 'title', 'sentence', 'none'].includes(explicit)) {
    return {
      mode: explicit,
      spellCheck: explicit === 'title' || explicit === 'sentence',
    };
  }
  if (el.getAttribute('data-no-autocap') === 'true' || el.closest?.('.no-autocap')) {
    return { mode: 'none', spellCheck: false };
  }

  // Rich-text editors (Terms / Notes / Extra Sections)
  if (el.isContentEditable) {
    return { mode: 'none', spellCheck: true };
  }

  const tag = el.tagName;
  if (tag !== 'INPUT' && tag !== 'TEXTAREA') return { mode: 'none', spellCheck: false };
  if (el.readOnly || el.disabled) return { mode: 'none', spellCheck: false };

  const type = tag === 'INPUT' ? String(el.getAttribute('type') || 'text').toLowerCase() : 'textarea';
  if (type === 'email') return { mode: 'lowercase', spellCheck: false };
  if (type === 'url') return { mode: 'lowercase', spellCheck: false };
  if (type === 'search') return { mode: 'none', spellCheck: false };
  if (NON_TEXT_TYPES.has(type)) return { mode: 'none', spellCheck: false };

  const hint = getFieldHint(el);
  if (LOWERCASE_HINT.test(hint)) return { mode: 'lowercase', spellCheck: false };
  if (UPPERCASE_HINT.test(hint)) return { mode: 'uppercase', spellCheck: false };
  if (NO_AUTOCAP_HINT.test(hint)) return { mode: 'none', spellCheck: false };

  // Textareas default to Sentence case + spellcheck, EXCEPT address/site boxes which use Title Case.
  if (tag === 'TEXTAREA') {
    if (/\bsite\b.*\bgstin\b|\|/i.test(el.getAttribute('placeholder') || '')) {
      return { mode: 'none', spellCheck: true };
    }
    if (/\b(address|street|locality|area|landmark|city|town|district|village|state|country)\b/i.test(hint) && !SENTENCE_HINT.test(hint)) {
      return { mode: 'title', spellCheck: true };
    }
    return { mode: 'sentence', spellCheck: true };
  }

  if (SENTENCE_HINT.test(hint)) return { mode: 'sentence', spellCheck: true };
  if (TITLE_HINT.test(hint)) return { mode: 'title', spellCheck: true };

  // Safe default for unclassified plain text inputs: enable Windows spellchecker,
  // do not aggressively alter casing.
  return { mode: 'none', spellCheck: true };
}

function capitalizeToken(token, isFirst, mostlyUpper = false) {
  if (!token) return token;
  const lower = token.toLowerCase();
  const upper = token.toUpperCase();
  if (CANONICAL_TOKENS[lower]) return CANONICAL_TOKENS[lower];

  // Genuine acronyms (whitelisted) stay uppercase even inside all-caps pasted names.
  const bare = token.replace(/^[([{"']+|[)\]}"',.:;]+$/g, '');
  if (bare && KNOWN_ACRONYMS.has(bare.toUpperCase())) {
    return token.replace(bare, bare.toUpperCase());
  }

  // Preserve short intentional acronyms ONLY when the user is typing mixed case (not Caps Lock / GST portal paste).
  if (!mostlyUpper && /^[A-Z0-9]{2,4}$/.test(token) && /[A-Z]/.test(token)) {
    return token;
  }

  // Preserve slash-separated abbreviations like M/s or A/c.
  if (token.includes('/') && token.length <= 6 && /^[a-zA-Z]+\/[a-zA-Z]+\.?$/.test(token)) {
    const parts = token.split('/');
    return parts.map((p, idx) => (idx === 0 ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : p.toLowerCase())).join('/');
  }

  if (!isFirst && MINOR_WORDS.has(lower)) return lower;

  // Lowercase the rest of the word so ALL-CAPS text like "PRIVATE LIMITED" becomes "Private Limited".
  const normalized = (mostlyUpper || /^[A-Z]{2,}$/.test(bare)) ? lower : token;
  // Handle hyphenated / parenthesized tokens cleanly (e.g. "(india)" -> "(India)", "co-op" -> "Co-Op").
  return normalized.replace(/(^|[-([{"'])([a-zA-Z])/g, (m, prefix, ch) => prefix + ch.toUpperCase());
}

/** Smart Title Case (Capitalize Each Word) converting ALL-CAPS pasted names & preserving real acronyms. */
export function toTitleCaseSmart(value) {
  const s = String(value ?? '');
  if (!s.trim()) return s;
  const tokens = s.match(/\S+/g) || [];
  let alphaWords = 0;
  let upperWords = 0;
  for (const t of tokens) {
    const bare = t.replace(/[^a-zA-Z]/g, '');
    if (bare.length >= 2) {
      alphaWords++;
      if (bare === bare.toUpperCase()) upperWords++;
    }
  }
  const mostlyUpper = alphaWords >= 2 && (upperWords / alphaWords) >= 0.65;
  let seenWord = false;
  return s.replace(/\S+/g, (tok) => {
    const out = capitalizeToken(tok, !seenWord, mostlyUpper);
    seenWord = true;
    return out;
  });
}

/** Smart Sentence case: capitalize first letter of text & after sentence breaks. */
export function toSentenceCaseSmart(value) {
  const s = String(value ?? '');
  if (!s.trim()) return s;
  return s.replace(/(^|[.!?]\s+|\n\s*)([a-z])/g, (m, prefix, ch) => prefix + ch.toUpperCase());
}

let installed = false;
let applyingFormat = false;

function applyFormattedValue(el, nextValue) {
  if (nextValue === el.value) return;
  const maxLen = el.getAttribute('maxlength');
  const finalVal = maxLen ? nextValue.slice(0, Number(maxLen)) : nextValue;
  if (finalVal === el.value) return;

  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  applyingFormat = true;
  try {
    if (setter) {
      setter.call(el, finalVal);
    } else {
      el.value = finalVal;
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    applyingFormat = false;
  }
}

function applyAttributes(el, info) {
  const desiredSpell = info.spellCheck ? 'true' : 'false';
  if (el.getAttribute('spellcheck') !== desiredSpell) {
    el.setAttribute('spellcheck', desiredSpell);
  }
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    const autoCapMap = {
      uppercase: 'characters',
      lowercase: 'none',
      title: 'words',
      sentence: 'sentences',
      none: 'off',
    };
    const desiredCap = autoCapMap[info.mode] || 'off';
    if (el.getAttribute('autocapitalize') !== desiredCap) {
      el.setAttribute('autocapitalize', desiredCap);
    }
  }
}

/** Install global spellcheck + smart capitalization handlers once at app boot. */
export function installGlobalInputStandards() {
  if (installed || typeof document === 'undefined') return;
  installed = true;

  const dirtyFields = new WeakSet();

  document.addEventListener('focusin', (e) => {
    const el = e.target;
    if (!el || el.nodeType !== 1) return;
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' && !el.isContentEditable) return;
    const info = classifyInput(el);
    applyAttributes(el, info);
    dirtyFields.delete(el);
  }, true);

  document.addEventListener('input', (e) => {
    if (applyingFormat) return;
    const el = e.target;
    if (!el || el.nodeType !== 1) return;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
      dirtyFields.add(el);
    }
  }, true);

  document.addEventListener('focusout', (e) => {
    const el = e.target;
    if (!el || el.nodeType !== 1) return;
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return;
    if (!dirtyFields.has(el)) return;
    dirtyFields.delete(el);

    const info = classifyInput(el);
    if (info.mode === 'none') return;

    const raw = el.value;
    if (!raw || !raw.trim()) return;

    let next = raw;
    if (info.mode === 'uppercase') next = raw.toUpperCase();
    else if (info.mode === 'lowercase') next = raw.toLowerCase().trim();
    else if (info.mode === 'title') next = toTitleCaseSmart(raw);
    else if (info.mode === 'sentence') next = toSentenceCaseSmart(raw);

    applyFormattedValue(el, next);
  }, true);

  // Set spellcheck on already-mounted inputs so spellcheck works before first focus where supported.
  try {
    document.querySelectorAll('input, textarea, [contenteditable="true"]').forEach((el) => {
      applyAttributes(el, classifyInput(el));
    });
  } catch { /* ignore */ }
}
