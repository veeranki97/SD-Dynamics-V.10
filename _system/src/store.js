// File-based storage via local Express API server
// All data persists as JSON files in the ./data/ folder

import { getFinancialYearLabel } from './utils';

const API = '/api';

// Fast client-side GET cache (10s TTL) + in-flight request deduplication.
// Automatically cleared on ANY write (POST/PUT/PATCH/DELETE) or company switch.
const _getCache = new Map();
const _inFlightGets = new Map();
let _lastCacheScope = '';
const GET_CACHE_TTL_MS = 10000;
const CACHEABLE_GET_RE = /^\/api\/(bills|clients|products|expenses|purchases|receipts|workorders|purchaseorders|costcenters|accounts|templates|documents|profile)(\?.*)?$/;

export function invalidateApiCache(prefix = '') {
  if (!prefix) {
    _getCache.clear();
    return;
  }
  for (const k of _getCache.keys()) {
    if (k.startsWith(prefix)) _getCache.delete(k);
  }
}

export async function apiFetch(url, options = {}) {
  let sessionToken = '';
  let activeProfId = '';
  let activeProfGstin = '';
  let activeRole = '';
  try {
    sessionToken = sessionStorage.getItem('sd_session_token') || '';
    activeProfId = sessionStorage.getItem('sd_active_profile_id') || '';
    activeProfGstin = sessionStorage.getItem('sd_active_profile_gstin') || '';
    activeRole = sessionStorage.getItem('sd_local_role') || localStorage.getItem('sd_local_role') || '';
  } catch (_) {}

  const scope = `${activeProfId}|${activeProfGstin}`;
  if (scope !== _lastCacheScope) {
    _getCache.clear();
    _inFlightGets.clear();
    _lastCacheScope = scope;
  }

  const method = String(options.method || 'GET').toUpperCase();
  const isMutation = method !== 'GET' && method !== 'HEAD';
  const cacheable = !isMutation && !options.noCache && CACHEABLE_GET_RE.test(String(url || ''));
  const cacheKey = `${scope}::${url}`;

  if (cacheable) {
    const hit = _getCache.get(cacheKey);
    if (hit && (Date.now() - hit.ts) < GET_CACHE_TTL_MS) {
      return hit.data;
    }
    const inflight = _inFlightGets.get(cacheKey);
    if (inflight) return inflight;
  }

  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (sessionToken) {
    headers['Authorization'] = 'Bearer ' + sessionToken;
    headers['X-SD-Session'] = sessionToken;
  }
  if (activeProfId) headers['X-Company-Profile-Id'] = activeProfId;
  if (activeProfGstin) headers['X-Company-Gstin'] = activeProfGstin;
  if (activeRole) headers['X-SD-Role'] = activeRole;

  const doFetch = (async () => {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers,
    });
    if (!res.ok) {
      let body = null;
      try { body = await res.json(); } catch { /* non-JSON body */ }
      // PIN screen lock: UI thought it was unlocked but server rejected the session
      // (common after node server restart — old random tokens were memory-only).
      if (res.status === 401 && (body?.code === 'app-locked' || /app locked/i.test(String(body?.error || '')))) {
        try {
          sessionStorage.removeItem('sd_app_unlocked');
          sessionStorage.removeItem('sd_session_token');
        } catch (_) {}
        try {
          window.dispatchEvent(new CustomEvent('sd-app-lock-required', { detail: body }));
        } catch (_) {}
      }
      const err = new Error(body?.error || ('API error: ' + res.status));
      err.status = res.status;
      err.body = body;
      throw err;
    }
    const data = await res.json();
    if (isMutation) {
      _getCache.clear();
    } else if (cacheable) {
      _getCache.set(cacheKey, { data, ts: Date.now() });
    }
    return data;
  })();

  if (cacheable) {
    _inFlightGets.set(cacheKey, doFetch);
    doFetch.finally(() => {
      if (_inFlightGets.get(cacheKey) === doFetch) _inFlightGets.delete(cacheKey);
    });
  }
  return doFetch;
}

// ---- Invoice Number Settings ----
const DEFAULT_INV_SETTINGS = {
  format: 'branded',      // 'branded' | 'sequential' | 'random'
  brandPrefix: '',         // e.g. 'ACME' — empty means use type prefix (INV/EST/CN/BOS)
  separator: '/',          // '/' | '-' | '#'
  showFinYear: true,       // include 2026-27 financial year
  startNumber: 1,          // starting counter value
  padDigits: 4,            // zero-pad to this many digits
};

export const getInvoiceNumberSettings = async () => {
  const { value } = await apiFetch(`${API}/meta/invoiceNumberSettings`);
  return { ...DEFAULT_INV_SETTINGS, ...(value || {}) };
};

export const saveInvoiceNumberSettings = async (settings) => {
  await apiFetch(`${API}/meta/invoiceNumberSettings`, {
    method: 'POST',
    body: JSON.stringify({ value: settings }),
  });
};

// ---- Stock-alert Settings ----
// Master on/off for the low-stock alert + the threshold below which a product
// counts as "low". Stored at app level (not per-business profile) because the
// alerting behaviour is a UX preference, not a business rule.
const DEFAULT_STOCK_ALERT_SETTINGS = {
  enabled: true,
  threshold: 5,    // products with `stock <= threshold` are flagged
};

export const getStockAlertSettings = async () => {
  const { value } = await apiFetch(`${API}/meta/stockAlertSettings`);
  return { ...DEFAULT_STOCK_ALERT_SETTINGS, ...(value || {}) };
};

export const saveStockAlertSettings = async (settings) => {
  await apiFetch(`${API}/meta/stockAlertSettings`, {
    method: 'POST',
    body: JSON.stringify({ value: settings }),
  });
};

// ---- Invoice Display Options (checkboxes like showGST, showLogo etc.) ----
export const getInvoiceDisplayOptions = async () => {
  const { value } = await apiFetch(`${API}/meta/invoiceDisplayOptions`);
  return value || null;
};

export const saveInvoiceDisplayOptions = async (options) => {
  await apiFetch(`${API}/meta/invoiceDisplayOptions`, {
    method: 'POST',
    body: JSON.stringify({ value: options }),
  });
};

// ---- Region preference: 'india' | 'international' | 'both' (default 'both') ----
// Drives which countries appear in pickers and whether GST-only flows show up in the UI.
// Stored in localStorage for instant boot — server copy is async-best-effort.
const REGION_KEY = 'gst_regionMode';
export const getRegionMode = () => {
  try { return localStorage.getItem(REGION_KEY) || 'both'; } catch { return 'both'; }
};
export const setRegionMode = (mode) => {
  if (!['india', 'international', 'both'].includes(mode)) return;
  try { localStorage.setItem(REGION_KEY, mode); } catch { /* ignore */ }
  apiFetch(`${API}/meta/regionMode`, { method: 'POST', body: JSON.stringify({ value: mode }) }).catch(() => {});
};

// ---- Enabled feature modules ----
// Map of moduleId → bool. Missing keys fall back to the module's default.
// Stored locally for instant boot; mirrored to server for backup/import.
const MODULES_KEY = 'gst_enabledModules';
export const getEnabledModules = () => {
  try {
    const raw = localStorage.getItem(MODULES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch { return {}; }
};
export const setEnabledModules = (map) => {
  try { localStorage.setItem(MODULES_KEY, JSON.stringify(map || {})); } catch { /* ignore */ }
  apiFetch(`${API}/meta/enabledModules`, { method: 'POST', body: JSON.stringify({ value: map || {} }) }).catch(() => {});
};

// ---- Invoice counter ----
// Uses the atomic /meta/:key/increment endpoint so two concurrent saves can't both
// read 5 and both write 6 (= duplicate invoice numbers, which is a GST audit failure).
//
// Since v1.6.8: pass { peek: true } to preview the number WITHOUT reserving it.
// Used by InvoiceGenerator to show the next number on form mount — the atomic
// reservation happens only when the user actually saves. Cancelled forms no
// longer burn counter values, so CA-audited businesses keep gapless sequences.
export const getNextInvoiceNumber = async (prefix = 'INV', { peek = false, explicitPrefix = false } = {}) => {
  const settings = await getInvoiceNumberSettings();
  // When FY is shown in the number, scope the counter per financial year so
  // sequence resets each April (matches user expectation of INV/26-27/0001).
  let fyTag = '';
  if (settings.showFinYear) {
    fyTag = '_' + String(getFinancialYearLabel() || '').replace(/[^0-9A-Za-z-]/g, '');
  }
  const key = `counter_${prefix}${fyTag}`;
  let next;
  if (peek) {
    const { value: current } = await apiFetch(`${API}/meta/${key}`);
    const currentNum = Number(current) || (settings.startNumber || 1) - 1;
    next = currentNum + 1;
  } else {
    const inc = await apiFetch(`${API}/meta/${key}/increment`, { method: 'POST', body: JSON.stringify({}) });
    next = inc.value;
  }

    // Collision guard: only same type-prefix series (never mix INV max into DC)
  try {
    const bills = await apiFetch(`${API}/bills`);
    let maxUsed = 0;
    const pfxU = String(prefix || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const typeForPrefix = {
      INV: 'tax-invoice', QUO: 'quotation', PI: 'proforma', PRO: 'proforma',
      CN: 'credit-note', DN: 'debit-note', DC: 'delivery-challan', CHL: 'delivery-challan',
      BOS: 'bill-of-supply', COMP: 'composition',
    };
    const wantType = typeForPrefix[pfxU] || '';
    for (const b of (bills || [])) {
      const bType = String(b.invoiceType || b.data?.invoiceType || '').toLowerCase();
      const num = String(b.invoiceNumber || b.data?.details?.invoiceNumber || '');
      if (!num) continue;
      const m = num.match(/(\d+)\s*$/);
      if (!m) continue;
      const n = parseInt(m[1], 10);
      if (!Number.isFinite(n)) continue;
      const numU = num.toUpperCase().replace(/\s/g, '');
      const tokenOk = pfxU && (numU.includes('/' + pfxU + '/') || numU.includes('-' + pfxU + '-')
        || numU.startsWith(pfxU + '/') || numU.startsWith(pfxU + '-') || numU.includes(pfxU + '/'));
      const typeOk = wantType && bType === wantType;
      // Require type match OR explicit prefix token — never count plain SD/…/020 as DC
      if (typeOk || tokenOk) maxUsed = Math.max(maxUsed, n);
    }
    if (maxUsed >= next) next = maxUsed + 1;
  } catch { /* offline */ }

  

  // v1.10.10 — When `explicitPrefix` is true, the caller (per-type
  // prefix override from Print Settings) wants THEIR prefix used as-is
  // instead of the global brandPrefix from Invoice Number Settings.
  // Prior code always let brandPrefix win, so setting "Tax Invoice
  // prefix = RPT" was silently ignored because brandPrefix = 'DICECODES'.
  // Type prefix is ALWAYS kept (INV/QUO/CN/…). Brand prefix may only PREFIX the type
  // segment (e.g. SD-INV/26-27/0007), never replace it — avoids INV+QUO both printing as SD/…/0007.
  const typePfx = prefix || 'INV';
  const brand = (settings.brandPrefix || '').trim();
  const pfx = explicitPrefix
    ? typePfx
    : (brand && brand.toUpperCase() !== typePfx.toUpperCase()
        ? `${brand}-${typePfx}`
        : typePfx);

  if (settings.format === 'random') {
    const rand = Math.random().toString(36).substring(2, 8).toUpperCase();
    return `${pfx}${settings.separator}${rand}`;
  }

  const sep = settings.separator || '/';
  const padded = String(next).padStart(settings.padDigits || 4, '0');

  if (settings.showFinYear) {
    // v1.10.53 — was `new Date().getFullYear()`, i.e. the CALENDAR year.
    // India's FY runs April→March, so every invoice minted between 1 Jan
    // and 31 Mar was stamped with the NEXT financial year: an invoice on
    // 15 Jan 2027 belongs to FY 2026-27 but was numbered .../2027-28/...
    // That number is what gets reported in GSTR-1, so it was a compliance
    // defect for three months of every year. Now uses the one shared
    // definition in utils.js.
    return `${pfx}${sep}${getFinancialYearLabel()}${sep}${padded}`;
  }

  return `${pfx}${sep}${padded}`;
};

// ---- Bills ----
// Pass overwrite: true when the caller knows they're updating an existing
// bill (edit flow, bulk-status change, auto-fire re-process). Default is
// to refuse silent overwrites — server returns 409 with an actionable
// message that the UI can show as "Invoice number already exists".
export const saveBill = async (bill, { overwrite = false, force = false } = {}) => {
  const params = [];
  if (overwrite) params.push('overwrite=1');
  if (force) params.push('force=1');
  const qs = params.length ? ('?' + params.join('&')) : '';
  if (!bill.id) {
    bill.id = 'bill_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  const saved = await apiFetch(`${API}/bills${qs}`, { method: 'POST', body: JSON.stringify(bill) });
  try {
    {
      const st = String(bill?.status || '').toLowerCase();
      const isCancel = st === 'cancelled' || st === 'canceled';
      await logActivity({
        entityType: 'invoice',
        entityId: bill?.invoiceNumber || bill?.id || saved?.id,
        action: isCancel ? 'cancel' : (overwrite ? 'update' : 'create'),
        diff: {
          invoiceNumber: bill?.invoiceNumber,
          totalAmount: bill?.totalAmount,
          status: bill?.status,
          invoiceType: bill?.invoiceType || bill?.data?.invoiceType,
        },
      });
    }
  } catch { /* ignore */ }
  return saved;
};

export const getAllBills = async () => {
  return apiFetch(`${API}/bills`);
};

// Fast slim list for 2,000+ bill dashboards: strips embedded base64 logo/signature (~98% smaller).
// Always call getBillById(id) before printing, PDF export, or editing a single invoice.
export const getAllBillsSlim = async () => {
  return apiFetch(`${API}/bills?slim=1`);
};

export const getBillById = async (id) => {
  if (!id) return null;
  return apiFetch(`${API}/bills/${encodeURIComponent(id)}`);
};

export const deleteBill = async (id) => {
  return apiFetch(`${API}/bills/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// v1.9.5 — Automatic backups + trash bin
export const getBackupsList = async () => apiFetch(`${API}/backups`);
export const restoreBackup = async (date) => apiFetch(`${API}/backups/${encodeURIComponent(date)}/restore`, { method: 'POST', body: JSON.stringify({}) });
export const triggerBackup = async () => apiFetch(`${API}/backups/now`, { method: 'POST', body: JSON.stringify({}) });
// v1.10.22 — manual delete for a specific backup date.
export const deleteBackup = async (date) => apiFetch(`${API}/backups/${encodeURIComponent(date)}`, { method: 'DELETE' });

export const getTrashedBills = async () => apiFetch(`${API}/trash`);
export const restoreTrashedBill = async (id) => apiFetch(`${API}/trash/${encodeURIComponent(id)}/restore`, { method: 'POST', body: JSON.stringify({}) });
export const purgeTrashedBill = async (id) => apiFetch(`${API}/trash/${encodeURIComponent(id)}`, { method: 'DELETE' });

// ---- Profile ----
export const saveProfile = async (profile) => {
  const res = await apiFetch(`${API}/profile`, { method: 'POST', body: JSON.stringify(profile) });
  try {
    const pid = String(profile?.profileId || (profile?.id && profile.id !== 'active_profile' ? profile.id : '') || '').trim();
    const gst = String(profile?.gstin || '').trim().toUpperCase().replace(/\s+/g, '');
    if (pid) sessionStorage.setItem('sd_active_profile_id', pid);
    if (gst) sessionStorage.setItem('sd_active_profile_gstin', gst);
    else sessionStorage.removeItem('sd_active_profile_gstin');
  } catch { /* ignore */ }
  return res;
};

export const getProfile = async () => {
  const p = await apiFetch(`${API}/profile`);
  try {
    const pid = String(p?.profileId || (p?.id && p.id !== 'active_profile' ? p.id : '') || '').trim();
    const gst = String(p?.gstin || '').trim().toUpperCase().replace(/\s+/g, '');
    if (pid) sessionStorage.setItem('sd_active_profile_id', pid);
    if (gst) sessionStorage.setItem('sd_active_profile_gstin', gst);
  } catch { /* ignore */ }
  return p;
};

// ---- Saved Clients ----
export const saveClient = async (client) => {
  const hadId = !!(client && client.id);
  const res = await apiFetch(`${API}/clients`, { method: 'POST', body: JSON.stringify(client) });
  if (res.id) client.id = res.id;
  try {
    await logActivity({
      entityType: (client?.isVendor || client?.type === 'vendor') ? 'vendor' : 'client',
      entityId: client?.name || client?.partyCode || client?.id || res?.id,
      action: hadId ? 'update' : 'create',
      diff: { gstin: client?.gstin || '', state: client?.state || '', status: 'saved' },
    });
  } catch { /* ignore */ }
  return client;
};

export const getAllClients = async () => {
  return apiFetch(`${API}/clients`);
};

export const deleteClient = async (id) => {
  return apiFetch(`${API}/clients/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Terms Templates ----
export const getTermsTemplates = async () => {
  return apiFetch(`${API}/templates`);
};

export const saveTermsTemplate = async (template) => {
  const res = await apiFetch(`${API}/templates`, { method: 'POST', body: JSON.stringify(template) });
  if (res.id) template.id = res.id;
  return template;
};

export const deleteTermsTemplate = async (id) => {
  return apiFetch(`${API}/templates/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Products / Inventory ----
export const getAllProducts = async () => {
  return apiFetch(`${API}/products`);
};

export const saveProduct = async (product) => {
  // activity after successful save below

  const res = await apiFetch(`${API}/products`, { method: 'POST', body: JSON.stringify(product) });
  if (res.id) product.id = res.id;
  return product;
};

export const deleteProduct = async (id) => {
  return apiFetch(`${API}/products/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Expenses ----
export const getAllExpenses = async () => {
  return apiFetch(`${API}/expenses`);
};

export const saveExpense = async (expense, { action } = {}) => {
  const hadId = !!(expense && expense.id);
  const res = await apiFetch(`${API}/expenses`, { method: 'POST', body: JSON.stringify(expense) });
  if (res && res.id) expense.id = res.id;
  if (res && res.expenseNumber && !expense.expenseNumber) expense.expenseNumber = res.expenseNumber;
  try {
    const voucher =
      expense?.expenseNumber ||
      expense?.voucherNo ||
      expense?.voucherNumber ||
      res?.expenseNumber ||
      res?.voucherNo ||
      null;
    // Prefer human voucher (EXP/26-27/007); never log bare exp_<timestamp> when voucher exists
    const entityId = voucher || expense?.id || res?.id;
    await logActivity({
      entityType: 'expense',
      entityId,
      action: action || (hadId ? 'update' : 'create'),
      diff: {
        amount: expense?.amount,
        category: expense?.category,
        status: expense?.status,
        expenseNumber: voucher || undefined,
      },
    });
  } catch { /* ignore */ }
  return expense;
};

export const deleteExpense = async (id) => {
  return apiFetch(`${API}/expenses/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Purchases (Purchase Bills for ITC) ----
export const getAllPurchases = async () => {
  return apiFetch(`${API}/purchases`);
};

export const savePurchase = async (purchase, { action } = {}) => {
  const hadId = !!(purchase && purchase.id);
  const res = await apiFetch(`${API}/purchases`, { method: 'POST', body: JSON.stringify(purchase) });
  if (res.id) purchase.id = res.id;
  try {
    await logActivity({
      entityType: 'purchase',
      entityId: purchase?.billNumber || purchase?.invoiceNumber || purchase?.id || res?.id,
      action: action || (hadId ? 'update' : 'create'),
      diff: {
        amount: purchase?.totalAmount ?? purchase?.amount ?? purchase?.grandTotal,
        status: purchase?.status,
        vendorName: purchase?.vendorName,
      },
    });
  } catch { /* ignore */ }
  return purchase;
};

export const deletePurchase = async (id) => {
  return apiFetch(`${API}/purchases/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Work Orders (custom addition) ----
export const getAllWorkOrders = async () => {
  const data = await apiFetch(`${API}/workorders`);
  return Array.isArray(data) ? data : (data?.items || []);
};

export const saveWorkOrder = async (wo, { overwrite = false, action } = {}) => {
  const payload = { ...(wo || {}) };
  if (!payload.id) {
    payload.id = 'wo_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  const qs = overwrite ? '?overwrite=1' : '';
  const _r = await apiFetch(`${API}/workorders${qs}`, { method: 'POST', body: JSON.stringify(payload) });
  wo = payload;
  try {
    await logActivity({
      entityType: 'work_order',
      entityId: wo?.woNumber || wo?.id || wo?.number,
      // The form caller explicitly distinguishes new records from edits.
      // Keep a safe fallback for any future caller that omits the action.
      action: action || (overwrite ? 'update' : 'create'),
      diff: { id: wo?.id },
    });
  } catch { /* ignore */ }
  return _r;
};

export const deleteWorkOrder = async (id) => {
  return apiFetch(`${API}/workorders/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Purchase Orders (custom) ----
export const getAllPurchaseOrders = async () => {
  const data = await apiFetch(`${API}/purchaseorders`);
  return Array.isArray(data) ? data : (data?.items || []);
};
export const savePurchaseOrder = async (po, { overwrite = false, action } = {}) => {
  const payload = { ...(po || {}) };
  const hadClientId = !!(po && po.id);
  if (!payload.id) {
    payload.id = 'po_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }
  if (!payload.createdAt) payload.createdAt = new Date().toISOString();
  const qs = overwrite ? '?overwrite=1' : '';
  const _r = await apiFetch(`${API}/purchaseorders${qs}`, { method: 'POST', body: JSON.stringify(payload) });
  po = payload;
  try {
    const resolved = action || (!hadClientId ? 'create' : 'update');
    await logActivity({
      entityType: 'purchase_order',
      entityId: po?.poNumber || po?.id || po?.number,
      action: resolved,
      diff: { id: po?.id, poNumber: po?.poNumber },
    });
  } catch { /* ignore */ }
  return _r;
};
export const deletePurchaseOrder = async (id) =>
  apiFetch(`${API}/purchaseorders/${encodeURIComponent(id)}`, { method: 'DELETE' });


// ---- Journals (simple double-entry — custom) ----
export const getAllJournals = async () => apiFetch(`${API}/journals`);
export const saveJournal = async (j, { overwrite = true } = {}) => {
  const qs = overwrite ? '?overwrite=1' : '';
  let body = j && typeof j === 'object' ? { ...j } : j;
  try {
    // Hard multi-profile split: every journal carries active GSTIN / profile id
    if (body && typeof body === 'object' && !body.profileId && !body.profileGstin) {
      const prof = await getProfile().catch(() => null);
      if (prof) {
        if (prof.id || prof.profileId) body.profileId = prof.id || prof.profileId;
        if (prof.gstin) body.profileGstin = String(prof.gstin).toUpperCase().replace(/\s/g, '');
      }
    }
  } catch (_) { /* keep body as-is */ }
  const saved = await apiFetch(`${API}/journals${qs}`, { method: 'POST', body: JSON.stringify(body) });
  try {
    await logActivity({
      entityType: 'journal',
      entityId: body?.id || body?.sourceId || saved?.id,
      action: 'post',
      diff: { date: body?.date || '', narration: String(body?.narration || '').slice(0, 80) },
    });
  } catch { /* ignore */ }
  return saved;
};

// ---- Recurring Invoices ----
export const getAllRecurring = async () => {
  return apiFetch(`${API}/recurring`);
};

export const saveRecurring = async (item) => {
  const res = await apiFetch(`${API}/recurring`, { method: 'POST', body: JSON.stringify(item) });
  if (res.id) item.id = res.id;
  return item;
};

export const deleteRecurring = async (id) => {
  return apiFetch(`${API}/recurring/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Receipts / Payment Vouchers ----
export const getAllReceipts = async () => {
  return apiFetch(`${API}/receipts`);
};

export const saveReceipt = async (receipt) => {
  // Payment ceiling: cannot exceed outstanding unless advanceCredit flag.
  // CRITICAL: Record Payment saves the bill (with this payment in payments[] /
  // paidAmount) BEFORE saveReceipt. Using paidAmount alone makes outstanding 0
  // and wrongly rejects the receipt → no Bank GL → empty Cash Book.
  if (receipt && !receipt.advanceCredit && !receipt.allowAdvanceCredit && (receipt.againstInvoiceId || receipt.invoiceId || receipt.againstInvoice)) {
    const invKey = receipt.againstInvoiceId || receipt.invoiceId || receipt.againstInvoice;
    try {
      const bills = await getAllBills();
      const list = Array.isArray(bills) ? bills : (bills?.items || []);
      const bill = list.find(b => b.id === invKey || b.invoiceNumber === invKey);
      if (bill) {
        const total = Number(bill.totalAmount ?? bill.data?.totals?.total ?? 0) || 0;
        const rid = receipt.id ? String(receipt.id) : '';
        const pays = Array.isArray(bill.payments) ? bill.payments : [];
        let paidPrior = 0;
        if (pays.length) {
          paidPrior = pays.reduce((s, p) => {
            if (!p) return s;
            if (rid && p.id && String(p.id) === rid) return s; // exclude this receipt
            return s + (Number(p.amount) || 0);
          }, 0);
        } else {
          paidPrior = Number(bill.paidAmount ?? 0) || 0;
          const amtSelf = Number(receipt.amount ?? receipt.paidAmount ?? 0) || 0;
          // If paidAmount already includes this payment (bill saved first), peel it off
          if (amtSelf > 0 && paidPrior + 0.001 >= amtSelf) paidPrior = Math.max(0, paidPrior - amtSelf);
        }
        paidPrior = Math.round(paidPrior * 100) / 100;
        const outstanding = Math.max(0, Math.round((total - paidPrior) * 100) / 100);
        const amt = Number(receipt.amount ?? receipt.paidAmount ?? 0) || 0;
        if (amt > outstanding + 1) {
          throw new Error(`Payment ₹${amt.toFixed(2)} exceeds outstanding ₹${outstanding.toFixed(2)}. Set advanceCredit to allow overpayment.`);
        }
      }
    } catch (e) {
      if (String(e.message || '').includes('exceeds outstanding')) throw e;
    }
  }
  const hadId = !!(receipt && receipt.id);
  const res = await apiFetch(`${API}/receipts`, { method: 'POST', body: JSON.stringify(receipt) });
  if (res.id) receipt.id = res.id;
  if (res.receiptNumber) {
    receipt.receiptNumber = res.receiptNumber;
    if (!receipt.receiptNo) receipt.receiptNo = res.receiptNumber;
  }
  try {
    const amt = Number(receipt.amount ?? receipt.paidAmount ?? 0) || 0;
    {
      const recNo =
        receipt?.receiptNumber ||
        receipt?.receiptNo ||
        res?.receiptNumber ||
        res?.receiptNo ||
        null;
      const entityId = recNo || receipt?.id || res?.id;
      await logActivity({
        entityType: 'receipt',
        entityId,
        action: hadId ? 'update' : 'payment',
        diff: {
          amount: amt,
          status: receipt?.status,
          receiptNumber: recNo || undefined,
          receiptNo: recNo || undefined,
          receiptId: receipt?.id || res?.id,
          againstInvoice: receipt?.againstInvoice || receipt?.againstInvoiceId || receipt?.invoiceId,
          partyName: receipt?.partyName || receipt?.clientName || receipt?.vendorName,
        },
      });
    }
  } catch { /* ignore */ }
  return receipt;
};

export const reverseReceipt = async (id, reason = '') => {
  return apiFetch(`${API}/receipts/${encodeURIComponent(id)}/reverse`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
};

export const deleteReceipt = async (id, reason = '') => {
  return apiFetch(`${API}/receipts/${encodeURIComponent(id)}${reason ? '?reason=' + encodeURIComponent(reason) : ''}`, { method: 'DELETE' });
};

// ---- Budgets (Cost Center x Account x FY) ----
export const getAllBudgets = async () => {
  return apiFetch(`${API}/budgets`);
};

export const saveBudget = async (budget) => {
  const res = await apiFetch(`${API}/budgets`, { method: 'POST', body: JSON.stringify(budget) });
  if (res.id) budget.id = res.id;
  return budget;
};

export const deleteBudget = async (id) => {
  return apiFetch(`${API}/budgets/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Business Profiles (multi-business) ----
export const getAllProfiles = async () => {
  return apiFetch(`${API}/profiles`);
};

export const saveBusinessProfile = async (profile) => {
  const res = await apiFetch(`${API}/profiles`, { method: 'POST', body: JSON.stringify(profile) });
  if (res.id) profile.id = res.id;
  return profile;
};

export const deleteBusinessProfile = async (id) => {
  return apiFetch(`${API}/profiles/${encodeURIComponent(id)}`, { method: 'DELETE' });
};

// ---- Export / Import ----
// localStorage keys that are part of the "user's data" and should ride along in any
// backup. Each key is documented with what it stores and whether losing it matters.
// Exact keys we back up + restore. Wildcard patterns handled separately
// below because localStorage doesn't have a native "keys matching pattern"
// API — we iterate localStorage and match.
const EXPORTABLE_LOCALSTORAGE_KEYS = [
  'gst_customUnits',                 // user-defined units for line items
  'gst_regionMode',                  // 'india' | 'international' | 'both'
  'gst_enabledModules',              // map of disabled feature toggles
  'gst_filing_status',               // GSTR-1/3B "Filed" pill states per period key
  'gst_printSettings',               // v1.8.4 — thermal printer defaults (font, weight, all-caps, etc.)
  'gst_itrCalcInputs',               // v1.7.0 — regime calculator inputs
  'gst_itrPresumptive',              // v1.8.0 — presumptive taxation state
  'gst_itrAdvanceTax',               // v1.8.0 — advance tax state
  'gst_stockAlertSettings',          // v1.6.3 — low-stock threshold + on/off
  'freegstbill_invoiceOptions',      // per-invoice display preference defaults
  'freegstbill_theme',               // light/dark (was written as 'theme' in the old whitelist — typo)
  'freegstbill_onboarded',           // skip welcome wizard on next launch
  'freegstbill_dismissedUpdate',     // version the user dismissed the update banner for
  'freegstbill_pwa_dismissed_at',    // 14-day PWA-install-banner cooldown timestamp
];

// Keys matched by prefix. Currently used for per-profile last-used payment
// account (gst_lastUsedAccountId_<profileId>) so multi-account preferences
// survive backup/restore.
const EXPORTABLE_LOCALSTORAGE_PREFIXES = [
  'gst_lastUsedAccountId_',
];

const collectLocalStorage = () => {
  const out = {};
  EXPORTABLE_LOCALSTORAGE_KEYS.forEach(k => {
    try { const v = localStorage.getItem(k); if (v !== null) out[k] = v; } catch { /* sandboxed */ }
  });
  // Prefix-matched keys — iterate all localStorage keys and include any hit.
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (EXPORTABLE_LOCALSTORAGE_PREFIXES.some(p => k.startsWith(p))) {
        out[k] = localStorage.getItem(k);
      }
    }
  } catch { /* sandboxed */ }
  return out;
};

const isRestorable = (k) => EXPORTABLE_LOCALSTORAGE_KEYS.includes(k)
  || EXPORTABLE_LOCALSTORAGE_PREFIXES.some(p => k.startsWith(p));

const restoreLocalStorage = (map) => {
  if (!map || typeof map !== 'object') return;
  Object.entries(map).forEach(([k, v]) => {
    if (!isRestorable(k)) return; // ignore foreign keys — never let a backup smuggle unrelated writes in
    try { localStorage.setItem(k, v); } catch { /* ignore */ }
  });
};

// Cached app version — pulled from server once per session via /api/version so the
// frontend doesn't have to ship its own copy of package.json. Falls back to 'unknown'
// only if the server is unreachable, which only happens during the brief startup
// window before the user opens the app.
let cachedAppVersion = null;
const getAppVersion = async () => {
  if (cachedAppVersion) return cachedAppVersion;
  try {
    const { current } = await apiFetch(`${API}/version`);
    if (current) { cachedAppVersion = current; return current; }
  } catch { /* server down — best effort */ }
  return 'unknown';
};

// Full export. Returns the JSON-serialised bundle (server data + localStorage).
// Pass `selection` to limit what's included — undefined ⇒ everything.
//
// `selection` shape: { profile, profiles, bills, clients, products, expenses,
//   purchases, recurring, receipts, termsTemplates, meta, localStorage } — each bool.
export const exportAllData = async (selection) => {
  const [all, version] = await Promise.all([apiFetch(`${API}/export`), getAppVersion()]);
  const sel = selection || { profile: true, profiles: true, bills: true, clients: true, products: true, expenses: true, purchases: true, recurring: true, receipts: true, termsTemplates: true, meta: true, localStorage: true };

  const data = { exportedAt: new Date().toISOString(), version, __freegstbill_backup: true };
  if (sel.profile)        data.profile = all.profile;
  if (sel.profiles)       data.profiles = all.profiles;
  if (sel.bills)          data.bills = all.bills;
  if (sel.clients)        data.clients = all.clients;
  if (sel.termsTemplates) data.termsTemplates = all.termsTemplates;
  if (sel.products)       data.products = all.products;
  if (sel.expenses)       data.expenses = all.expenses;
  if (sel.recurring)      data.recurring = all.recurring;
  if (sel.receipts)       data.receipts = all.receipts;
  if (sel.purchases)      data.purchases = all.purchases;
  if (sel.meta)           data.meta = all.meta; // includes regionMode, enabledModules, etc. on server
  if (sel.localStorage)   data.localStorage = collectLocalStorage();

  return JSON.stringify(data, null, 2);
};

// Inspect a backup file without committing — returns counts so the UI can show
// what's in it before the user picks what to restore.
export const inspectBackup = (jsonString) => {
  let data;
  try { data = JSON.parse(jsonString); }
  catch { throw new Error('Not a valid JSON file'); }
  return {
    valid: !!data && (data.__freegstbill_backup || data.bills || data.profile),
    exportedAt: data.exportedAt || null,
    version: data.version || null,
    counts: {
      profile: data.profile && Object.keys(data.profile).length > 0 ? 1 : 0,
      profiles: Array.isArray(data.profiles) ? data.profiles.length : 0,
      bills: Array.isArray(data.bills) ? data.bills.length : 0,
      clients: Array.isArray(data.clients) ? data.clients.length : 0,
      termsTemplates: Array.isArray(data.termsTemplates) ? data.termsTemplates.length : 0,
      products: Array.isArray(data.products) ? data.products.length : 0,
      expenses: Array.isArray(data.expenses) ? data.expenses.length : 0,
      purchases: Array.isArray(data.purchases) ? data.purchases.length : 0,
      recurring: Array.isArray(data.recurring) ? data.recurring.length : 0,
      receipts: Array.isArray(data.receipts) ? data.receipts.length : 0,
      meta: data.meta ? Object.keys(data.meta).length : 0,
      localStorage: data.localStorage ? Object.keys(data.localStorage).length : 0,
    },
    raw: data,
  };
};

// Selective import. `selection` is the same shape as for exportAllData.
export const importData = async (jsonString, selection) => {
  const inspected = typeof jsonString === 'string' ? inspectBackup(jsonString) : { raw: jsonString };
  const data = inspected.raw;
  const sel = selection || { profile: true, profiles: true, bills: true, clients: true, products: true, expenses: true, purchases: true, recurring: true, receipts: true, termsTemplates: true, meta: true, localStorage: true };

  // Build a filtered payload — never touch collections the user didn't tick.
  const payload = {};
  if (sel.profile && data.profile)               payload.profile = data.profile;
  if (sel.profiles && data.profiles)             payload.profiles = data.profiles;
  if (sel.bills && data.bills)                   payload.bills = data.bills;
  if (sel.clients && data.clients)               payload.clients = data.clients;
  if (sel.termsTemplates && data.termsTemplates) payload.termsTemplates = data.termsTemplates;
  if (sel.products && data.products)             payload.products = data.products;
  if (sel.expenses && data.expenses)             payload.expenses = data.expenses;
  if (sel.recurring && data.recurring)           payload.recurring = data.recurring;
  if (sel.receipts && data.receipts)             payload.receipts = data.receipts;
  if (sel.purchases && data.purchases)           payload.purchases = data.purchases;
  if (sel.meta && data.meta)                     payload.meta = data.meta;

  const result = await apiFetch(`${API}/import`, { method: 'POST', body: JSON.stringify(payload) });

  if (sel.localStorage && data.localStorage) restoreLocalStorage(data.localStorage);

  return result;
};


export const getAllCostCenters = async () => apiFetch(`${API}/costcenters`);
export const saveCostCenter = async (cc) =>
  apiFetch(`${API}/costcenters`, { method: 'POST', body: JSON.stringify(cc) });
export const deleteCostCenter = async (id) =>
  apiFetch(`${API}/costcenters/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const getAllAccounts = async () => apiFetch(`${API}/accounts`);
export const saveAccount = async (a) =>
  apiFetch(`${API}/accounts`, { method: 'POST', body: JSON.stringify(a) });

/** Display name for audit trail. ActivityLogView hides "local"/"server" as "Not recorded". */
function _looksLikeEmail(s) {
  return typeof s === 'string' && s.includes('@') && s.includes('.');
}

async function resolveActivityUser(explicit) {
  if (explicit && String(explicit).trim() && !['local', 'server'].includes(String(explicit).trim().toLowerCase())) {
    // Prefer not locking in email if we can resolve a person/business name below
    if (!_looksLikeEmail(String(explicit).trim())) return String(explicit).trim();
  }
  try {
    const p = await getProfile();
    const person = (
      p?.contactPerson || p?.ownerName || p?.authorizedSignatory ||
      p?.contactName || p?.proprietorName || ''
    );
    const business = p?.businessName || p?.companyName || p?.tradeName || '';
    const name = (person && String(person).trim()) || (business && String(business).trim()) || '';
    if (name) {
      try {
        sessionStorage.setItem('sd_activity_user', name);
        localStorage.setItem('sd_activity_user', name);
      } catch { /* */ }
      return name;
    }
    // Only use email if no person/business name on profile
    if (p?.email && String(p.email).trim()) {
      return String(p.email).trim();
    }
  } catch { /* */ }
  try {
    const cached = sessionStorage.getItem('sd_activity_user') || localStorage.getItem('sd_activity_user');
    if (cached && String(cached).trim() && !['local', 'server'].includes(String(cached).trim().toLowerCase())) {
      // Skip cached pure emails when we want display names (already tried profile)
      if (!_looksLikeEmail(String(cached).trim())) return String(cached).trim();
    }
  } catch { /* */ }
  if (explicit && String(explicit).trim()) return String(explicit).trim();
  return 'Owner';
}

export async function logActivity({ entityType, entityId, action, diff, user }) {
  try {
    const base = (typeof API !== 'undefined' ? API : '/api');
    const who = await resolveActivityUser(user);
    const payload = {
      entityType: entityType || 'app',
      entityId: String(entityId || 'n/a'),
      action: action || 'event',
      user: who,
      diff: diff || {},
      at: new Date().toISOString(),
    };
    const res = await fetch(`${base}/activity-logs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      console.warn('[activity] HTTP', res.status, t);
    }
  } catch (e) {
    console.warn('[activity]', e?.message || e);
  }
}

export async function getActivityLogs() {
  return apiFetch(`${API}/activity-logs`);
}


/** Unified in-app update: uses the same Control Panel detached updater endpoint. */
export async function runUpdateNow() {
  try {
    const res = await fetch('/api/control-panel/launch-script', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      return { ok: false, error: data.error || res.statusText || 'Could not launch updater' };
    }
    return { ok: true, ...data };
  } catch (e) {
    return { ok: false, error: e.message || 'network error' };
  }
}
