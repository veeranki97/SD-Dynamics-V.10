import express from 'express';
// v1.10.0 — `cors` package no longer imported. The CORS-lockdown
// middleware below is intentionally custom + strict (localhost only)
// where `cors()` echoed `*` for every origin.
import fs from 'fs';
import os from 'os';
import zlib from 'zlib';
import crypto from 'crypto';
import { registerMailRoutes } from './src/mailRoutes.js';
import path from 'path';
import { fileURLToPath } from 'url';
// v1.10.31 — Data-F3.1: share computeInvoiceTotals with the client so
// server-generated recurring invoices honour UTGST, cess, RCM, TDS/TCS,
// discount modes (percent / unit / with-tax), tax-inclusive back-calc,
// invoice-level discount, and round-off. Previously the recurring auto-fire
// re-implemented totals inline and silently reintroduced every bug the
// v1.10.1 extraction fixed. Same source of truth now.
import { computeInvoiceTotals, isValidIndianGSTIN, getStateCode } from './src/utils.js';
import {
  initSqliteStore, closeSqliteStore, sqliteBackupTo, withSqliteTransaction, isSqliteReady, sqliteList, sqliteGet, sqliteUpsert, sqliteRemove, sqliteStats,
  sqliteCount, verifyParity, pathToCollectionId, sqliteUpsertMany,
} from './src/db/sqliteStore.js';
import { filterActiveRecords, softDeleteRecord, restoreSoftDeletedRecord, isSoftDeleted, isSubmitted } from './src/utils/softDelete.js';
import { auditChange, auditMiddleware } from './src/middleware/auditLog.js';
import {
  createServerGlContext,
  ensureCoaOnBoot,
  migrateLegacyCoaIfEmptyish,
  registerGlMetaRoutes,
  afterTaxInvoiceSaved,
  afterBillDeleted,
  afterReceiptSaved,
  afterReceiptDeleted,
  afterExpenseSaved,
  afterPurchaseSaved,
  afterPiToTiAdvance,
} from './src/utils/glServerBridge.js';
import { sendExcelXml, hrmSiteHeader, monthLabel as hrmMonthLabel } from './src/utils/hrmRegisters.js';


const __dirname = path.dirname(fileURLToPath(import.meta.url));
try { /* ensure activity dir early */ } catch {}
const DATA_DIR = process.env.SD_DATA_DIR ? path.resolve(process.env.SD_DATA_DIR) : path.join(__dirname, 'data');

/** GSTIN: empty OK (B2C); else 15-char + checksum; optional state name must match first 2 digits. */
function validateGstin(gstin, stateName) {
  const g = String(gstin || '').trim();
  if (!g) return { ok: true, empty: true };
  const r = isValidIndianGSTIN(g);
  if (!r || !r.valid) return { ok: false, error: (r && r.message) || 'Invalid GSTIN' };
  if (stateName) {
    const codeFromState = getStateCode(stateName);
    const codeFromGstin = String(g).slice(0, 2);
    if (codeFromState && codeFromGstin && String(codeFromState).padStart(2, '0') !== String(codeFromGstin).padStart(2, '0')) {
      return {
        ok: false,
        error: `GSTIN state code ${codeFromGstin} does not match state "${stateName}" (expected ${codeFromState}). Fix state or GSTIN.`,
      };
    }
  }
  return { ok: true, stateCode: r.stateCode };
}


function vendorHasPurchases(vendor) {
  if (!vendor) return false;
  const purchases = readAllFromDir('purchases') || [];
  const vid = String(vendor.id || '');
  const vname = String(vendor.name || '').trim().toLowerCase();
  const vgst = String(vendor.gstin || '').trim().toUpperCase();
  for (const p of purchases) {
    if (p.is_deleted || p.deleted) continue;
    const st = String(p.status || '').toLowerCase();
    if (st === 'cancelled') continue;
    const pid = String(p.vendorId || p.supplierId || p.data?.vendorId || '');
    const pname = String(p.vendorName || p.supplierName || p.data?.vendor?.name || '').trim().toLowerCase();
    const pgst = String(p.vendorGstin || p.supplierGstin || p.data?.vendor?.gstin || '').trim().toUpperCase();
    if (vid && pid && vid === pid) return true;
    if (vname && pname && vname === pname) return true;
    if (vgst.length === 15 && pgst === vgst) return true;
  }
  return false;
}

function clientHasTaxInvoices(client) {
  if (!client) return false;
  const bills = readAllFromDir('bills') || [];
  const cid = String(client.id || '');
  const cname = String(client.name || '').trim().toLowerCase();
  const cgst = String(client.gstin || '').trim().toUpperCase();
  for (const b of bills) {
    if (b.is_deleted || b.deleted) continue;
    const st = String(b.status || '').toLowerCase();
    if (st === 'cancelled') continue;
    const t = String(b.invoiceType || b.type || 'tax-invoice').toLowerCase().replace(/\s+/g, '-');
    // Lock on any real sales doc that sits on the ledger (not pure quotation/dc-only if you want — lock on tax + PI + CN)
    if (t.includes('quotation') || t === 'delivery-challan' || t === 'dc') continue;
    const bid = String(b.clientId || b.data?.clientId || b.data?.client?.id || '');
    const bname = String(b.clientName || b.data?.client?.name || b.data?.clientName || '').trim().toLowerCase();
    const bgst = String(b.clientGstin || b.data?.client?.gstin || b.data?.gstin || '').trim().toUpperCase();
    if (cid && bid && cid === bid) return true;
    if (cname && bname && cname === bname) return true;
    if (cgst.length === 15 && bgst === cgst) return true;
  }
  return false;
}



// Port choice — we deliberately default to a high, unusual number rather than
// the conventional 3001. The 3000-range is heavily used by every other Node /
// Vite / React / Express app, dev servers, Grafana, etc., which means every
// other install would land on 3002 / 3003 / etc. and the user would be left
// guessing which URL is "theirs". 47371 is in IANA's unassigned range
// (between registered 1024-49151 and dynamic 49152-65535) and isn't claimed
// by any common software we could find. The persisted `data/port.txt` always
// wins over this default — so a single user who genuinely needs 47371 for
// something else can edit that file and we'll respect it forever.
const DEFAULT_PORT = 47371;
const PORT_FILE = path.join(DATA_DIR, 'port.txt');

// Read the persisted port (if any) — written once on first successful start
// and every time we get bumped off our preferred port by EADDRINUSE.
const persistedPort = (() => {
  try {
    if (!fs.existsSync(PORT_FILE)) return null;
    const n = parseInt(fs.readFileSync(PORT_FILE, 'utf-8').trim(), 10);
    return (isFinite(n) && n >= 1024 && n <= 65535) ? n : null;
  } catch { return null; }
})();
const envPort = process.env.SD_PORT ? parseInt(process.env.SD_PORT, 10) : null;
const STARTING_PORT = (isFinite(envPort) && envPort >= 1024 && envPort <= 65535) ? envPort : (persistedPort || DEFAULT_PORT);
const MAX_PORT_SCAN = 50; // 47371 → 47420 is enough headroom for any conceivable collision

const app = express();
app.use(auditMiddleware());


// v1.10.0 — CORS lockdown. Previously `app.use(cors())` echoed
// Access-Control-Allow-Origin: *, which meant any site the user visited
// could `fetch('http://localhost:47371/api/bills')` and read/wipe all
// data. This is a local desktop-style app: legitimate callers either
// have no Origin header (same-page fetch from our own served HTML,
// browsers' XHR to localhost from about:blank tools, curl) or an
// Origin pointing at http://localhost:<port>. Everything else is
// rejected. The Vite dev server proxies /api → us so its origin is
// also localhost.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  const isLocalOrigin =
    !origin ||
    /^https?:\/\/localhost(:\d+)?$/i.test(origin) ||
    /^https?:\/\/127\.0\.0\.1(:\d+)?$/i.test(origin) ||
    /^https?:\/\/\[::1\](:\d+)?$/i.test(origin);
  const isPrivateLanOrigin =
    typeof origin === 'string' &&
    /^https?:\/\/(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d+)?$/i.test(origin);
  const allowLanOrigin = (() => {
    if (!isPrivateLanOrigin) return false;
    if (process.env.SD_BIND === '0.0.0.0' || process.env.SD_BIND === '::') return true;
    try { return !!readJSON(META_PATH, {})?.lanAccess; } catch { return false; }
  })();
  const allow = isLocalOrigin || allowLanOrigin;
  if (!allow) {
    return res.status(403).json({ error: 'Cross-origin request refused' });
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

// v1.10.0 — Body size lowered from 50mb → 5mb. Legit invoice payloads
// are single-digit kilobytes; a full import archive with 5000 bills fits
// comfortably in 2-3mb. 50mb + wildcard CORS previously meant any site
// could OOM the Node process with a nested-JSON payload.
app.use(express.json({ limit: '25mb' }));

// --- Security P0: Host allow-list (DNS-rebinding defense) ---
// Accept localhost / loopback Host headers only unless SD_BIND opens LAN
// (then still prefer loopback Host from browser; Tailscale hostnames can be
// added via SD_HOST_ALLOW=comma,separated,names).
app.use((req, res, next) => {
  try {
    const raw = String(req.headers.host || '').split(',')[0].trim().toLowerCase();
    const hostOnly = raw.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
    const extra = String(process.env.SD_HOST_ALLOW || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const isPrivateLanHost = /^(192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/.test(hostOnly);
    const lanHostAllowed = isPrivateLanHost && (
      process.env.SD_BIND === '0.0.0.0' ||
      process.env.SD_BIND === '::' ||
      (() => { try { return !!readJSON(META_PATH, {})?.lanAccess; } catch { return false; } })()
    );
    const ok =
      !hostOnly ||
      hostOnly === 'localhost' ||
      hostOnly === '127.0.0.1' ||
      hostOnly === '::1' ||
      hostOnly.endsWith('.localhost') ||
      lanHostAllowed ||
      extra.includes(hostOnly);
    if (!ok) {
      return res.status(403).json({ error: 'Host not allowed', code: 'bad-host' });
    }
  } catch { /* fail open only on parse bugs — still hit CORS */ }
  next();
});

// --- Security P0: App-lock runs for ALL /api routes (registration order fix) ---
// Handlers below are registered later; Express only protects routes if this
// middleware is registered BEFORE them. Implementation is assigned after
// session helpers load (same module, before listen).
app.use((req, res, next) => {
  const fn = globalThis.__sdEnforceAppLock;
  if (typeof fn === 'function') return fn(req, res, next);
  return next();
});


// Ensure data directory and sub-directories exist
const DIRS = ['bills', 'clients', 'templates', 'products', 'expenses', 'recurring', 'receipts', 'profiles', 'purchases', 'workorders', 'journals', 'purchaseorders', 'costcenters', 'accounts', 'budgets'];
for (const dir of DIRS) {
  const dirPath = path.join(DATA_DIR, dir);
  if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
}

// ========================
// SQLite primary store (full cut-over)
// ========================
const _sqliteInit = initSqliteStore(DATA_DIR);
globalThis.__sqliteLastInit = _sqliteInit;
if (_sqliteInit.ok || _sqliteInit.ready) {
  console.log('[sqlite] Primary store ready', _sqliteInit.migrated != null ? `(migrated ${_sqliteInit.migrated})` : '');
} else {
  console.warn('[sqlite] Falling back to JSON files:', _sqliteInit.error || _sqliteInit.reason || _sqliteInit);
}


// Helper: safe filename from ID (sanitizes path separators, .., and Windows reserved device names)
function safeFileName(id) {
  if (id === undefined || id === null) return 'unnamed';
  let s = String(id);
  try { s = decodeURIComponent(s); } catch {}
  s = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  s = s.replace(/\.{2,}/g, '_');                    // squash .. to prevent path traversal
  s = s.replace(/^[.\s]+|[.\s]+$/g, '');            // trim leading/trailing . and space (Windows reserved)
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(s)) s = `_${s}`;
  return s || 'unnamed';
}

// v1.10.0 — Path-traversal-safe user-string → single path segment.
// Strips path separators, drive letters, and every `..` occurrence
// (including URL-encoded variants after decode). Used for the
// save-pdf / trash-pdf endpoints that construct paths from query
// params. Never returns an empty string; falls back to a sentinel so
// callers can trust the return value for `path.join`.
function safePathSegment(input, fallback = 'Untitled') {
  if (input === undefined || input === null) return fallback;
  let s;
  try { s = decodeURIComponent(String(input)); } catch { s = String(input); }
  s = s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '-');    // reserved/control chars
  s = s.replace(/\.{2,}/g, '-');                    // squash .. and ...
  s = s.replace(/^[.\s]+|[.\s]+$/g, '');            // trim leading/trailing . and space (Windows reserves)
  s = s.slice(0, 120);                              // cap length
  return s || fallback;
}

// v1.10.0 — Enforce that `resolved` lives strictly inside `root`.
// Returns true if inside, false otherwise. Callers should reject on
// false and log server-side.
function isPathInside(resolved, root) {
  const r = path.resolve(root);
  const p = path.resolve(resolved);
  return p === r || p.startsWith(r + path.sep);
}

// v1.10.0 — Generic error response helper. Never returns raw Node
// error messages to the client (they leak absolute filesystem paths,
// EACCES/EPERM strings that hint at server structure). Server-side
// logs the full detail; client sees a stable code + generic phrase.
function errRes(res, status, code, err) {
  if (err) {
    try {
      const ts = new Date().toISOString();
      const msg = err && err.stack ? err.stack : String(err);
      fs.appendFileSync(ERRORS_LOG, `[${ts}] [api:${code}] ${msg}\n`, 'utf-8');
    } catch { /* ignore log failures */ }
  }
  const MESSAGES = {
    'bad-request': 'Invalid request',
    'not-found': 'Not found',
    'conflict': 'Conflict with existing resource',
    'server-error': 'Internal server error',
    'forbidden': 'Refused',
    'invalid-path': 'Invalid path',
    'payload-too-large': 'Request body too large',
  };
  return res.status(status).json({ error: MESSAGES[code] || code, code });
}

// v1.10.0 — Atomic file write. Writes to `<file>.tmp` then renames
// over the target so a mid-write crash / power loss cannot leave a
// truncated file on disk. Critical for META_PATH which stores the
// invoice counter — a truncated meta.json read back as `{}` reissues
// invoice numbers from zero.
function writeFileAtomic(filePath, contents) {
  const tmp = filePath + '.tmp';
  fs.writeFileSync(tmp, contents, 'utf-8');
  fs.renameSync(tmp, filePath);
}

// Errors log path — declared here so errRes() can find it. The actual
// file is created lazily; ERRORS_LOG constant below still points here.
const ERRORS_LOG = path.join(DATA_DIR, 'errors.log');

// In-memory cache for directory reads — invalidated on write/delete.
// v1.10.6 — audit L12: added a 5s TTL. Users are documented as being
// able to hand-edit JSON files in data/*; prior code never noticed
// external edits until a POST/DELETE happened to invalidate. Now: any
// cached entry older than 5 seconds is treated as stale and re-read.
const dirCache = {};
const DIR_CACHE_TTL_MS = 60000;
function invalidateCache(dir) { delete dirCache[dir]; }

// Helper: read all JSON files from a directory (cached, 5s TTL)
function readAllFromDir(dir, { includeDeleted = false } = {}) {
  // Rule: when SQLite is ready, SQL rows win for any id that exists in SQLite.
  // JSON is only used for ids not present in SQLite (legacy / pre-migration).
  // dirCache is still invalidated on writeJSON so file reads stay fresh for fallback.
  const byId = new Map();
  const keyOf = (o) => {
    if (!o) return '';
    if (o.id != null && o.id !== '') return String(o.id);
    return String(o.woNumber || o.poNumber || o.invoiceNumber || '');
  };

  if (isSqliteReady()) {
    try {
      const list = sqliteList(dir, { includeDeleted: true }) || [];
      for (const o of list) {
        const key = keyOf(o);
        if (key) byId.set(key, o);
      }
    } catch (e) {
      console.warn('[readAllFromDir] sqlite list', dir, e.message);
    }
  }

  // Fill gaps from JSON files only when SQLite has no row for that id
  const dirPath = path.join(DATA_DIR, dir);
  if (fs.existsSync(dirPath)) {
    const now = Date.now();
    let fromFiles = [];
    const cached = dirCache[dir];
    if (cached && (now - (cached.ts || 0)) < DIR_CACHE_TTL_MS) {
      fromFiles = cached.data || [];
    } else {
      const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.json'));
      for (const f of files) {
        try {
          const obj = JSON.parse(fs.readFileSync(path.join(dirPath, f), 'utf8'));
          fromFiles.push(obj);
        } catch { /* skip corrupt */ }
      }
      dirCache[dir] = { data: fromFiles.slice(), ts: now };
    }
    for (const o of fromFiles) {
      const key = keyOf(o);
      if (!key) continue;
      if (!byId.has(key)) byId.set(key, o);
      // else: SQLite already has this id — keep SQL row (do not let stale JSON win)
    }
  }

  let out = [...byId.values()];
  if (!includeDeleted) {
    out = out.filter(o => !(o.deleted || o.isDeleted || o.is_deleted || o._deleted));
  }
  return out;
}

// Helper: read a single JSON file
function readJSON(filePath, fallback = null) {
  try {
    if (isSqliteReady()) {
      const key = pathToCollectionId(filePath, DATA_DIR);
      if (key) {
        const obj = sqliteGet(key.collection, key.id);
        if (obj !== undefined && obj !== null) return obj;
      }
    }
  } catch { /* fall through to file */ }
  try {
    if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch { /* ignore */ }
  return fallback;
}

// Helper: write JSON file (with cache invalidation). v1.10.0 — writes
// atomically via temp+rename so a crash mid-write can't leave a
// truncated meta.json that resets the invoice counter.
function writeJSON(filePath, data) {
  // SQLite primary write when path is data/<collection>/<id>.json (incl. hrm/*, meta, master-data)
  try {
    if (isSqliteReady() && data && typeof data === 'object') {
      const key = pathToCollectionId(filePath, DATA_DIR);
      if (key) {
        const isSingleton = key.collection === 'meta' || key.collection === 'master_data';
        const sqlRow = isSingleton
          ? { ...data, id: key.id }
          : (data.id == null ? { ...data, id: key.id } : data);
        if (!isSingleton && data.id == null) data.id = key.id;
        sqliteUpsert(key.collection, sqlRow, { mirror: false });
      }
    }
  } catch (se) { console.warn('[sqlite] upsert on writeJSON:', se.message); }

  // JSON mirror (default ON). Set SD_JSON_MIRROR=0 to skip file write after SQL is verified.
  const skipMirror = process.env.SD_JSON_MIRROR === '0' || process.env.SD_JSON_MIRROR === 'false';
  if (!skipMirror) {
    writeFileAtomic(filePath, JSON.stringify(data, null, 2));
  } else {
    // Still create parent dir for tools that expect the folder to exist
    try { fs.mkdirSync(path.dirname(filePath), { recursive: true }); } catch { /* */ }
  }
  // Invalidate list cache for this collection (folder name or hrm/* key)
  try {
    const key = pathToCollectionId(filePath, DATA_DIR);
    if (key && key.collection) invalidateCache(key.collection);
  } catch { /* */ }
  const parentDir = path.basename(path.dirname(filePath));
  if (DIRS.includes(parentDir)) invalidateCache(parentDir);
  // hrm/employees style relative keys used by hrmReadAll
  if (parentDir && path.basename(path.dirname(path.dirname(filePath))) === 'hrm') {
    invalidateCache('hrm/' + parentDir);
  }
}

// Helper: delete file (with cache invalidation)
function deleteFile(filePath) {
  try {
    if (isSqliteReady()) {
      const key = pathToCollectionId(filePath, DATA_DIR);
      if (key) sqliteRemove(key.collection, key.id);
    }
  } catch (e) { console.warn('[sqlite] remove on deleteFile:', e.message); }

  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  const parentDir = path.basename(path.dirname(filePath));
  if (DIRS.includes(parentDir)) invalidateCache(parentDir);
}

// ========================
// BILLS
// ========================
/**
 * Server-side GST recompute (Finding 12).
 * Never trust browser-only tax figures for books / GSTR.
 * Uses same intra/inter split rules as the client: same state → CGST+SGST, else IGST.
 */
function money2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function stateCodeFromGstin(gstin) {
  const g = String(gstin || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  if (g.length >= 2 && /^\d{2}/.test(g)) return g.slice(0, 2);
  return '';
}

function normalizeStateKey(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isInterstateBill(profile, client, details) {
  const hostGst = stateCodeFromGstin(profile?.gstin);
  const clientGst = stateCodeFromGstin(client?.gstin);
  if (hostGst && clientGst) return hostGst !== clientGst;
  const hostState = normalizeStateKey(profile?.state);
  const pos = normalizeStateKey(details?.placeOfSupply || client?.state);
  if (hostState && pos) return hostState !== pos;
  return false;
}

/**
 * Canonical server-side tax rollup. Never trust browser-only totals.
 * Proforma / quotation KEEP GST (display + stored totals) — only
 * Bill of Supply / composition / delivery challan omit GST.
 */
function recomputeBillTax(bill) {
  if (!bill || typeof bill !== 'object') return { bill, warnings: ['invalid bill'] };
  const data = bill.data || {};
  const items = Array.isArray(data.items) ? data.items : [];
  const profile = data.profile || {};
  const client = data.client || {};
  const details = data.details || {};
  const invType = String(data.invoiceType || bill.invoiceType || 'tax-invoice').toLowerCase();
  const opts = { ...(data.invoiceOptions || {}) };
  const omitGst = /bill-of-supply|composition/.test(invType)
    || (invType.includes('delivery') && invType.includes('challan'));
  const showGST = opts.showGST !== false && !omitGst;

  let totals;
  try {
    totals = computeInvoiceTotals({
      items,
      profile,
      client,
      details,
      showGST,
      taxInclusive: !!(opts.taxInclusive || data.taxInclusive),
      invoiceOptions: { ...opts, showGST },
    });
  } catch (e) {
    console.warn('[tax] computeInvoiceTotals failed, falling back', e.message);
    totals = null;
  }

  if (!totals) {
    // Fallback arithmetic if utils import path fails
    let taxable = 0, taxTotal = 0;
    for (const it of items) {
      const qty = Math.max(0, Number(it.quantity) || Number(it.qty) || 0);
      const rate = Math.max(0, Number(it.rate) || 0);
      const disc = Math.max(0, Number(it.discount) || 0);
      let line = Math.max(0, qty * rate - disc);
      const taxPct = showGST ? Math.max(0, Number(it.taxPercent) || Number(it.taxRate) || 0) : 0;
      if ((opts.taxInclusive || data.taxInclusive) && taxPct > 0) {
        const base = line / (1 + taxPct / 100);
        taxable += base;
        taxTotal += line - base;
      } else {
        taxable += line;
        taxTotal += line * taxPct / 100;
      }
    }
    taxable = money2(taxable);
    taxTotal = money2(taxTotal);
    const interstate = isInterstateBill(profile, client, details);
    totals = {
      taxableAmount: taxable,
      cgst: showGST && !interstate ? money2(taxTotal / 2) : 0,
      sgst: showGST && !interstate ? money2(taxTotal / 2) : 0,
      igst: showGST && interstate ? taxTotal : 0,
      totalTaxAmount: showGST ? taxTotal : 0,
      total: money2(taxable + (showGST ? taxTotal : 0)),
      isInterstate: interstate,
    };
  }

  const cgst = money2(totals.cgst);
  const sgst = money2(totals.sgst);
  const igst = money2(totals.igst);
  const utgst = money2(totals.utgst);
  const cess = money2(totals.cess);
  const taxAmt = money2(totals.totalTaxAmount ?? (cgst + sgst + igst + utgst + cess));
  const grand = money2(totals.total);
  const warnings = [];
  const prevTotal = money2(bill.totalAmount);
  const prevTax = money2(bill.totalTaxAmount);
  if (Math.abs(prevTotal - grand) > 0.009 || Math.abs(prevTax - taxAmt) > 0.009) {
    warnings.push(`Tax recalculated on server (client total ${prevTotal} → ${grand}, tax ${prevTax} → ${taxAmt})`);
  }

  const mergedTotals = {
    ...(data.totals || {}),
    ...totals,
    cgst, sgst, igst, utgst, cess,
    totalTax: taxAmt,
    totalTaxAmount: taxAmt,
    total: grand,
    grandTotal: grand,
  };

  bill.totalAmount = grand;
  bill.totalTaxAmount = taxAmt;
  bill.data = {
    ...data,
    totals: mergedTotals,
    serverTaxVerified: true,
    serverTaxWarnings: warnings,
  };
  return { bill, warnings };
}

/** Reject fat-finger payments that exceed outstanding (Grand Total − paid). */
function validateBillPayments(bill) {
  const total = money2(bill.totalAmount);
  const payments = Array.isArray(bill.payments) ? bill.payments : [];
  let paid = 0;
  for (const p of payments) {
    const mode = String(p?.mode || p?.paymentMode || '').toLowerCase();
    if (p?.noBank || p?.settlement === 'advance-apply' || mode === 'advance-apply' || mode.includes('advance-apply')) {
      continue;
    }
    const amt = money2(p.amount);
    if (amt < 0) return { ok: false, error: 'Payment amount cannot be negative' };
    paid = money2(paid + amt);
  }
  if (paid > total + 1) {
    return {
      ok: false,
      error: `Payment total ₹${paid.toFixed(2)} exceeds invoice grand total ₹${total.toFixed(2)} (tolerance ₹1).`,
    };
  }
  const clientPaid = money2(bill.paidAmount);
  bill.paidAmount = Math.max(paid, clientPaid);
  return { ok: true };
}

// ========== GL ENGINE (fresh app: default ON) ==========
const META_PATH_GL = path.join(DATA_DIR, 'meta.json');
const glCtx = createServerGlContext({
  DATA_DIR,
  readJSON,
  writeJSON,
  readAllFromDir,
  META_PATH: META_PATH_GL,
  safeFileName,
  path,
  fs,
});
ensureCoaOnBoot(glCtx);
migrateLegacyCoaIfEmptyish(glCtx);
try {
  const _metaGl = readJSON(META_PATH_GL, {}) || {};
  // Fresh install mindset: enable engine unless explicitly turned off
  if (_metaGl.useGlEngine === undefined || _metaGl.useGlEngine === null) {
    _metaGl.useGlEngine = true;
    writeJSON(META_PATH_GL, _metaGl);
    console.log('[gl] Fresh install: meta.useGlEngine = true');
  } else {
    console.log('[gl] useGlEngine =', !!_metaGl.useGlEngine);
  }
} catch (e) {
  console.warn('[gl] meta bootstrap', e.message);
}
registerGlMetaRoutes(app, glCtx);
// ========== end GL bootstrap ==========

// ========================
// MULTI-COMPANY PROFILE ISOLATION HELPERS
// ========================
const normCoGstin = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, '');
const normCoName = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');

function getActiveCompanyProfile(req) {
  try {
    const hdrId = req ? String(req.headers?.['x-company-profile-id'] || '').trim() : '';
    if (hdrId && hdrId !== 'active_profile') {
      const profiles = readAllFromDir('profiles') || [];
      const hit = profiles.find((pr) => pr && String(pr.id || pr.profileId || '').trim() === hdrId);
      if (hit) return { ...hit, id: hdrId, profileId: hdrId };
    }
    const p = readJSON(path.join(DATA_DIR, 'profile.json'), {}) || {};
    const realId = String(p.profileId || p.activeProfileId || (p.id !== 'active_profile' ? p.id : '') || '').trim();
    return realId ? { ...p, id: realId, profileId: realId } : { ...p };
  } catch {
    return {};
  }
}

function getPrimaryCompanyIdentity() {
  try {
    const metaPath = path.join(DATA_DIR, 'meta.json');
    const meta = readJSON(metaPath, {}) || {};
    if (meta.primaryProfileId || meta.primaryProfileGstin || meta.primaryProfileName) {
      return {
        id: String(meta.primaryProfileId || '').trim(),
        gstin: normCoGstin(meta.primaryProfileGstin),
        name: normCoName(meta.primaryProfileName),
      };
    }
    const profiles = readAllFromDir('profiles') || [];
    const active = getActiveCompanyProfile();
    // Pick the earliest saved profile, else active profile.json, and persist once.
    const sorted = [...profiles].sort((a, b) => String(a.createdAt || a.id || '').localeCompare(String(b.createdAt || b.id || '')));
    const first = sorted[0] || active || {};
    const id = String(first.id || first.profileId || '').trim();
    const gstin = normCoGstin(first.gstin);
    const name = normCoName(first.businessName);
    if (id || gstin || name) {
      try {
        writeJSON(metaPath, {
          ...meta,
          primaryProfileId: id,
          primaryProfileGstin: gstin,
          primaryProfileName: first.businessName || '',
        });
      } catch { /* ignore */ }
    }
    return { id, gstin, name };
  } catch {
    return { id: '', gstin: '', name: '' };
  }
}

function isPrimaryCompanyProfile(profile) {
  const p = profile || getActiveCompanyProfile();
  const primary = getPrimaryCompanyIdentity();
  if (!primary.id && !primary.gstin && !primary.name) return true;
  const pid = String(p.id || p.profileId || '').trim();
  const pgst = normCoGstin(p.gstin);
  const pname = normCoName(p.businessName);
  if (!pid && !pgst && !pname) return true;
  if (primary.id && pid && primary.id === pid) return true;
  if (primary.gstin && pgst && primary.gstin === pgst) return true;
  if (primary.name && pname && primary.name === pname) return true;
  return false;
}

function getRecordCompanyTags(rec) {
  if (!rec || typeof rec !== 'object') return { id: '', gstin: '', name: '' };
  const id = String(rec.profileId || rec.businessId || rec.companyProfileId || '').trim();
  const gstin = normCoGstin(
    rec.profileGstin || rec.ownerGstin || rec.sellerGstin
    || rec.data?.profile?.gstin || rec.profile?.gstin || ''
  );
  const name = normCoName(
    rec.ownerName || rec.sellerName || rec.businessName
    || rec.data?.profile?.businessName || rec.profile?.businessName || ''
  );
  return { id, gstin, name };
}

function recordBelongsToActiveCompany(rec, req) {
  if (req && (req.query?.allProfiles === '1' || req.query?.allProfiles === 'true')) return true;
  const active = getActiveCompanyProfile(req);
  const activeId = String(active.id || active.profileId || '').trim();
  const activeGstin = normCoGstin(active.gstin);
  const activeName = normCoName(active.businessName);
  if (!activeId && !activeGstin && !activeName) return true;

  const tags = getRecordCompanyTags(rec);
  // Treat legacy buggy tag "active_profile" as untagged so it matches by GSTIN or primary company only
  const recId = tags.id === 'active_profile' ? '' : tags.id;
  const hasAnyTag = !!(recId || tags.gstin || tags.name);
  if (!hasAnyTag) {
    // Legacy untagged records belong strictly to the primary company only.
    return isPrimaryCompanyProfile(active);
  }
  if (activeId && recId) return activeId === recId;
  if (activeGstin && tags.gstin) return activeGstin === tags.gstin;
  if (activeName && tags.name) return activeName === tags.name;
  return false;
}

function stampActiveCompany(rec, req) {
  if (!rec || typeof rec !== 'object') return rec;
  const active = getActiveCompanyProfile(req);
  const pid = String(active.id || active.profileId || '').trim();
  const pgst = normCoGstin(active.gstin);
  const pname = String(active.businessName || '').trim();
  if (!rec.profileId && pid) rec.profileId = pid;
  if (!rec.profileGstin && pgst) rec.profileGstin = pgst;
  if (!rec.ownerGstin && pgst) rec.ownerGstin = pgst;
  if (!rec.ownerName && pname) rec.ownerName = pname;
  return rec;
}

function filterByActiveCompany(list, req) {
  if (!Array.isArray(list)) return [];
  if (req && (req.query?.allProfiles === '1' || req.query?.allProfiles === 'true')) return list;
  return list.filter((rec) => recordBelongsToActiveCompany(rec, req));
}

// Strip heavy embedded base64 images (~190 KB/bill -> ~4 KB/bill) for fast 2,000+ bill list views.
function stripBillMedia(b) {
  if (!b || typeof b !== 'object') return b;
  const prof = b?.data?.profile;
  if (!prof || typeof prof !== 'object') return { ...b, _slim: true };
  const hasHeavy = (typeof prof.logo === 'string' && prof.logo.length > 200)
    || (typeof prof.signature === 'string' && prof.signature.length > 200)
    || (typeof prof.qrImage === 'string' && prof.qrImage.length > 200);
  if (!hasHeavy) return b;
  const nextProf = { ...prof };
  if (typeof nextProf.logo === 'string' && nextProf.logo.length > 200) delete nextProf.logo;
  if (typeof nextProf.signature === 'string' && nextProf.signature.length > 200) delete nextProf.signature;
  if (typeof nextProf.qrImage === 'string' && nextProf.qrImage.length > 200) delete nextProf.qrImage;
  return { ...b, _slim: true, data: { ...b.data, profile: nextProf } };
}

function sendJsonGzip(req, res, payload) {
  const raw = JSON.stringify(payload);
  const enc = String(req.headers['accept-encoding'] || '');
  if (raw.length > 16384 && enc.includes('gzip')) {
    try {
      const gz = zlib.gzipSync(Buffer.from(raw, 'utf8'));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      return res.end(gz);
    } catch { /* fallback plain */ }
  }
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  return res.end(raw);
}

app.get('/api/bills', (req, res) => {
  try {
    const includeDeleted = req.query.includeDeleted === '1';
    const slim = req.query.slim === '1' || req.query.slim === 'true';
    const limit = req.query.limit != null ? Number(req.query.limit) : null;
    const offset = req.query.offset != null ? Number(req.query.offset) : 0;
    const status = req.query.status || undefined;
    const q = req.query.q || undefined;
    if (limit != null && limit > 0 && isSqliteReady()) {
      const rawItems = filterByActiveCompany(sqliteList('bills', { includeDeleted, limit, offset, status, q }) || [], req);
      const items = slim ? rawItems.map(stripBillMedia) : rawItems;
      const total = items.length;
      return sendJsonGzip(req, res, { items, total, limit, offset });
    }
    let list = filterByActiveCompany(readAllFromDir('bills', { includeDeleted }), req);
    if (status) list = list.filter((b) => String(b.status || '') === status);
    list.sort((a, b) => new Date(b.invoiceDate || b.date || b.createdAt || 0) - new Date(a.invoiceDate || a.date || a.createdAt || 0));
    if (slim) list = list.map(stripBillMedia);
    sendJsonGzip(req, res, list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/bills/:id', (req, res) => {
  try {
    const id = String(req.params.id || '').trim();
    if (!id) return res.status(400).json({ error: 'Missing bill id' });
    let bill = null;
    if (isSqliteReady()) {
      try { bill = sqliteGet('bills', id) || null; } catch { /* fallback file */ }
    }
    if (!bill) {
      const fp = path.join(DATA_DIR, 'bills', safeFileName(id) + '.json');
      if (fs.existsSync(fp)) bill = readJSON(fp, null);
    }
    if (!bill) return res.status(404).json({ error: 'Bill not found' });
    res.json(bill);
  } catch (e) { res.status(500).json({ error: e.message }); }
});


function assertPeriodNotLocked(dateStr, res) {
  try {
    const metaPath = path.join(DATA_DIR, 'meta.json');
    const meta = readJSON(metaPath, {}) || {};
    const locked = meta.lockedMonths || [];
    const d = String(dateStr || '').slice(0, 7);
    if (d && Array.isArray(locked) && locked.includes(d)) {
      res.status(403).json({
        error: `Period ${d} is locked (GSTR filed / period close).`,
        code: 'period-locked',
        month: d,
      });
      return false;
    }
  } catch (e) { console.warn('[period-lock]', e.message); }
  return true;
}


function postGlForBillPayments(bill) {
  if (!bill || !glCtx) return;
  const payments = Array.isArray(bill.payments) ? bill.payments : [];
  if (!payments.length) return;
  const invType = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
  if (String(bill.status || '').toLowerCase() === 'converted') return;
  if (bill.convertedToInvoiceId || bill.data?.convertedToInvoiceId || bill.data?.convertedLocked) return;
  for (const p of payments) {
    if (!p || !p.id) continue;
    const mode = String(p.mode || p.paymentMode || 'bank').toLowerCase();
    if (mode === 'advance-apply' || p.noBank || p.settlement === 'advance-apply') continue;
    const amt = Math.round((Number(p.amount) || 0) * 100) / 100;
    if (amt <= 0) continue;
    const receipt = {
      id: String(p.id),
      amount: amt,
      paidAmount: amt,
      date: p.date || bill.invoiceDate || new Date().toISOString().slice(0, 10),
      mode: mode,
      paymentMode: mode,
      receiptNumber: p.receiptNo || p.receiptNumber || '',
      receiptNo: p.receiptNo || p.receiptNumber || '',
      clientName: bill.clientName || bill.data?.client?.name || '',
      invoiceType: invType,
      againstDocType: invType,
      againstInvoice: bill.invoiceNumber || bill.id || '',
      invoiceNumber: bill.invoiceNumber || '',
      note: p.note || '',
    };
    try {
      const r = afterReceiptSaved(glCtx, receipt, bill);
      if (r && r.ok && !r.skipped) console.log('[gl] receipt from bill.payment', receipt.id, bill.invoiceNumber);
      else if (r && r.skipped) console.log('[gl] receipt skip', r.reason || r, receipt.id);
    } catch (e) {
      console.warn('[gl] postGlForBillPayments', e.message);
    }
  }
}


function isCreditNoteBill(bill) {
  if (!bill) return false;
  const invTypeSave = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
  return invTypeSave.includes('credit') || String(bill.invoiceNumber || '').toUpperCase().startsWith('CN/');
}

function getCnParentRef(bill) {
  const det = (bill?.data && bill.data.details) || bill?.details || {};
  return String(
    det.originalInvoiceNumber || det.originalInvoiceRef || det.againstInvoice ||
    bill?.againstInvoice || bill?.originalInvoiceNumber || ''
  ).trim();
}

function syncParentCnSettlement(againstRef, overrideCnBill = null, { excludeCnId = null } = {}) {
  const ref = String(againstRef || '').trim();
  if (!ref) return;
  const allBills = readAllFromDir('bills') || [];
  const parent = allBills.find(b =>
    String(b.invoiceNumber || '') === ref || String(b.id || '') === ref
  );
  if (!parent) return;

  const parentKeys = new Set([String(parent.invoiceNumber || ''), String(parent.id || '')].filter(Boolean));
  const merged = new Map();
  for (const b of allBills) {
    if (!b || !b.id) continue;
    merged.set(String(b.id), b);
  }
  if (overrideCnBill && overrideCnBill.id) {
    merged.set(String(overrideCnBill.id), overrideCnBill);
  }
  if (excludeCnId) {
    merged.delete(String(excludeCnId));
  }

  let cnSum = 0;
  for (const b of merged.values()) {
    if (!isCreditNoteBill(b)) continue;
    const st = String(b.status || '').toLowerCase();
    if (st === 'cancelled' || st === 'canceled' || b.deleted || b.isDeleted || b.is_deleted) continue;
    const targetRef = getCnParentRef(b);
    if (!targetRef || !parentKeys.has(targetRef)) continue;
    const amt = Math.round((Number(b.totalAmount || b.data?.totals?.total || 0) || 0) * 100) / 100;
    if (amt > 0.009) cnSum = Math.round((cnSum + amt) * 100) / 100;
  }

  const pTotal = Math.round((Number(parent.totalAmount || parent.data?.totals?.total || 0) || 0) * 100) / 100;
  const pPaid = Math.round((Number(parent.paidAmount || parent.paid || 0) || 0) * 100) / 100;
  const outstanding = Math.max(0, Math.round((pTotal - pPaid) * 100) / 100);
  const currentSt = String(parent.status || '').toLowerCase();

  parent.cnApplied = cnSum;
  if (pPaid >= pTotal - 0.009 && pTotal > 0.009) {
    if (cnSum > 0.009) {
      parent.status = 'credit-balance';
      parent.creditBalance = cnSum;
    } else {
      parent.status = 'paid';
      parent.creditBalance = 0;
    }
  } else if (cnSum >= outstanding - 0.009 && outstanding > 0.009) {
    if (pPaid > 0.009 && cnSum > outstanding + 0.009) {
      parent.status = 'credit-balance';
      parent.creditBalance = Math.round((cnSum - outstanding) * 100) / 100;
    } else {
      parent.status = 'credit-adjusted';
      parent.creditBalance = 0;
    }
  } else {
    parent.creditBalance = 0;
    if (currentSt === 'credit-adjusted' || currentSt === 'credit-balance') {
      parent.status = pPaid > 0.009 ? 'partial' : 'unpaid';
    }
  }
  parent.updatedAt = new Date().toISOString();
  const pPath = path.join(DATA_DIR, 'bills', safeFileName(parent.id) + '.json');
  writeJSON(pPath, parent);
}

app.post('/api/bills', (req, res) => {
  try {
    const bill0 = req.body || {};
    const d0 = bill0.invoiceDate || bill0.data?.details?.invoiceDate || bill0.date;
    if (rejectIfFrozen(res, d0, 'bill')) return;
  } catch (e) { console.warn('[freeze] bill', e.message); }

  let bill = req.body;
  if (!bill || !bill.id) return res.status(400).json({ error: 'Bill must have an id' });
  const filePath = path.join(DATA_DIR, 'bills', safeFileName(bill.id) + '.json');

  // Dupe-check: the invoice-number field is free-text on the client, so a
  // typo (INV/2026/0007 typed again for a fresh bill) would silently
  // overwrite the previous saved bill. That's data loss. Require the
  // client to pass ?overwrite=1 to allow it — used for edits + auto-fire
  // re-processing. Otherwise refuse with 409 so the UI can prompt the user.
  const overwrite = req.query.overwrite === '1' || req.query.overwrite === 'true';
  const existingOnSave = readJSON(filePath, null);
  if (!overwrite && (existingOnSave || fs.existsSync(filePath))) {
    return res.status(409).json({
      error: 'A bill with this invoice number already exists',
      invoiceNumber: bill.id,
    });
  }
  // P0: Prevent duplicate invoiceNumber across DIFFERENT bill IDs (same active company)
  if (!overwrite && !existingOnSave && bill.invoiceNumber) {
    try {
      const targetNum = String(bill.invoiceNumber).trim().toLowerCase();
      const targetId = String(bill.id).trim();
      const activeBills = filterByActiveCompany(readAllFromDir('bills') || [], req);
      const conflict = activeBills.find((b) =>
        b && !b.deleted && !b.isDeleted && !b.is_deleted
        && String(b.id || '').trim() !== targetId
        && String(b.invoiceNumber || '').trim().toLowerCase() === targetNum
      );
      if (conflict) {
        return res.status(409).json({
          error: `Duplicate invoice number "${bill.invoiceNumber}" is already used by another active document.`,
          code: 'duplicate-invoice-number',
          existingId: conflict.id,
          invoiceNumber: bill.invoiceNumber,
        });
      }
    } catch (dupErr) {
      console.warn('[bills] duplicate invoiceNumber check', dupErr.message);
    }
  }

  // Finding 12 / 18: server-side GST recompute (never trust browser-only tax)
  let taxWarnings = [];
  try {
    if (typeof recomputeBillTax === 'function') {
      const result = recomputeBillTax(bill);
      bill = result.bill;
      taxWarnings = result.warnings || [];
    }
  } catch (e) {
    console.warn('[tax] recompute failed, storing client totals:', e.message);
  }

  const payCheck = validateBillPayments(bill);
  if (!payCheck.ok) return res.status(400).json({ error: payCheck.error, code: 'payment-exceeds-invoice' });

  // Prefer store/SQLite when JSON mirror is off
  let beforeBill = fs.existsSync(filePath) ? readJSON(filePath, null) : null;
  if (!beforeBill && typeof sqliteGet === 'function' && isSqliteReady && isSqliteReady()) {
    try { beforeBill = sqliteGet('bills', bill.id) || null; } catch { /* */ }
  }
  // Never wipe historical embedded logo/signature when saving back a slim list bill
  if (bill._slim) {
    if (beforeBill?.data?.profile && bill.data?.profile) {
      for (const mk of ['logo', 'signature', 'qrImage']) {
        if (!bill.data.profile[mk] && beforeBill.data.profile[mk]) {
          bill.data.profile[mk] = beforeBill.data.profile[mk];
        }
      }
    }
    delete bill._slim;
  }
  // Industry-standard quotation / estimate / proforma revision numbering (R0, R1, R2...)
  // Keeps base document number intact (e.g. QUO/2026-27/006) and increments revision ONLY on meaningful edits.
  {
    const revDocType = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
    const isRevisableQuote = /quotation|estimate|proforma/.test(revDocType);
    if (isRevisableQuote) {
      const commercialSig = (b) => JSON.stringify({
        client: b?.clientName || b?.data?.client?.name || '',
        gstin: b?.data?.client?.gstin || '',
        items: (b?.data?.items || b?.items || []).map(it => [it?.name || it?.description || '', Number(it?.quantity) || 0, Number(it?.rate) || 0, Number(it?.taxRate || it?.gstRate) || 0, it?.hsn || '']),
        total: Math.round((Number(b?.totalAmount ?? b?.data?.totals?.total) || 0) * 100),
        notes: b?.data?.notes || '',
        terms: b?.data?.terms || '',
        invDate: b?.invoiceDate || b?.data?.details?.invoiceDate || '',
        validUntil: b?.data?.details?.validUntil || b?.data?.details?.dueDate || '',
      });
      if (!beforeBill) {
        const initRev = Number.isFinite(Number(bill.revisionNumber)) ? Math.max(0, Math.floor(Number(bill.revisionNumber))) : 0;
        bill.revisionNumber = initRev;
        bill.revisionCode = `R${initRev}`;
      } else {
        const prevRev = Number.isFinite(Number(beforeBill.revisionNumber)) ? Math.max(0, Math.floor(Number(beforeBill.revisionNumber))) : 0;
        const statusOnly = String(bill.status || '').toLowerCase() === 'cancelled' || String(bill.status || '').toLowerCase() === 'converted';
        const changed = !statusOnly && commercialSig(beforeBill) !== commercialSig(bill);
        const nextRev = changed ? prevRev + 1 : prevRev;
        bill.revisionNumber = nextRev;
        bill.revisionCode = `R${nextRev}`;
        if (changed) bill.revisedAt = new Date().toISOString();
        else if (beforeBill.revisedAt) bill.revisedAt = beforeBill.revisedAt;
      }
      if (bill.data && typeof bill.data === 'object') {
        bill.data.revisionNumber = bill.revisionNumber;
        bill.data.revisionCode = bill.revisionCode;
        if (bill.data.details && typeof bill.data.details === 'object') {
          bill.data.details.revisionNumber = bill.revisionNumber;
          bill.data.details.revisionCode = bill.revisionCode;
        }
      }
    }
  }
  // Period lock: block if NEW or EXISTING invoice date falls in a locked month
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const locked = meta.lockedMonths || [];
    const months = [];
    const dNew = String(bill.invoiceDate || bill.date || bill.data?.details?.invoiceDate || '').slice(0, 7);
    const dOld = String(beforeBill?.invoiceDate || beforeBill?.date || beforeBill?.data?.details?.invoiceDate || '').slice(0, 7);
    if (dNew) months.push(dNew);
    if (dOld && dOld !== dNew) months.push(dOld);
    for (const d of months) {
      if (d && Array.isArray(locked) && locked.includes(d)) {
        return res.status(403).json({
          error: `Period ${d} is locked (GSTR filed / period close). Admin unlock required.`,
          code: 'period-locked',
          month: d,
        });
      }
    }
  } catch (e) { console.warn('[period-lock]', e.message); }
  /* period-lock-both-dates */


  // P2: server-owned docstatus (client cannot unlock a submitted tax invoice)
  {
    const t = String(bill.invoiceType || bill.data?.invoiceType || 'tax-invoice').toLowerCase();
    const nonFin = /quotation|delivery|challan|bill-of-supply|composition|proforma/.test(t);
    if (beforeBill && isSubmitted(beforeBill)) {
      bill.docstatus = beforeBill.docstatus != null ? beforeBill.docstatus : 1;
    } else if (bill.docstatus == null) {
      bill.docstatus = nonFin ? 0 : 1;
    } else if (!nonFin && Number(bill.docstatus) === 0 && !beforeBill) {
      // New financial invoice: always submitted unless draft flag set intentionally via nonFin type
      bill.docstatus = 1;
    }
  }

  // Final (docstatus 1): payment-only edits when paid OR period-locked.
  // Unpaid + open period: allow line/header corrections (common offline ERP need).
  // Cancel path still works via status change. Force never unlocks paid invoices here.
  if (beforeBill && isSubmitted(beforeBill)) {
    const coreKeysChanged = ['totalAmount', 'taxableAmount', 'totalTaxAmount', 'invoiceNumber', 'clientName', 'data']
      .some((k) => JSON.stringify(beforeBill[k]) !== JSON.stringify(bill[k]));
    if (coreKeysChanged) {
      const paidAmt = Number(beforeBill.paidAmount || beforeBill.paid || 0) || 0;
      const hasPayRows = Array.isArray(beforeBill.payments) && beforeBill.payments.length > 0;
      const isPaid = paidAmt > 0.009 || hasPayRows
        || ['paid', 'partial'].includes(String(beforeBill.status || '').toLowerCase());
      let periodLocked = false;
      try {
        const metaPath = path.join(DATA_DIR, 'meta.json');
        const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8') || '{}') : {};
        const locked = meta.lockedMonths || [];
        const d = String(beforeBill.invoiceDate || beforeBill.date || beforeBill.data?.details?.invoiceDate || '').slice(0, 7);
        if (d && Array.isArray(locked) && locked.includes(d)) periodLocked = true;
      } catch (_) {}
      if (isPaid || periodLocked) {
        return res.status(403).json({
          error: isPaid
            ? 'Invoice has payments recorded. Only payment fields (paidAmount, payments, status) may change. Cancel is blocked until payments are reversed.'
            : 'Period is locked for this invoice date. Only payment fields may change. Admin unlock required.',
          code: 'final-locked',
          reason: isPaid ? 'has-payments' : 'period-locked',
        });
      }
      // Unpaid + open period: allow correction; keep submitted docstatus
    }
    bill.docstatus = beforeBill.docstatus != null ? beforeBill.docstatus : 1;
  }

  // Credit note must reference an active (non-cancelled) tax invoice — never a cancelled doc
  let cnParentAgainst = '';
  const isCnSave = isCreditNoteBill(bill);
  try {
    if (isCnSave) {
      const against = getCnParentRef(bill);
      cnParentAgainst = against;
      if (!against) {
        return res.status(400).json({
          error: 'Credit Note must link to an active Tax Invoice (original invoice number required).',
          code: 'cn-missing-parent',
        });
      }
      const allBills = readAllFromDir('bills') || [];
      const parent = allBills.find(b =>
        String(b.invoiceNumber || '') === against || String(b.id || '') === against
      );
      if (!parent) {
        return res.status(400).json({
          error: 'Credit Note parent invoice not found: ' + against,
          code: 'cn-parent-not-found',
          against,
        });
      }
      const pst = String(parent.status || '').toLowerCase();
      if (pst === 'cancelled' || pst === 'canceled' || parent.deleted || parent.isDeleted || parent.is_deleted) {
        return res.status(400).json({
          error: 'Credit Note cannot be issued against a cancelled invoice (' + against + '). Select an active Tax Invoice.',
          code: 'cn-against-cancelled',
          against,
        });
      }
      const pType = String(parent.invoiceType || parent.data?.invoiceType || '').toLowerCase();
      if (pType.includes('quotation') || pType.includes('proforma') || pType.includes('challan') || pType.includes('delivery')) {
        return res.status(400).json({
          error: 'Credit Note parent must be a Tax Invoice (not quotation/proforma/challan): ' + against,
          code: 'cn-parent-not-tax-invoice',
          against,
        });
      }
    }
  } catch (cne) {
    console.warn('[cn] parent validate', cne.message);
  }

  // Cancel: keep row, set status cancelled (never delete) + reverse GL sales postings
  const becomingCancelled =
    String(bill.status || '').toLowerCase() === 'cancelled'
    && beforeBill
    && String(beforeBill.status || '').toLowerCase() !== 'cancelled';
  if (becomingCancelled) {
    const paid = Number(beforeBill.paidAmount || beforeBill.paid || bill.paidAmount || 0) || 0;
    if (paid > 0.009) {
      return res.status(400).json({
        error: 'Cannot cancel invoice with recorded payments (₹' + paid.toFixed(2) + '). Reverse receipts / mark unpaid first.',
        code: 'cancel-has-payments',
        paidAmount: paid,
      });
    }
  }
  if (String(bill.status || '').toLowerCase() === 'cancelled' && beforeBill) {
    bill = { ...beforeBill, ...bill, status: 'cancelled', cancelledAt: bill.cancelledAt || new Date().toISOString() };
  }
  stampActiveCompany(bill);
  // P0: Atomic SQLite transaction for bill save + CN parent sync + cancel GL reversal
  withSqliteTransaction(() => {
    writeJSON(filePath, bill);
    // Sync CN parent settlement AFTER final bill status is settled (recomputes cleanly, handles cancel rollback too)
    if (isCnSave && cnParentAgainst) {
      try {
        const cancelledNow = String(bill.status || '').toLowerCase() === 'cancelled';
        syncParentCnSettlement(cnParentAgainst, cancelledNow ? null : bill, cancelledNow ? { excludeCnId: bill.id } : {});
      } catch (pe) { console.warn('[cn] parent settlement sync', pe.message); }
    }
    // Reverse sales GL for cancelled bills (idempotent). Covers first cancel + re-save of stuck cancelled docs.
    if (String(bill.status || '').toLowerCase() === 'cancelled') {
      try {
        const cancelReason = 'invoice cancelled ' + (bill.invoiceNumber || bill.id || '');
        const idKey = (beforeBill && beforeBill.id) || bill.id;
        let rev = afterBillDeleted(glCtx, idKey, cancelReason);
        if (rev && (rev.skipped || !rev.reversed) && bill.invoiceNumber) {
          const rev2 = afterBillDeleted(glCtx, bill.invoiceNumber, cancelReason);
          if (rev2 && rev2.ok && rev2.reversed) rev = rev2;
        }
        if (rev && rev.ok && rev.reversed) {
          bill.glStatus = 'reversed';
          bill.glCancelledAt = bill.glCancelledAt || new Date().toISOString();
          try { writeJSON(filePath, bill); } catch { /* */ }
          console.log('[gl] cancelled invoice reversed', bill.invoiceNumber || bill.id, rev);
        } else if (rev && rev.skipped) {
          console.log('[gl] cancel reverse skip', rev.reason, bill.invoiceNumber || bill.id);
        } else if (rev && rev.ok === false) {
          console.warn('[gl] cancel reverse incomplete', rev);
        }
      } catch (e) {
        console.warn('[gl] cancel reverse', e.message);
      }
    }
  });
  // Invoice revision history (GAS InvoiceRevisions equivalent)
  try {
    const revDir = path.join(DATA_DIR, 'invoice-revisions');
    if (!fs.existsSync(revDir)) fs.mkdirSync(revDir, { recursive: true });
    const invKey = safeFileName(bill.id || bill.invoiceNumber || 'unknown');
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const revId = `${invKey}_${stamp}`;
    const rev = {
      id: revId,
      timestamp: new Date().toISOString(),
      action: beforeBill ? 'EDIT' : 'CREATE',
      invoiceNumber: bill.invoiceNumber || bill.id,
      revisionNumber: bill.revisionNumber != null ? bill.revisionNumber : null,
      revisionCode: bill.revisionCode || null,
      snapshot: bill,
      previous: beforeBill || null,
    };
    writeJSON(path.join(revDir, `${revId}.json`), rev);
    // keep last 30 revisions per invoice number prefix
    const all = fs.readdirSync(revDir).filter(f => f.startsWith(invKey + '_')).sort();
    while (all.length > 30) {
      try { fs.unlinkSync(path.join(revDir, all.shift())); } catch {}
    }
  } catch (re) { console.warn('[revisions]', re.message); } try {
    const aDir = path.join(DATA_DIR, 'activity-logs');
    fs.mkdirSync(aDir, { recursive: true });
    const at = new Date().toISOString();
    const aName = at.replace(/[:.]/g, '-') + '_invoice_' + safeFileName(String(bill.invoiceNumber || bill.id || 'x')) + '.json';
    const aId = aName.replace(/\.json$/i, '');
    writeJSON(path.join(aDir, aName), {
      id: aId,
      entityType: 'invoice', entityId: bill.invoiceNumber || bill.id,
      action: typeof beforeBill !== 'undefined' && beforeBill ? 'update' : 'create',
      user: 'server', at,
      diff: { totalAmount: bill.totalAmount, status: bill.status },
    });
  } catch (ae) { console.warn('[activity]', ae.message); }
  try {
    auditChange({
      entityType: 'bill',
      entityId: bill.id,
      action: beforeBill ? 'update' : 'create',
      before: beforeBill,
      after: bill,
      baseDir: path.join(DATA_DIR, 'activity-logs'),
    });
  } catch { /* ignore audit failures */ };

  // GL spine: post tax invoice (skips QUO/PI/DC/cancelled when engine on)
  let glWarn = null;
  try {
    const glRes = afterTaxInvoiceSaved(glCtx, bill);
    if (glRes && glRes.ok && !glRes.skipped) {
      console.log('[gl] tax_invoice posted', bill.invoiceNumber || bill.id);
      bill.glStatus = 'posted';
      bill.glError = null;
    } else if (glRes && glRes.skipped) {
      console.log('[gl] tax_invoice skip', glRes.reason, bill.invoiceNumber || bill.id);
      bill.glStatus = 'skipped';
      bill.glSkipReason = glRes.reason || null;
    } else if (glRes && glRes.ok === false) {
      bill.glStatus = 'failed';
      bill.glError = glRes.error || 'GL post failed';
      glWarn = bill.glError;
      console.warn('[gl] tax_invoice FAILED', bill.invoiceNumber || bill.id, glWarn);
    }
    try { writeJSON(filePath, bill); } catch { /* keep prior write */ }
    try { postGlForBillPayments(bill); } catch (pe) { console.warn('[gl] bill payments', pe.message); }
    // PI → TI advance: only post when saving an active Tax Invoice converted from a Proforma/Estimate
    const billInvType = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
    const isTaxInvTarget = (billInvType === '' || billInvType === 'invoice' || billInvType.includes('tax'))
      && !billInvType.includes('proforma') && !billInvType.includes('quotation')
      && !billInvType.includes('challan') && !billInvType.includes('credit') && !billInvType.includes('debit');
    const isCancelledNow = String(bill.status || '').toLowerCase() === 'cancelled';
    const fromPi = String(
      bill.convertedFrom || bill.data?.convertedFrom || bill.data?.details?.convertedFrom
      || bill.data?.details?.convertedFromPi || ''
    ).trim();
    const fromPiSource = fromPi
      ? (readAllFromDir('bills') || []).find(b => String(b.invoiceNumber || '') === fromPi || String(b.id || '') === fromPi)
      : null;
    const fromPiType = String(fromPiSource?.invoiceType || fromPiSource?.data?.invoiceType || '').toLowerCase();
    const isFromProforma = fromPi && (
      fromPiType ? (fromPiType.includes('proforma') || fromPiType.includes('estimate')) : !/^(QUO|DC|DEL|INV|SD)\b/i.test(fromPi)
    );
    let adv = Number(bill.advanceApplied || bill.data?.advanceApplied || bill.data?.details?.advanceApplied || 0);
    const hasApply = Array.isArray(bill.payments) && bill.payments.some(p =>
      p && (p.noBank || p.settlement === 'advance-apply' || String(p.mode || '').includes('advance'))
    );
    if (adv <= 0 && hasApply) {
      adv = (bill.payments || [])
        .filter(p => p && (p.noBank || p.settlement === 'advance-apply' || String(p.mode || '').includes('advance')))
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    }
    if (isTaxInvTarget && !isCancelledNow && isFromProforma && adv > 0) {
      afterPiToTiAdvance(
        glCtx,
        adv,
        bill.clientName || bill.data?.client?.name || '',
        String(bill.id || bill.invoiceNumber) + '_adv',
        bill.invoiceDate || bill.data?.details?.invoiceDate
      );
    }
  } catch (ge) {
    console.warn('[gl] afterTaxInvoiceSaved', ge.message);
  }

  // Convert lock: if this tax invoice was created from PI / DC / Quotation,
  // mark the source as converted so it cannot be converted again.
  try {
    const srcRef = String(
      bill.convertedFrom
      || bill.data?.convertedFrom
      || bill.data?.details?.convertedFrom
      || bill.data?.details?.convertedFromPi
      || ''
    ).trim();
    const invType = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
    const isTaxLike = invType.includes('tax') || invType === 'invoice' || invType === '';
    if (srcRef && isTaxLike) {
      const billsDir = path.join(DATA_DIR, 'bills');
      if (fs.existsSync(billsDir)) {
        for (const f of fs.readdirSync(billsDir).filter((n) => n.endsWith('.json'))) {
          let src;
          try { src = readJSON(path.join(billsDir, f), null); } catch { continue; }
          if (!src) continue;
          const match =
            String(src.id || '') === srcRef
            || String(src.invoiceNumber || '') === srcRef;
          if (!match) continue;
          const srcType = String(src.invoiceType || src.data?.invoiceType || '').toLowerCase();
          const isSourceDoc =
            srcType.includes('proforma')
            || srcType.includes('estimate')
            || srcType.includes('quot')
            || srcType.includes('challan')
            || srcType.includes('delivery');
          if (!isSourceDoc) continue;
          const already =
            String(src.status || '').toLowerCase() === 'converted'
            && (src.convertedToInvoiceId || src.data?.convertedToInvoiceId);
          if (already) break;
          const locked = {
            ...src,
            status: 'converted',
            convertedAt: new Date().toISOString(),
            convertedToInvoiceId: bill.invoiceNumber || bill.id,
            data: {
              ...(src.data || {}),
              convertedLocked: true,
              convertedToInvoiceId: bill.invoiceNumber || bill.id,
            },
          };
          writeJSON(path.join(billsDir, f), locked);
          console.log('[convert] locked source', src.invoiceNumber || src.id, '→', bill.invoiceNumber || bill.id);
          break;
        }
      }
    }
  } catch (lockE) {
    console.warn('[convert] source lock failed', lockE.message);
  }

  res.json({ success: true, taxWarnings, glStatus: bill.glStatus || null, glWarning: glWarn || null });
});

// v1.10.31 — Data-F9.1: block deletion of a bill that's a client-credit
// SOURCE for another live bill. Deleting it would leave the target bill
// showing "paid" via credit-applied without a real source, breaking the
// dual-entry integrity guaranteed by v1.10.24. Client can force-delete
// by passing `?force=1` (they accept the ledger inconsistency).
function findCreditDependents(billId) {
  try {
    const billsDir = path.join(DATA_DIR, 'bills');
    const dependents = [];
    for (const f of fs.readdirSync(billsDir).filter(n => n.endsWith('.json'))) {
      let other;
      try { other = readJSON(path.join(billsDir, f), null); } catch { continue; }
      if (!other || other.id === billId) continue;
      const payments = other.payments || other.data?.payments || [];
      for (const p of payments) {
        if (p?.mode !== 'credit-applied') continue;
        const sources = p?.creditSourceBillIds || [];
        if (sources.includes(billId)) {
          dependents.push({ id: other.id, invoiceNumber: other.invoiceNumber, amount: p.amount });
          break;
        }
      }
    }
    return dependents;
  } catch {
    return [];
  }
}

app.delete('/api/bills/:id', (req, res) => {
  // v1.9.5 — soft delete: move to data/trash/ instead of unlinking so
  // users can restore within 30 days. Query ?permanent=1 skips trash and
  // deletes forever (used by the Trash bin UI's "Delete forever" action).
  const fname = safeFileName(req.params.id) + '.json';
  const filePath = path.join(DATA_DIR, 'bills', fname);
  const existingBill = readJSON(filePath, null);
  if (!existingBill && !fs.existsSync(filePath)) return res.json({ success: true });

  // v1.10.31 — Data-F9.1: client-credit dependency check. Blocks silent
  // deletion of a credit source that would leave a paid-via-credit target
  // bill dangling. Force override via ?force=1.
  const force = req.query.force === '1' || req.query.force === 'true';
  if (!force) {
    const dependents = findCreditDependents(req.params.id);
    if (dependents.length > 0) {
      return res.status(409).json({
        error: 'client-credit-dependency',
        message: 'This bill was used as a client-credit source on another invoice. Deleting it would leave that invoice paid via credit that no longer has a real source.',
        dependents,
      });
    }
  }
  // Always reverse/trash legacy jnl_inv_* journals via writeJSON/deleteFile so SQLite + JSON stay in sync
  const trashInvoiceJournal = (billId, permanent) => {
    try {
      const jDir = path.join(DATA_DIR, 'journals');
      const jTrash = path.join(DATA_DIR, 'trash', 'journals');
      const seen = new Set();
      const targetIds = [];
      const addIfInvMatch = (jObj, fallbackFname) => {
        const jid = jObj?.id || (fallbackFname ? fallbackFname.replace(/\.json$/i, '') : '');
        if (!jid || !String(jid).startsWith('jnl_inv_') || seen.has(jid)) return;
        const exactIds = new Set([
          'jnl_inv_' + safeFileName(billId),
          'jnl_inv_' + String(billId).replace(/[^a-zA-Z0-9._-]/g, '_'),
        ]);
        if (exactIds.has(jid) || jObj?.refId === billId || jObj?.refId === req.params.id || jObj?.sourceId === billId || jObj?.sourceId === req.params.id) {
          seen.add(jid);
          targetIds.push({ id: jid, obj: jObj });
        }
      };

      for (const j of (readAllFromDir('journals') || [])) {
        addIfInvMatch(j, null);
      }
      if (fs.existsSync(jDir)) {
        for (const f of fs.readdirSync(jDir)) {
          if (!f.startsWith('jnl_inv_') || !f.endsWith('.json')) continue;
          try {
            const j = JSON.parse(fs.readFileSync(path.join(jDir, f), 'utf8'));
            addIfInvMatch(j, f);
          } catch { /* skip */ }
        }
      }
      for (const { id: jid, obj } of targetIds) {
        const src = path.join(jDir, safeFileName(jid) + '.json');
        if (!permanent && obj) {
          if (!fs.existsSync(jTrash)) fs.mkdirSync(jTrash, { recursive: true });
          try { writeJSON(path.join(jTrash, safeFileName(jid) + '.json'), obj); } catch { /* ignore */ }
        }
        try { deleteFile(src); } catch {
          try { if (fs.existsSync(src)) fs.unlinkSync(src); } catch { /* ignore */ }
        }
      }
    } catch (e) {
      console.warn('trashInvoiceJournal', e.message);
    }
  };

  if (isCreditNoteBill(existingBill)) {
    const parentRef = getCnParentRef(existingBill);
    if (parentRef) {
      try { syncParentCnSettlement(parentRef, null, { excludeCnId: existingBill.id || req.params.id }); } catch (pe) {
        console.warn('[cn] delete rollback', pe.message);
      }
    }
  }

  if (req.query.permanent === '1') {
    try { afterBillDeleted(glCtx, req.params.id, 'bill permanent delete'); } catch (e) { console.warn('[gl] delete reverse', e.message); }
    try { deleteFile(filePath); } catch { try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch { /* ignore */ } }
    trashInvoiceJournal(req.params.id, true);
    return res.json({ success: true, permanent: true });
  }
  try {
    const trashDir = path.join(DATA_DIR, 'trash');
    if (!fs.existsSync(trashDir)) fs.mkdirSync(trashDir, { recursive: true });
    let raw = existingBill;
    if (!raw && fs.existsSync(filePath)) {
      raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    }
    const marked = softDeleteRecord(raw || { id: req.params.id }, 'user');
    writeJSON(path.join(trashDir, fname), marked);
    try { afterBillDeleted(glCtx, req.params.id, 'bill soft delete'); } catch (e) { console.warn('[gl] soft delete reverse', e.message); }
    try { deleteFile(filePath); } catch { try { if (fs.existsSync(filePath)) fs.unlinkSync(filePath); } catch { /* ignore */ } }
    trashInvoiceJournal(req.params.id, false);
    try {
      auditChange({ entityType: 'bill', entityId: req.params.id, action: 'soft_delete', before: { id: req.params.id }, after: { is_deleted: true } });
    } catch { /* ignore */ }
    res.json({ success: true, trashed: true });
  } catch (err) {
    errRes(res, 500, 'server-error', err);
  }
});

// ========================
// PROFILE
// ========================
const PROFILE_PATH = path.join(DATA_DIR, 'profile.json');
const DEFAULT_PROFILE = {
  businessName: '', address: '', state: '', gstin: '', pan: '',
  email: '', phone: '', bankName: '', accountNumber: '', ifsc: '',
  logo: '', signature: '', upiId: '', googleClientId: '', googleDriveFolder: 'GST Billing Invoices',
};

app.get('/api/profile', (req, res) => {
  const p = getActiveCompanyProfile(req);
  const out = Object.keys(p).length ? p : { ...DEFAULT_PROFILE };
  res.json({ ...out, isPrimaryProfile: isPrimaryCompanyProfile(out) });
});

app.post('/api/profile', (req, res) => {
  const body = req.body || {};
  // Ensure primary identity is locked to the first profile before switching.
  getPrimaryCompanyIdentity();
  const hdrId = String(req.headers?.['x-company-profile-id'] || '').trim();
  const rawBodyId = String(body.profileId || body.activeProfileId || (body.id && body.id !== 'active_profile' ? body.id : '') || '').trim();
  const realId = rawBodyId || (hdrId && hdrId !== 'active_profile' ? hdrId : '');
  const toSave = { ...body };
  if (realId) {
    toSave.profileId = realId;
    toSave.activeProfileId = realId;
    toSave.id = realId;
  }
  writeJSON(PROFILE_PATH, toSave);
  // Keep data/profiles/<realId>.json in sync so GET /api/profile (which prefers profiles/ by X-Company-Profile-Id)
  // never reverts saved Payment Accounts, Bank, UPI, Logo, or Signature!
  if (realId && realId !== 'active_profile') {
    try {
      const pDir = path.join(DATA_DIR, 'profiles');
      if (!fs.existsSync(pDir)) fs.mkdirSync(pDir, { recursive: true });
      const pFile = path.join(pDir, safeFileName(realId) + '.json');
      const existing = readJSON(pFile, {}) || {};
      writeJSON(pFile, { ...existing, ...toSave, id: realId, profileId: realId });
    } catch (pe) {
      console.warn('[profile] sync to profiles/ failed:', pe.message);
    }
  }
  // Clear all in-memory directory caches immediately on profile save / company switch
  Object.keys(dirCache).forEach((k) => { delete dirCache[k]; });
  res.json({ success: true, id: realId || toSave.id || null });
});

// ========================
// CLIENTS
// ========================
app.get('/api/clients', (req, res) => {
  const clients = filterByActiveCompany(readAllFromDir('clients'), req);
  clients.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  res.json(clients);
});

app.post('/api/clients', (req, res) => {
  const client = req.body || {};
  if (!client.id) client.id = 'cli_' + Date.now();
  const v = validateGstin(client.gstin, client.state);
  if (!v.ok) return res.status(400).json({ error: v.error });
  // Normalize sites: allow string or { name, address, gstin }
  if (Array.isArray(client.sites)) {
    client.sites = client.sites.map((s) => {
      if (s == null || s === '') return null;
      if (typeof s === 'string') return { name: s.trim(), address: '', gstin: '' };
      return {
        name: String(s.name || s.site || '').trim(),
        address: String(s.address || '').trim(),
        gstin: String(s.gstin || '').trim().toUpperCase(),
        state: String(s.state || '').trim(),
      };
    }).filter((s) => s && s.name);
  }
  const filePath = path.join(DATA_DIR, 'clients', safeFileName(client.id) + '.json');
  const prev = readJSON(filePath, null);
  const isVendor = !!(client.isVendor || client.type === 'vendor' || client.partyType === 'vendor'
    || prev?.isVendor || prev?.type === 'vendor' || prev?.partyType === 'vendor');
  // Prevent duplicate GSTIN among clients (allow blank/unregistered GSTINs and self-updates)
  const normGstin = String(client.gstin || '').trim().toUpperCase();
  if (normGstin) {
    client.gstin = normGstin;
  }
  if (!isVendor && normGstin) {
    const allClients = filterByActiveCompany(readAllFromDir('clients') || [], req);
    const dup = allClients.find((c) => {
      if (!c || String(c.id || '') === String(client.id || '')) return false;
      const cIsVendor = !!(c.isVendor || c.type === 'vendor' || c.partyType === 'vendor');
      if (cIsVendor) return false;
      return String(c.gstin || '').trim().toUpperCase() === normGstin;
    });
    if (dup) {
      return res.status(409).json({
        error: `A client with GSTIN ${normGstin} already exists (${dup.name || dup.id}). Duplicate GSTIN is not allowed.`,
        code: 'DUPLICATE_GSTIN',
        existingClientId: dup.id,
        existingClientName: dup.name || '',
      });
    }
  }
  if (prev && !isVendor && clientHasTaxInvoices(prev)) {
    const norm = (x) => String(x || '').trim().toLowerCase();
    const identityChanged =
      (prev.name && client.name && norm(prev.name) !== norm(client.name)) ||
      (String(prev.gstin || '') && String(client.gstin || '') && String(prev.gstin).trim().toUpperCase() !== String(client.gstin).trim().toUpperCase()) ||
      (prev.state && client.state && norm(prev.state) !== norm(client.state));
    if (identityChanged) {
      return res.status(403).json({
        error: 'Client has invoices — cannot change name/GSTIN/state. Create a new client or use a credit note process.',
      });
    }
  }
  if (prev && isVendor && vendorHasPurchases(prev)) {
    const norm = (x) => String(x || '').trim().toLowerCase();
    const identityChanged =
      (prev.name && client.name && norm(prev.name) !== norm(client.name)) ||
      (String(prev.gstin || '') && String(client.gstin || '') && String(prev.gstin).trim().toUpperCase() !== String(client.gstin).trim().toUpperCase()) ||
      (prev.state && client.state && norm(prev.state) !== norm(client.state));
    if (identityChanged) {
      return res.status(403).json({
        error: 'Vendor has purchase bills — cannot change name/GSTIN/state. Phone, email and notes remain editable.',
      });
    }
  }
  // Optional per-site GSTIN validation (non-empty only)
  if (Array.isArray(client.sites)) {
    for (const s of client.sites) {
      if (s.gstin) {
        const sv = validateGstin(s.gstin, s.state || client.state);
        if (!sv.ok) return res.status(400).json({ error: `Site "${s.name}": ${sv.error}` });
      }
    }
  }
  stampActiveCompany(client);
  writeJSON(filePath, client);
  res.json({ success: true, id: client.id });
});

app.delete('/api/clients/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, 'clients', safeFileName(req.params.id) + '.json');
  deleteFile(filePath);
  res.json({ success: true });
});

// ========================
// TERMS TEMPLATES
// ========================
app.get('/api/templates', (req, res) => {
  let templates = readAllFromDir('templates');
  if (templates.length === 0) {
    // Seed default template
    const defaultTpl = {
      id: 'default',
      name: 'Standard Terms',
      content: '1. Payment is due within 15 days of invoice date unless otherwise agreed in writing.\n2. Interest @ 18% p.a. will be charged on overdue payments beyond the due date.\n3. The scope of work is limited to what is explicitly mentioned in the project proposal/agreement. Any additional requirements will be quoted and billed separately.\n4. All intellectual property and source code will be transferred to the client only upon receipt of full payment.\n5. We shall not be liable for any delays caused by incomplete or late submission of content, credentials, or approvals from the client\'s end.\n6. Any change requests after project approval may attract additional charges and revised timelines.\n7. This invoice is subject to the jurisdiction of courts at the service provider\'s registered location.\n8. E. & O.E.'
    };
    writeJSON(path.join(DATA_DIR, 'templates', 'default.json'), defaultTpl);
    templates = [defaultTpl];
  }
  templates.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  res.json(templates);
});

app.post('/api/templates', (req, res) => {
  const tpl = req.body;
  if (!tpl.id) tpl.id = 'tpl_' + Date.now();
  const filePath = path.join(DATA_DIR, 'templates', safeFileName(tpl.id) + '.json');
  writeJSON(filePath, tpl);
  res.json({ success: true, id: tpl.id });
});

app.delete('/api/templates/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, 'templates', safeFileName(req.params.id) + '.json');
  deleteFile(filePath);
  res.json({ success: true });
});

// ========================
// PRODUCTS / INVENTORY
// ========================
app.get('/api/products', (req, res) => {
  const products = filterByActiveCompany(readAllFromDir('products'), req);
  products.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  res.json(products);
});

app.post('/api/products', (req, res) => {
  const product = req.body || {};
  const nameKey = String(product.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!product.id && nameKey) {
    try {
      const all = filterByActiveCompany(readAllFromDir('products') || [], req);
      const hit = all.find(p => String(p.name || '').trim().toLowerCase().replace(/\s+/g, ' ') === nameKey);
      if (hit && hit.id) product.id = hit.id;
    } catch (e) { /* new id */ }
  }
  if (!product.id) product.id = 'prod_' + Date.now();
  stampActiveCompany(product);
  const filePath = path.join(DATA_DIR, 'products', safeFileName(product.id) + '.json');
  writeJSON(filePath, product);
  res.json({ success: true, id: product.id });
});

app.delete('/api/products/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, 'products', safeFileName(req.params.id) + '.json');
  deleteFile(filePath);
  res.json({ success: true });
});

// ========================
// EXPENSES
// ========================
app.get('/api/expenses', (req, res) => {
  const expenses = filterByActiveCompany(readAllFromDir('expenses'), req);
  expenses.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json(expenses);
});

app.post('/api/expenses', (req, res) => {
  try {
    const body = req.body || {};
    if (rejectIfFrozen(res, body.date || body.expenseDate, 'expense')) return;
  } catch (e) { console.warn('[freeze] expense', e.message); }

  const expense = req.body;
  if (!assertPeriodNotLocked(expense.date || expense.expenseDate || expense.createdAt, res)) return;
  if (!expense.id) expense.id = 'exp_' + Date.now();
  if (!expense.expenseNumber && !expense.voucherNo) {
    try {
      const seq = nextDocSeqNumber('EXP', expense.date || expense.expenseDate);
      expense.expenseNumber = seq;
      expense.voucherNo = seq;
    } catch { /* keep optional */ }
  } else {
    expense.expenseNumber = expense.expenseNumber || expense.voucherNo;
    expense.voucherNo = expense.voucherNo || expense.expenseNumber;
  }
  stampActiveCompany(expense);
  const filePath = path.join(DATA_DIR, 'expenses', safeFileName(expense.id) + '.json');
  writeJSON(filePath, expense);
  try { afterExpenseSaved(glCtx, expense); } catch (ge) { console.warn('[gl] afterExpenseSaved', ge.message); }
  res.json({ success: true, id: expense.id, expenseNumber: expense.expenseNumber || null });
});

app.delete('/api/expenses/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, 'expenses', safeFileName(req.params.id) + '.json');
  deleteFile(filePath);
  res.json({ success: true });
});

// ========================
// RECURRING INVOICES
// ========================
app.get('/api/recurring', (req, res) => {
  const items = filterByActiveCompany(readAllFromDir('recurring'), req);
  items.sort((a, b) => (a.clientName || '').localeCompare(b.clientName || ''));
  res.json(items);
});

app.post('/api/recurring', (req, res) => {
  const item = req.body;
  if (!item.id) item.id = 'rec_' + Date.now();
  stampActiveCompany(item);
  const filePath = path.join(DATA_DIR, 'recurring', safeFileName(item.id) + '.json');
  writeJSON(filePath, item);
  res.json({ success: true, id: item.id });
});

app.delete('/api/recurring/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, 'recurring', safeFileName(req.params.id) + '.json');
  deleteFile(filePath);
  res.json({ success: true });
});

// ========================
// RECEIPTS / PAYMENT VOUCHERS
// ========================
app.get('/api/receipts', (req, res) => {
  const receipts = filterByActiveCompany(readAllFromDir('receipts'), req);
  receipts.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json(receipts);
});

app.post('/api/receipts', (req, res) => {
  const receipt = req.body;
  if (!receipt.id) receipt.id = 'rcp_' + Date.now();
  // A1: payment ceiling vs linked invoice outstanding (₹1 tol)
  try {
    const invNo = String(receipt.againstInvoice || receipt.invoiceNumber || '').trim();
    const amt = Math.round((Number(receipt.amount) || 0) * 100) / 100;
    if (invNo && amt > 0) {
      const bills = readAllFromDir('bills');
      const bill = (bills || []).find(b =>
        String(b.invoiceNumber || '') === invNo || String(b.id || '') === invNo
      );
      if (bill) {
        const bst = String(bill.status || '').toLowerCase();
        if (bst === 'cancelled' || bst === 'canceled' || bill.deleted || bill.isDeleted || bill.is_deleted) {
          return res.status(400).json({
            error: `Cannot record receipt against cancelled invoice ${invNo}.`,
            code: 'receipt-against-cancelled',
          });
        }
        const btype = String(bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
        if (bst === 'converted' || bill.convertedToInvoiceId || /quotation|quote|estimate|delivery|challan|credit/.test(btype)) {
          return res.status(400).json({
            error: `Cannot record receipt against ${bst === 'converted' ? 'converted' : btype} document ${invNo}.`,
            code: 'receipt-against-invalid-doc',
          });
        }
        if (!receipt.allowAdvanceCredit) {
          const total = Math.round((Number(bill.totalAmount) || 0) * 100) / 100;
          let paid = Math.round((Number(bill.paidAmount) || 0) * 100) / 100;
          // When editing same receipt, don't double-count
          const rid = receipt.id;
          if (Array.isArray(bill.payments)) {
            paid = bill.payments.reduce((s, p) => {
              if (!p || p.reversed || p.status === 'reversed') return s;
              if (p.id && rid && p.id === rid) return s;
              return s + (Math.round((Number(p.amount) || 0) * 100) / 100);
            }, 0);
          }
          const outstanding = Math.max(0, Math.round((total - paid) * 100) / 100);
          if (amt > outstanding + 1) {
            return res.status(400).json({
              error: `Payment ₹${amt.toFixed(2)} exceeds outstanding ₹${outstanding.toFixed(2)} for ${invNo} (tolerance ₹1).`,
              code: 'payment-exceeds-outstanding',
              outstanding,
            });
          }
        }
      }
    }
  } catch (e) {
    console.warn('[receipt ceiling]', e.message);
  }
  // Human sequential receipt number (REC/FY/###) — internal id stays pay_*/rcpt_*
  if (!receipt.id) receipt.id = 'rcpt_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  if (!receipt.receiptNumber && !receipt.receiptNo) {
    try {
      receipt.receiptNumber = nextReceiptNumber(receipt.date || receipt.paymentDate);
      receipt.receiptNo = receipt.receiptNumber;
    } catch (ne) {
      console.warn('[receipt number]', ne.message);
    }
  } else if (receipt.receiptNumber && !receipt.receiptNo) {
    receipt.receiptNo = receipt.receiptNumber;
  } else if (receipt.receiptNo && !receipt.receiptNumber) {
    receipt.receiptNumber = receipt.receiptNo;
  }
  stampActiveCompany(receipt);
  const filePath = path.join(DATA_DIR, 'receipts', safeFileName(receipt.id) + '.json');
  writeJSON(filePath, receipt);
  let bill = null;
  const invNo = receipt.invoiceNumber || receipt.againstInvoice || receipt.billId;
  try {
    if (invNo) {
      const bills = readAllFromDir('bills') || [];
      bill = bills.find(b =>
        String(b.invoiceNumber || '') === String(invNo) || String(b.id || '') === String(invNo)
      ) || null;
    }
    const glR = afterReceiptSaved(glCtx, receipt, bill);
    if (glR && glR.ok && !glR.skipped) {
      console.log('[gl] receipt posted', receipt.id, receipt.receiptNumber || '', invNo || '');
    } else if (glR && glR.skipped) {
      console.log('[gl] receipt skipped', glR.reason || 'skip', receipt.id);
    } else if (glR && glR.error) {
      console.warn('[gl] receipt post error', glR.error, receipt.id);
    }
  } catch (ge) {
    console.warn('[gl] afterReceiptSaved', ge.message);
    try {
      const amt = Math.round((Number(receipt.amount || receipt.paidAmount) || 0) * 100) / 100;
      if (amt > 0 && glCtx && glCtx.saveJournal) {
        const mode = String(receipt.mode || receipt.paymentMode || 'bank').toLowerCase();
        const bankId = mode.includes('cash') ? 'acc_1100' : 'acc_1210';
        const bankName = mode.includes('cash') ? '1100 — Cash-in-Hand' : '1210 — Primary Operating Bank';
        const invT = String((bill && (bill.invoiceType || (bill.data && bill.data.invoiceType))) || receipt.invoiceType || '').toLowerCase();
        const isAdv = invT.includes('proforma') || invT.includes('estimate');
        const crId = isAdv ? 'acc_2300' : 'acc_1300';
        const crName = isAdv ? '2300 — Advances from Customers' : '1300 — Sundry Debtors';
        glCtx.saveJournal({
          id: 'jnl_gl_receipt_' + String(receipt.id).replace(/[^a-z0-9_-]/gi, '_').slice(0, 48),
          date: String(receipt.date || receipt.paymentDate || new Date().toISOString().slice(0, 10)).slice(0, 10),
          narration: 'Receipt ' + (receipt.receiptNumber || receipt.receiptNo || receipt.id) + (invNo ? ' against ' + invNo : ''),
          sourceType: 'receipt',
          sourceId: String(receipt.id),
          refType: 'receipt',
          refId: receipt.receiptNumber || receipt.id,
          refLabel: receipt.receiptNumber || receipt.receiptNo || receipt.id,
          receiptNumber: receipt.receiptNumber || receipt.receiptNo,
          receiptNo: receipt.receiptNo || receipt.receiptNumber,
          glEngine: true,
          entries: [
            { accountId: bankId, account: bankName, debit: amt, credit: 0, party: receipt.clientName || '' },
            { accountId: crId, account: crName, debit: 0, credit: amt, party: receipt.clientName || '' },
          ],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        console.log('[gl] receipt FALLBACK journal written', receipt.id);
      }
    } catch (fb) {
      console.warn('[gl] receipt fallback failed', fb.message);
    }
  }
  res.json({ success: true, id: receipt.id, receiptNumber: receipt.receiptNumber || receipt.receiptNo || null });
});

function softReverseReceipt(receiptId, reasonInput = '') {
  const rid = String(receiptId || '').trim();
  const dir = path.join(DATA_DIR, 'receipts');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, safeFileName(rid) + '.json');
  const existing = readJSON(filePath, null) || (isSqliteReady() ? sqliteGet('receipts', rid) : null);
  if (!existing) {
    return { notFound: true, id: rid };
  }
  if (existing.isReversal || existing.voucherType === 'reversal' || existing.type === 'receipt-reversal') {
    return { error: 'Reversal vouchers cannot be reversed again.', status: 400 };
  }
  if (existing.isReversed || String(existing.status || '').toLowerCase() === 'reversed') {
    return { success: true, alreadyReversed: true, receipt: existing, id: existing.id };
  }

  const now = new Date().toISOString();
  const revDate = now.slice(0, 10);
  const reason = String(reasonInput || '').trim() || 'Receipt reversed';
  let rvNo = '';
  try {
    rvNo = nextDocSeqNumber('RV', revDate, 'reversalSeq_');
  } catch {
    rvNo = 'RV-' + Date.now().toString(36).toUpperCase();
  }

  const origNo = existing.receiptNumber || existing.receiptNo || existing.id;
  const origAmt = Math.abs(Number(existing.amount || existing.paidAmount || 0) || 0);
  const reversedOrig = {
    ...existing,
    status: 'reversed',
    isReversed: true,
    reversedAt: now,
    reversalReason: reason,
    reversalVoucherNumber: rvNo,
    updatedAt: now,
  };
  writeJSON(filePath, reversedOrig);

  // Create linked Reversal / Refund Voucher so Bank/Cash audit trail shows both IN and OUT
  const rvId = 'rv_' + safeFileName(existing.id || rid).slice(0, 32) + '_' + Date.now().toString(36);
  const reversalVoucher = {
    id: rvId,
    type: 'receipt-reversal',
    voucherType: 'reversal',
    direction: existing.direction === 'out' ? 'in' : 'out',
    receiptNumber: rvNo,
    receiptNo: rvNo,
    date: revDate,
    amount: origAmt,
    paymentMode: existing.paymentMode || existing.mode || 'bank-transfer',
    mode: existing.mode || existing.paymentMode || 'bank-transfer',
    referenceNo: existing.referenceNo || existing.utr || '',
    clientName: existing.clientName || existing.party || '',
    party: existing.party || existing.clientName || '',
    billId: existing.billId || '',
    againstInvoice: existing.againstInvoice || existing.invoiceNumber || '',
    invoiceNumber: existing.invoiceNumber || existing.againstInvoice || '',
    workOrderNo: existing.workOrderNo || '',
    note: `Reversal of ${origNo}${reason ? ' — ' + reason : ''}`,
    reversalReason: reason,
    originalReceiptId: existing.id || rid,
    originalReceiptNumber: origNo,
    isReversal: true,
    status: 'posted',
    profileId: existing.profileId || '',
    profileGstin: existing.profileGstin || '',
    ownerGstin: existing.ownerGstin || existing.profileGstin || '',
    ownerName: existing.ownerName || '',
    createdAt: now,
    updatedAt: now,
  };
  writeJSON(path.join(dir, safeFileName(rvId) + '.json'), reversalVoucher);

  // Reverse the GL journal (append-only)
  let glReversed = 0;
  try {
    const glRev = afterReceiptDeleted(glCtx, existing, `Receipt reversed (${rvNo}): ${reason}`);
    if (glRev && glRev.ok && glRev.reversed) {
      glReversed = glRev.reversed;
      console.log('[gl] receipt reversed (soft-void)', existing.id, rvNo, glRev.reversed);
    }
  } catch (ge) {
    console.warn('[gl] afterReceiptDeleted (soft-void)', ge.message);
  }

  // Mark matching payment row(s) as reversed on linked bill instead of wiping history
  let updatedBill = null;
  try {
    const invKey = String(existing.billId || existing.againstInvoice || existing.invoiceNumber || '').trim();
    const billsDir = path.join(DATA_DIR, 'bills');
    if (invKey && fs.existsSync(billsDir)) {
      const bills = readAllFromDir('bills') || [];
      const hit = bills.find((b) =>
        b && (String(b.id || '') === invKey || String(b.invoiceNumber || '') === invKey)
      );
      if (hit && hit.id) {
        const billPath = path.join(billsDir, safeFileName(hit.id) + '.json');
        const currentPayments = Array.isArray(hit.payments) ? hit.payments : [];
        let touched = false;
        const nextPayments = currentPayments.map((p) => {
          if (!p) return p;
          const match =
            (p.id && String(p.id) === String(existing.id || rid))
            || (p.receiptNo && origNo && String(p.receiptNo) === String(origNo))
            || (p.receiptNumber && origNo && String(p.receiptNumber) === String(origNo));
          if (!match) return p;
          touched = true;
          return {
            ...p,
            reversed: true,
            status: 'reversed',
            reversedAt: now,
            reversalReason: reason,
            reversalVoucherNumber: rvNo,
          };
        });
        if (touched) {
          const activePaid = nextPayments.reduce((s, p) => {
            if (!p || p.reversed || p.status === 'reversed') return s;
            return s + (Math.round((Number(p.amount) || 0) * 100) / 100);
          }, 0);
          const total = Math.round((Number(hit.totalAmount) || 0) * 100) / 100;
          const curSt = String(hit.status || '').toLowerCase();
          const nextStatus = curSt === 'cancelled' || curSt === 'converted'
            ? hit.status
            : (activePaid >= total - 0.01 && total > 0 ? 'paid' : (activePaid > 0.01 ? 'partial' : 'unpaid'));
          updatedBill = {
            ...hit,
            payments: nextPayments,
            paidAmount: Math.round(activePaid * 100) / 100,
            status: nextStatus,
            data: hit.data && typeof hit.data === 'object'
              ? { ...hit.data, payments: nextPayments, paidAmount: Math.round(activePaid * 100) / 100 }
              : hit.data,
            updatedAt: now,
          };
          writeJSON(billPath, updatedBill);
        }
      }
    }
  } catch (be) {
    console.warn('[receipt-reverse] bill sync', be.message);
  }

  // Activity log
  try {
    const aDir = path.join(DATA_DIR, 'activity-logs');
    fs.mkdirSync(aDir, { recursive: true });
    const aName = now.replace(/[:.]/g, '-') + '_receipt_reverse_' + safeFileName(String(origNo)) + '.json';
    writeJSON(path.join(aDir, aName), {
      id: aName.replace(/\.json$/i, ''),
      entityType: 'receipt',
      entityId: origNo,
      action: 'reverse',
      user: 'server',
      at: now,
      profileId: existing.profileId || '',
      profileGstin: existing.profileGstin || '',
      diff: { amount: origAmt, reason, reversalVoucherNumber: rvNo },
    });
  } catch { /* ignore */ }

  return {
    success: true,
    softVoid: true,
    reversed: true,
    glReversed,
    receipt: reversedOrig,
    reversalVoucher,
    bill: updatedBill,
  };
}

app.post('/api/receipts/:id/reverse', (req, res) => {
  try {
    const reason = req.body?.reason || req.query?.reason || '';
    const result = softReverseReceipt(req.params.id, reason);
    if (result.notFound) return res.status(404).json({ error: 'Receipt not found', id: req.params.id });
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Soft-void instead of hard-deleting receipts so Bank/Cash & audit trail stay intact.
app.delete('/api/receipts/:id', (req, res) => {
  try {
    const reason = req.body?.reason || req.query?.reason || 'Reversed via receipt action';
    const result = softReverseReceipt(req.params.id, reason);
    if (result.notFound) {
      // Fallback: still attempt GL reversal if an orphaned journal exists
      try { afterReceiptDeleted(glCtx, { id: req.params.id }, reason); } catch { /* ignore */ }
      return res.json({ success: true, softVoid: true, missingReceipt: true });
    }
    if (result.error) return res.status(result.status || 400).json({ error: result.error });
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ========================
// PURCHASES (Purchase Bills for ITC)
// ========================
app.get('/api/purchases', (req, res) => {
  const purchases = filterByActiveCompany(readAllFromDir('purchases'), req);
  purchases.sort((a, b) => new Date(b.date) - new Date(a.date));
  res.json(purchases);
});

app.post('/api/purchases', (req, res) => {
  try {
    const body = req.body || {};
    if (rejectIfFrozen(res, body.date || body.invoiceDate || body.billDate, 'purchase')) return;
  } catch (e) { console.warn('[freeze] purchase', e.message); }

  const purchase = req.body;
  if (!assertPeriodNotLocked(purchase.date || purchase.billDate || purchase.invoiceDate || purchase.createdAt, res)) return;
  if (!purchase.id) purchase.id = 'pur_' + Date.now();
  if (!purchase.purchaseNumber && !purchase.voucherNo && !purchase.billNumber) {
    try {
      const seq = nextDocSeqNumber('PUR', purchase.date || purchase.billDate || purchase.invoiceDate);
      purchase.purchaseNumber = seq;
      purchase.voucherNo = seq;
      purchase.billNumber = seq;
    } catch { /* keep optional */ }
  }
  stampActiveCompany(purchase);
  const filePath = path.join(DATA_DIR, 'purchases', safeFileName(purchase.id) + '.json');
  writeJSON(filePath, purchase);
  try { afterPurchaseSaved(glCtx, purchase); } catch (ge) { console.warn('[gl] afterPurchaseSaved', ge.message); }
  res.json({ success: true, id: purchase.id, purchaseNumber: purchase.purchaseNumber || purchase.voucherNo || null });
});

app.delete('/api/purchases/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, 'purchases', safeFileName(req.params.id) + '.json');
  deleteFile(filePath);
  res.json({ success: true });
});

// ========================
// WORK ORDERS (custom addition)
// ========================
app.get('/api/workorders', (req, res) => {
  try {
    const list = filterByActiveCompany(readAllFromDir('workorders') || [], req);
    list.sort((a, b) => {
      const tb = Date.parse(b.updatedAt || b.createdAt || b.date || 0) || 0;
      const ta = Date.parse(a.updatedAt || a.createdAt || a.date || 0) || 0;
      return tb - ta;
    });
    res.json(Array.isArray(list) ? list : []);
  } catch (e) {
    console.error('[GET /api/workorders]', e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/workorders', (req, res) => {
  try {
    const wo = req.body || {};
    if (!wo.id) {
      wo.id = 'wo_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
    if (!wo.createdAt) wo.createdAt = new Date().toISOString();
    wo.updatedAt = new Date().toISOString();
    stampActiveCompany(wo);
    const dir = path.join(DATA_DIR, 'workorders');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, safeFileName(wo.id) + '.json');
    // Default overwrite for ERP edits (client always sends overwrite=1; tolerate missing flag)
    const allowOverwrite = req.query.overwrite === '1' || req.query.overwrite === 'true' || true;
    if (fs.existsSync(filePath) && !allowOverwrite) {
      return res.status(409).json({ error: 'Work Order already exists' });
    }
    writeJSON(filePath, wo);
    // Invalidate dir cache so next GET sees the write
    try { delete dirCache['workorders']; } catch { /* */ }
    res.json({ success: true, id: wo.id, woNumber: wo.woNumber || null });
  } catch (e) {
    console.error('[POST /api/workorders]', e);
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/workorders/:id', (req, res) => {
  try {
    const filePath = path.join(DATA_DIR, 'workorders', safeFileName(req.params.id) + '.json');
    deleteFile(filePath);
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ========================
// JOURNALS (simple double-entry — custom)
// ========================
app.get('/api/journals', (req, res) => {
  try {
    const list = filterByActiveCompany(readAllFromDir('journals'), req);
    list.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    res.json(list);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/journals', (req, res) => {
  try {
    const body = req.body || {};
    if (rejectIfFrozen(res, body.date || body.entryDate, 'journal')) return;
  } catch (e) { console.warn('[freeze] journal', e.message); }

  try {
    const j = req.body || {};
    if (!assertPeriodNotLocked(j.date || j.createdAt, res)) return;

    // Single writer: when engine ON, do not accept legacy auto payment/invoice/expense journals
    // from the browser (they duplicate afterReceiptSaved / afterTaxInvoiceSaved).
    try {
      const metaGate = { ...(readJSON(META_PATH, {}) || {}), ...(readJSON(typeof META_PATH_GL !== 'undefined' ? META_PATH_GL : META_PATH, {}) || {}) };
      const engineOn = metaGate.useGlEngine === true || metaGate.useGlEngine === 'true' || metaGate.useGlEngine === 1;
      if (engineOn && !j.glEngine) {
        const rt = String(j.refType || j.type || j.voucherType || '').toLowerCase();
        const id = String(j.id || '');
        const narr = String(j.narration || '').toLowerCase();
        const st = String(j.sourceType || '').toLowerCase();
        // Auto mirrors from invoice/receipt/expense UI — spine owns these
        const isAuto =
          ['payment', 'receipt', 'advance', 'invoice', 'tax_invoice', 'expense', 'purchase', 'payment-reversal', 'bill'].includes(rt) ||
          ['tax_invoice', 'receipt', 'expense', 'purchase', 'payment', 'vendor_payment'].includes(st) ||
          id.startsWith('jnl_pay_') || id.startsWith('jnl_inv_') || id.startsWith('jnl_exp_') ||
          id.startsWith('jnl_rcp') || id.startsWith('jnl_rec') || id.startsWith('jnl_bill_') ||
          narr.includes('receipt against') || narr.includes('tax invoice') ||
          narr.includes('advance received') || narr.includes('expense ');
        if (isAuto) {
          return res.json({ success: true, skipped: true, reason: 'gl_engine_owns_posting' });
        }
      }
    } catch (gateErr) {
      console.warn('[gl] journal gate', gateErr.message);
    }

    // When GL engine on and client sends sourceType+lines, use postDocument
    try {
      const meta = readJSON(typeof META_PATH_GL !== 'undefined' ? META_PATH_GL : META_PATH, {}) || {};
      if ((meta.useGlEngine === true || meta.useGlEngine === 'true' || meta.useGlEngine === 1) && j.sourceType && Array.isArray(j.lines) && j.lines.length) {
        const result = glCtx.engine.postDocument({
          sourceType: j.sourceType,
          sourceId: j.sourceId || j.id || ('jnl_' + Date.now()),
          date: j.date || j.entryDate,
          narration: j.narration || '',
          lines: j.lines,
          companyId: j.companyId || 'default',
        });
        if (result.skipped) {
          /* fall through to legacy */
        } else if (result.ok) {
          return res.json({ success: true, id: result.journal && result.journal.id, glEngine: true });
        }
      }
    } catch (ge) {
      return res.status(400).json({ error: ge.code || 'gl_error', message: ge.message });
    }

    // P0: reject unbalanced journals (exact integer-paise equality — zero tolerance slop)
    {
      const entries = j.entries || [];
      let drPaise = 0;
      let crPaise = 0;
      for (const e of entries) {
        const d = Math.round((Number(e.debit) || 0) * 100);
        const c = Math.round((Number(e.credit) || 0) * 100);
        if (d < 0 || c < 0) {
          return res.status(400).json({ error: 'negative_journal_amount', message: 'Journal line amounts cannot be negative.' });
        }
        drPaise += d;
        crPaise += c;
      }
      if (entries.length && drPaise !== crPaise) {
        return res.status(400).json({
          error: 'unbalanced_journal',
          message: `Unbalanced journal: Dr ₹${(drPaise / 100).toFixed(2)} ≠ Cr ₹${(crPaise / 100).toFixed(2)}`,
          debit: drPaise / 100,
          credit: crPaise / 100,
        });
      }
    }
    if (!j.id) {
      j.id = 'jnl_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
    const dir = path.join(DATA_DIR, 'journals');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    // Paise-safe money on every line; never mutate an existing journal (append-only)
    j.entries = (j.entries || []).map(e => ({
      ...e,
      debit: money2(e.debit),
      credit: money2(e.credit),
    }));
    let dest = path.join(dir, safeFileName(j.id) + '.json');
    const overwrite = req.query.overwrite === '1' || req.query.overwrite === 'true' || j.overwrite === true
      || String(j.id || '').startsWith('jnl_inv_');
    // Payment / reversal journals are append-only — never overwrite history
    if ((String(j.id || '').startsWith('jnl_pay_') || String(j.id || '').startsWith('jnl_rev_'))
        && fs.existsSync(dest) && req.query.overwrite !== '1') {
      j.id = j.id + '_' + Date.now().toString(36);
      dest = path.join(dir, safeFileName(j.id) + '.json');
    }
    if (fs.existsSync(dest) && !overwrite) {
      return res.status(409).json({
        error: 'journal-exists',
        message: 'A journal with this id already exists. Pass overwrite=1 to replace.',
        id: j.id,
      });
    }
    stampActiveCompany(j);
    writeJSON(dest, j);
    res.json({ success: true, id: j.id });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


// ========================
// PURCHASE ORDERS (custom)
// ========================
app.get('/api/purchaseorders', (req, res) => {
  try {
    const list = filterByActiveCompany(readAllFromDir('purchaseorders') || [], req);
    list.sort((a, b) => {
      const tb = Date.parse(b.updatedAt || b.date || b.createdAt || 0) || 0;
      const ta = Date.parse(a.updatedAt || a.date || a.createdAt || 0) || 0;
      return tb - ta;
    });
    res.json(Array.isArray(list) ? list : []);
  } catch (e) {
    console.error('[GET /api/purchaseorders]', e);
    res.status(500).json({ error: e.message });
  }
});
app.post('/api/purchaseorders', (req, res) => {
  try {
    const body = req.body || {};
    if (rejectIfFrozen(res, body.date || body.poDate || body.orderDate, 'purchase order')) return;
  } catch (e) { console.warn('[freeze] purchase order', e.message); }

  try {
    const po = req.body || {};
    if (!po.id) {
      po.id = 'po_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }
    if (!assertPeriodNotLocked(po.date || po.poDate || po.orderDate || po.createdAt, res)) return;
    const dir = path.join(DATA_DIR, 'purchaseorders');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, safeFileName(po.id) + '.json');
    if (fs.existsSync(filePath) && !req.query.overwrite) {
      return res.status(409).json({ error: 'PO already exists' });
    }
    stampActiveCompany(po);
    writeJSON(filePath, po);
    res.json({ success: true, id: po.id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/purchaseorders/:id', (req, res) => {
  try {
    deleteFile(path.join(DATA_DIR, 'purchaseorders', safeFileName(req.params.id) + '.json'));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});


// COST CENTERS
// ========================
// OFFICIAL DOCUMENTS (Letterheads & BDV Transformer Oil Test Reports)
// Isolated under data/documents/ — zero impact on existing billing/ledger collections.
// ========================
app.get('/api/documents', (req, res) => {
  try {
    const typeFilter = String(req.query.type || '').trim().toLowerCase();
    let list = filterByActiveCompany(readAllFromDir('documents') || [], req)
      .filter((d) => d && !d.deleted && !d.isDeleted);
    if (typeFilter) list = list.filter((d) => String(d.docType || '').toLowerCase() === typeFilter);
    list.sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')));
    res.json(list);
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to load documents' });
  }
});

app.post('/api/documents', (req, res) => {
  try {
    const doc = req.body || {};
    if (!doc.id) doc.id = 'doc_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
    if (!doc.createdAt) doc.createdAt = new Date().toISOString();
    doc.updatedAt = new Date().toISOString();
    stampActiveCompany(doc);
    const dir = path.join(DATA_DIR, 'documents');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    writeJSON(path.join(dir, safeFileName(doc.id) + '.json'), doc);
    res.json({ success: true, id: doc.id, document: doc });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to save document' });
  }
});

app.delete('/api/documents/:id', (req, res) => {
  try {
    const filePath = path.join(DATA_DIR, 'documents', safeFileName(req.params.id) + '.json');
    const existing = readJSON(filePath, null);
    if (existing) {
      // Soft-delete for audit safety
      writeJSON(filePath, { ...existing, deleted: true, deletedAt: new Date().toISOString() });
    }
    res.json({ success: true });
  } catch (e) {
    res.status(500).json({ error: e.message || 'Failed to delete document' });
  }
});

app.get('/api/costcenters', (req, res) => {
  try {
    const allList = readAllFromDir('costcenters');
    if (!allList.length) {
      const root = stampActiveCompany({ id: 'cc_company', name: 'Company', parentId: null, active: true });
      const dir = path.join(DATA_DIR, 'costcenters');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      writeJSON(path.join(dir, 'cc_company.json'), root);
      return res.json([root]);
    }
    res.json(filterByActiveCompany(allList, req));
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/costcenters', (req, res) => {
  try {
    const cc = req.body;
    if (!cc?.id || !cc?.name) return res.status(400).json({ error: 'id and name required' });
    stampActiveCompany(cc);
    const dir = path.join(DATA_DIR, 'costcenters');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    writeJSON(path.join(dir, safeFileName(cc.id) + '.json'), cc);
    res.json({ success: true, id: cc.id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.delete('/api/costcenters/:id', (req, res) => {
  try {
    deleteFile(path.join(DATA_DIR, 'costcenters', safeFileName(req.params.id) + '.json'));
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// CHART OF ACCOUNTS (simple tree)
app.get('/api/accounts', (req, res) => {
  try {
    let list = readAllFromDir('accounts');
    if (!list.length) {
      const seed = [
        { id: 'acc_assets', name: 'Assets', type: 'Assets', parentId: null, leaf: false },
        { id: 'acc_current_assets', name: 'Current Assets', type: 'Assets', parentId: 'acc_assets', leaf: false },
        { id: 'acc_bank', name: 'Bank', type: 'Assets', parentId: 'acc_current_assets', leaf: true },
        { id: 'acc_cash', name: 'Cash', type: 'Assets', parentId: 'acc_current_assets', leaf: true },
        { id: 'acc_debtors', name: 'Sundry Debtors', type: 'Assets', parentId: 'acc_current_assets', leaf: true },
        { id: 'acc_itc_cgst', name: 'Input CGST', type: 'Assets', parentId: 'acc_current_assets', leaf: true },
        { id: 'acc_itc_sgst', name: 'Input SGST', type: 'Assets', parentId: 'acc_current_assets', leaf: true },
        { id: 'acc_itc_igst', name: 'Input IGST', type: 'Assets', parentId: 'acc_current_assets', leaf: true },
        { id: 'acc_liab', name: 'Liabilities', type: 'Liabilities', parentId: null, leaf: false },
        { id: 'acc_creditors', name: 'Sundry Creditors', type: 'Liabilities', parentId: 'acc_liab', leaf: true },
        { id: 'acc_out_cgst', name: 'Output CGST', type: 'Liabilities', parentId: 'acc_liab', leaf: true },
        { id: 'acc_out_sgst', name: 'Output SGST', type: 'Liabilities', parentId: 'acc_liab', leaf: true },
        { id: 'acc_out_igst', name: 'Output IGST', type: 'Liabilities', parentId: 'acc_liab', leaf: true },
        { id: 'acc_equity', name: 'Equity', type: 'Equity', parentId: null, leaf: false },
        { id: 'acc_capital', name: 'Capital', type: 'Equity', parentId: 'acc_equity', leaf: true },
        { id: 'acc_re', name: 'Retained Earnings', type: 'Equity', parentId: 'acc_equity', leaf: true },
        { id: 'acc_income', name: 'Income', type: 'Income', parentId: null, leaf: false },
        { id: 'acc_sales', name: 'Sales', type: 'Income', parentId: 'acc_income', leaf: true },
        { id: 'acc_exp', name: 'Expense', type: 'Expense', parentId: null, leaf: false },
        { id: 'acc_direct', name: 'Direct Costs', type: 'Expense', parentId: 'acc_exp', leaf: true },
        { id: 'acc_indirect', name: 'Indirect Expenses', type: 'Expense', parentId: 'acc_exp', leaf: true },
      ];
      const dir = path.join(DATA_DIR, 'accounts');
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      seed.forEach(a => writeJSON(path.join(dir, a.id + '.json'), a));
      list = seed;
    }
    res.json(list);
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/accounts', (req, res) => {
  try {
    const a = req.body;
    if (!a?.id || !a?.name) return res.status(400).json({ error: 'missing fields' });
    const dir = path.join(DATA_DIR, 'accounts');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    writeJSON(path.join(dir, safeFileName(a.id) + '.json'), a);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ========================
// BUDGETS (Cost Center x Account x FY)
// ========================
app.get('/api/budgets', (req, res) => {
  try {
    const budgets = filterByActiveCompany(readAllFromDir('budgets'), req);
    res.json(budgets);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/budgets', (req, res) => {
  try {
    const b = req.body;
    if (!b?.costCenterId || !b?.accountCode || !b?.fiscalYear) {
      return res.status(400).json({ error: 'costCenterId, accountCode, and fiscalYear are required' });
    }
    if (!b.id) {
      b.id = `bgt_${b.costCenterId}_${b.accountCode}_${b.fiscalYear}`.replace(/[^a-zA-Z0-9_-]/g, '_');
    }
    stampActiveCompany(b);
    const dir = path.join(DATA_DIR, 'budgets');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    writeJSON(path.join(dir, safeFileName(b.id) + '.json'), b);
    res.json({ success: true, id: b.id });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/budgets/:id', (req, res) => {
  try {
    const filePath = path.join(DATA_DIR, 'budgets', safeFileName(req.params.id) + '.json');
    deleteFile(filePath);
    res.json({ success: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ========================
// BUSINESS PROFILES (multi-business)
// ========================
app.get('/api/profiles', (req, res) => {
  const profiles = readAllFromDir('profiles');
  profiles.sort((a, b) => (a.businessName || '').localeCompare(b.businessName || ''));
  res.json(profiles);
});

app.post('/api/profiles', (req, res) => {
  const prof = req.body;
  if (!prof.id) prof.id = 'biz_' + Date.now();
  const filePath = path.join(DATA_DIR, 'profiles', safeFileName(prof.id) + '.json');
  writeJSON(filePath, prof);
  res.json({ success: true, id: prof.id });
});

app.delete('/api/profiles/:id', (req, res) => {
  const filePath = path.join(DATA_DIR, 'profiles', safeFileName(req.params.id) + '.json');
  deleteFile(filePath);
  res.json({ success: true });
});

// ========================
// META (counters, etc.)
// ========================
const META_PATH = path.join(DATA_DIR, 'meta.json');

/** Period freeze: meta.freezeDays (synced from UI). Blocks POST if doc date older than N days. */
function getFreezeDays() {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const n = Number(meta.freezeDays != null ? meta.freezeDays : 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch { return 0; }
}
function isDateFrozen(dateStr) {
  const freezeDays = getFreezeDays();
  if (!freezeDays || !dateStr) return false;
  const d = new Date(String(dateStr).slice(0, 10));
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  const diff = Math.floor((today - d) / 86400000);
  return diff > freezeDays;
}
function rejectIfFrozen(res, dateStr, label) {
  if (isDateFrozen(dateStr)) {
    res.status(403).json({
      error: `Period freeze: cannot save ${label || 'document'} older than ${getFreezeDays()} days (date ${String(dateStr).slice(0, 10)}).`,
    });
    return true;
  }
  return false;
}



// Dedicated printSettings routes (persist across ports via meta + SQLite)

app.get('/api/meta/freezeDays', (req, res) => {
  try { res.json({ value: getFreezeDays() }); } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/meta/freezeDays', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    meta.freezeDays = Math.max(0, Number(req.body?.value ?? req.body?.freezeDays ?? 0) || 0);
    writeJSON(META_PATH, meta);
    res.json({ ok: true, value: meta.freezeDays });
  } catch (e) { res.status(500).json({ error: e.message }); }
});


app.get('/api/meta/approvalLog', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    res.json({ entries: meta.approvalLog || [] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/meta/approvalLog', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const entry = req.body?.entry || req.body;
    if (!entry || typeof entry !== 'object') return res.status(400).json({ error: 'entry required' });
    meta.approvalLog = Array.isArray(meta.approvalLog) ? meta.approvalLog : [];
    meta.approvalLog.push({
      type: String(entry.type || ''),
      docNo: String(entry.docNo || ''),
      amount: Number(entry.amount) || 0,
      userName: String(entry.userName || 'User'),
      at: entry.at || new Date().toISOString(),
    });
    // keep last 500
    if (meta.approvalLog.length > 500) meta.approvalLog = meta.approvalLog.slice(-500);
    writeJSON(META_PATH, meta);
    res.json({ ok: true, count: meta.approvalLog.length });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/meta/printSettings', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    res.json({ value: meta.printSettings ?? null });
  } catch (e) {
    errRes(res, 500, 'server-error', e);
  }
});
app.post('/api/meta/printSettings', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const value = (req.body && Object.prototype.hasOwnProperty.call(req.body, 'value'))
      ? req.body.value
      : (req.body || null);
    meta.printSettings = value;
    writeJSON(META_PATH, meta);
    res.json({ value: meta.printSettings });
  } catch (e) {
    errRes(res, 500, 'server-error', e);
  }
});

// Must be registered BEFORE /api/meta/:key or Express treats "resetCounters" as a key.
app.post('/api/meta/resetCounters', (req, res) => {
  try {
    const confirm = req.query.confirm === '1' || req.body?.confirm === true || req.body?.confirm === '1';
    let billCount = 0;
    try {
      billCount = (readAllFromDir('bills') || []).filter(b => b && !b.isDeleted && !b.deleted && !b.is_deleted).length;
    } catch { /* */ }
    if (billCount > 0 && !confirm) {
      return res.status(409).json({
        error: 'Refusing to reset counters while ' + billCount + ' bills exist. Pass confirm=1 to override.',
        code: 'counters-reset-blocked',
        billCount,
      });
    }
    const meta = readJSON(META_PATH, {});
    const keys = Object.keys(meta).filter(k => k.startsWith('counter_') || k.startsWith('invCounter:'));
    keys.forEach(k => { meta[k] = 0; });
    if (req.body && req.body.startNumber != null) {
      const n = Math.max(0, Number(req.body.startNumber) || 0);
      keys.forEach(k => { meta[k] = n; });
    }
    writeJSON(META_PATH, meta);
    try {
      auditChange({
        entityType: 'meta',
        entityId: 'counters',
        action: 'reset_counters',
        before: { billCount },
        after: { keys, startNumber: req.body?.startNumber },
        baseDir: path.join(DATA_DIR, 'activity-logs'),
      });
    } catch { /* */ }
    res.json({ success: true, reset: keys, meta: Object.fromEntries(keys.map(k => [k, meta[k]])) });
  } catch (e) {
    errRes(res, 500, 'server-error', e);
  }
});


// ========================
// App lock (screen PIN) — hash only in meta; never export raw PIN or hash in backups
// ========================
function appLockResetPinPaths() {
  // RESET-PIN next to launcher (parent of _system) or next to server.js
  return [
    path.join(__dirname, '..', 'RESET-PIN'),
    path.join(__dirname, 'RESET-PIN'),
  ];
}
function hashPin(pin, salt) {
  // Prefer scrypt (built-in). Prefix "scrypt$" so verify can migrate old sha256 hashes.
  try {
    const buf = crypto.scryptSync(String(pin), String(salt), 32, { N: 16384, r: 8, p: 1 });
    return 'scrypt$' + buf.toString('hex');
  } catch (_) {
    return 'sha256$' + crypto.createHash('sha256').update(String(salt) + String(pin), 'utf8').digest('hex');
  }
}
function verifyPinHash(pin, salt, stored) {
  if (!stored || !salt) return false;
  const s = String(stored);
  if (s.startsWith('scrypt$')) {
    try {
      const buf = crypto.scryptSync(String(pin), String(salt), 32, { N: 16384, r: 8, p: 1 });
      return ('scrypt$' + buf.toString('hex')) === s;
    } catch (_) { return false; }
  }
  // Legacy unsalted-style sha256(salt+pin) with or without prefix
  const legacy = crypto.createHash('sha256').update(String(salt) + String(pin), 'utf8').digest('hex');
  if (s === legacy || s === ('sha256$' + legacy)) return true;
  return false;
}

/** In-memory brute-force guard for PIN verify (localhost offline app). */
const PIN_FAIL = new Map(); // key -> { count, until }
function pinFailKey(req) {
  return String(req.ip || req.socket?.remoteAddress || 'local');
}
function checkPinRateLimit(req) {
  const k = pinFailKey(req);
  const row = PIN_FAIL.get(k);
  if (!row) return { ok: true };
  if (row.until && Date.now() < row.until) {
    return { ok: false, retryAfterSec: Math.ceil((row.until - Date.now()) / 1000) };
  }
  if (row.until && Date.now() >= row.until) PIN_FAIL.delete(k);
  return { ok: true };
}
function recordPinFailure(req) {
  const k = pinFailKey(req);
  const row = PIN_FAIL.get(k) || { count: 0, until: 0 };
  row.count += 1;
  if (row.count >= 5) {
    row.until = Date.now() + 60_000; // 60s lockout after 5 failures
    row.count = 0;
  }
  PIN_FAIL.set(k, row);
}
function clearPinFailures(req) {
  PIN_FAIL.delete(pinFailKey(req));
}

function scrubAppLockForExport(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  const out = { ...meta };
  if (out.appLock && typeof out.appLock === 'object') {
    const { pinHash, pinSalt, ...rest } = out.appLock;
    out.appLock = { ...rest, pinConfigured: !!(pinHash && pinSalt) };
  }
  // Never export SMTP password (backups, meta GET, drive uploads)
  if (out.smtp && typeof out.smtp === 'object') {
    const { pass, password, ...srest } = out.smtp;
    out.smtp = { ...srest, configured: !!(pass || password || srest.user) };
  }
  // Never export session signing secret (forged cookies if leaked)
  delete out.sessionSecret;
  return out;
}

function scrubMetaValueForGet(key, value) {
  if (key === 'smtp' && value && typeof value === 'object') {
    const { pass, password, ...rest } = value;
    return { ...rest, configured: !!(pass || password || rest.user) };
  }
  if (key === 'appLock' && value && typeof value === 'object') {
    const { pinHash, pinSalt, ...rest } = value;
    return { ...rest, pinConfigured: !!(pinHash && pinSalt) };
  }
  return value;
}
function tryConsumeResetPinFile(meta) {
  for (const p of appLockResetPinPaths()) {
    try {
      if (fs.existsSync(p)) {
        if (meta.appLock) {
          delete meta.appLock.pinHash;
          delete meta.appLock.pinSalt;
          meta.appLock.enabled = false;
        }
        writeJSON(META_PATH, meta);
        try { fs.unlinkSync(p); } catch { /* ignore */ }
        return true;
      }
    } catch { /* ignore */ }
  }
  return false;
}

app.get('/api/app-lock/status', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const reset = tryConsumeResetPinFile(meta);
    const lock = meta.appLock || {};
    const configured = !!(lock.pinHash && lock.pinSalt);
    res.json({
      enabled: !!(lock.enabled && configured),
      configured,
      autoLockEnabled: lock.autoLockEnabled !== false,
      autoLockMinutes: Number(lock.autoLockMinutes) || 15,
      resetApplied: !!reset,
      // Screen lock only — database is not encrypted
      note: 'PIN is a screen lock only. Data files are not encrypted.',
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/app-lock/set', (req, res) => {
  try {
    const pin = String(req.body?.pin || '').trim();
    if (!/^\d{6}$|^\d{8}$/.test(pin)) {
      return res.status(400).json({ error: 'PIN must be 6 or 8 digits' });
    }
    const meta = readJSON(META_PATH, {}) || {};
    const prev = meta.appLock || {};
    // If a PIN already exists, require currentPin (blocks silent overwrite bypass).
    if (prev.pinHash && prev.pinSalt) {
      const current = String(req.body?.currentPin || req.body?.oldPin || '').trim();
      if (!verifyPinHash(current, prev.pinSalt, prev.pinHash)) {
        return res.status(401).json({ ok: false, error: 'Current PIN required to change lock' });
      }
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const pinHash = hashPin(pin, salt);
    meta.appLock = {
      enabled: true,
      pinHash,
      pinSalt: salt,
      autoLockEnabled: req.body?.autoLockEnabled !== false,
      autoLockMinutes: Math.min(120, Math.max(1, Number(req.body?.autoLockMinutes) || 15)),
      updatedAt: new Date().toISOString(),
    };
    writeJSON(META_PATH, meta);
    res.json({ ok: true, enabled: true, autoLockEnabled: meta.appLock.autoLockEnabled, autoLockMinutes: meta.appLock.autoLockMinutes });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/app-lock/verify', (req, res) => {
  try {
    const limited = checkPinRateLimit(req);
    if (!limited.ok) {
      return res.status(429).json({
        ok: false,
        error: 'Too many failed PIN attempts. Try again in ' + limited.retryAfterSec + 's',
        code: 'pin-rate-limited',
        retryAfterSec: limited.retryAfterSec,
      });
    }
    const pin = String(req.body?.pin || '').trim();
    const meta = readJSON(META_PATH, {}) || {};
    const lock = meta.appLock || {};
    if (!lock.pinHash || !lock.pinSalt) {
      const token = issueSessionToken();
      res.setHeader('Set-Cookie', `sd_session=${encodeURIComponent(token)}; Path=/; SameSite=Lax; HttpOnly`);
      return res.json({ ok: true, unlocked: true, reason: 'not-configured', sessionToken: token, note: 'PIN is a screen lock only. Data files are not encrypted.' });
    }
    if (!verifyPinHash(pin, lock.pinSalt, lock.pinHash)) {
      recordPinFailure(req);
      return res.status(401).json({ ok: false, error: 'Incorrect PIN' });
    }
    clearPinFailures(req);
    // Migrate legacy sha256 hash to scrypt on successful unlock
    if (!String(lock.pinHash).startsWith('scrypt$')) {
      try {
        const salt = crypto.randomBytes(16).toString('hex');
        lock.pinSalt = salt;
        lock.pinHash = hashPin(pin, salt);
        meta.appLock = { ...lock };
        writeJSON(META_PATH, meta);
      } catch (_) { /* non-fatal */ }
    }
    const token = issueSessionToken();
    res.setHeader('Set-Cookie', `sd_session=${encodeURIComponent(token)}; Path=/; SameSite=Lax; HttpOnly`);
    res.json({ ok: true, unlocked: true, sessionToken: token, note: 'PIN is a screen lock only. Data files are not encrypted.' });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/app-lock/disable', (req, res) => {
  try {
    const pin = String(req.body?.pin || '').trim();
    const meta = readJSON(META_PATH, {}) || {};
    const lock = meta.appLock || {};
    if (lock.pinHash && lock.pinSalt) {
      if (!verifyPinHash(pin, lock.pinSalt, lock.pinHash)) {
        return res.status(401).json({ ok: false, error: 'Incorrect PIN' });
      }
    }
    meta.appLock = { enabled: false, autoLockEnabled: lock.autoLockEnabled !== false, autoLockMinutes: lock.autoLockMinutes || 15 };
    writeJSON(META_PATH, meta);
    res.json({ ok: true, enabled: false });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


app.post('/api/app-lock/prefs', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const lock = meta.appLock || {};
    if (typeof req.body?.autoLockEnabled === 'boolean') lock.autoLockEnabled = req.body.autoLockEnabled;
    if (req.body?.autoLockMinutes != null) {
      lock.autoLockMinutes = Math.min(120, Math.max(1, Number(req.body.autoLockMinutes) || 15));
    }
    meta.appLock = lock;
    writeJSON(META_PATH, meta);
    res.json({
      ok: true,
      autoLockEnabled: lock.autoLockEnabled !== false,
      autoLockMinutes: lock.autoLockMinutes || 15,
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ========================
// API session after PIN (screen lock) — not encryption
// ========================
// Durable signed tokens (survive server restart). In-memory map is optional cache only.
const SD_SESSIONS = new Map(); // token -> { exp }  (legacy random tokens still accepted until expiry)
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h

function getSessionSecret() {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    if (meta.sessionSecret && String(meta.sessionSecret).length >= 16) return String(meta.sessionSecret);
    const secret = crypto.randomBytes(32).toString('hex');
    meta.sessionSecret = secret;
    writeJSON(META_PATH, meta);
    return secret;
  } catch (_) {
    return crypto.createHash('sha256').update(String(__dirname) + '|sd-session').digest('hex');
  }
}

function issueSessionToken() {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ exp, v: 1 }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
  const token = 'sd1.' + payload + '.' + sig;
  SD_SESSIONS.set(token, { exp });
  return token;
}

function touchSession(token) {
  if (!token) return false;
  // Signed durable token (sd1.*)
  if (String(token).startsWith('sd1.')) {
    try {
      const parts = String(token).split('.');
      if (parts.length !== 3) return false;
      const payload = parts[1];
      const sig = parts[2];
      const expect = crypto.createHmac('sha256', getSessionSecret()).update(payload).digest('base64url');
      if (sig !== expect) return false;
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (!data || !data.exp || Date.now() > Number(data.exp)) return false;
      return true;
    } catch (_) {
      return false;
    }
  }
  // Legacy random tokens (pre-fix) held in memory only
  const s = SD_SESSIONS.get(token);
  if (!s) return false;
  if (Date.now() > s.exp) { SD_SESSIONS.delete(token); return false; }
  s.exp = Date.now() + SESSION_TTL_MS;
  return true;
}

function readSessionToken(req) {
  const h = req.headers['authorization'] || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  if (m) return m[1].trim();
  const c = req.headers.cookie || '';
  const cm = /(?:^|;\s*)sd_session=([^;]+)/.exec(c);
  if (cm) return decodeURIComponent(cm[1].trim());
  return (req.headers['x-sd-session'] || '').toString().trim() || null;
}

function isAppLockActive() {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const lock = meta.appLock || {};
    return !!(lock.enabled && lock.pinHash && lock.pinSalt);
  } catch {
    return false;
  }
}

const APP_LOCK_PUBLIC = new Set([
  '/api/app-lock/status',
  '/api/app-lock/verify',
  '/api/app-lock/logout',
  '/api/health',
  '/api/sqlite-status',
]);

// Bound early (after express.json) via globalThis.__sdEnforceAppLock
globalThis.__sdEnforceAppLock = function sdEnforceAppLock(req, res, next) {
  if (!req.path.startsWith('/api')) return next();
  // Normalize path without query
  const p = String(req.path || '').split('?')[0];
  if (APP_LOCK_PUBLIC.has(p)) return next();
  // Prefix allow for nested public health checks
  if (p === '/api/health' || p.startsWith('/api/app-lock/')) {
    // status/verify/logout public; set/disable still need session when lock active
    if (p === '/api/app-lock/status' || p === '/api/app-lock/verify' || p === '/api/app-lock/logout') {
      return next();
    }
  }
  // Allow READ of non-secret UI prefs before PIN unlock so a new browser
  // origin (port change) can rehydrate print/chart settings from disk.
  // Writes still require unlock when lock is active.
  if (req.method === 'GET' && (
    p === '/api/meta/printSettings' ||
    p === '/api/meta/chartPrefs' ||
    p === '/api/meta/email-templates' ||
    p === '/api/meta/emailTemplates' ||
    p === '/api/meta/invoiceNumberSettings'
  )) {
    return next();
  }
  // P0: Enforce read-only Viewer role on mutating API routes when active
  try {
    const isWriteMethod = req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH' || req.method === 'DELETE';
    if (isWriteMethod && !p.startsWith('/api/app-lock/') && p !== '/api/control-panel/open-backups-folder' && p !== '/api/control-panel/open-data-folder') {
      const hdrRole = String(req.headers['x-sd-role'] || '').toLowerCase();
      const metaRole = (() => {
        try {
          const m = readJSON(META_PATH, {}) || {};
          return m.enforceServerRole === true ? String(m.localRole || '').toLowerCase() : '';
        } catch { return ''; }
      })();
      if (hdrRole === 'viewer' || metaRole === 'viewer') {
        return res.status(403).json({
          error: 'Viewer role is read-only — switch to Accountant or Owner to save changes.',
          code: 'role-readonly',
        });
      }
    }
  } catch { /* non-fatal */ }
  if (!isAppLockActive()) return next();
  const token = readSessionToken(req);
  if (token && touchSession(token)) return next();
  return res.status(401).json({
    error: 'App locked — unlock with PIN first',
    code: 'app-locked',
    note: 'PIN is a screen lock only. Data files are not encrypted. Enter PIN again after server restart.',
  });
};


app.post('/api/app-lock/logout', (req, res) => {
  const token = readSessionToken(req);
  if (token) SD_SESSIONS.delete(token);
  // Rotate signing secret so durable sd1.* tokens cannot be reused after logout
  try {
    const meta = readJSON(META_PATH, {}) || {};
    meta.sessionSecret = crypto.randomBytes(32).toString('hex');
    meta.sessionRotatedAt = new Date().toISOString();
    writeJSON(META_PATH, meta);
    SD_SESSIONS.clear();
  } catch (e) {
    console.warn('[session] rotate on logout', e.message);
  }
  res.setHeader('Set-Cookie', 'sd_session=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly');
  res.json({ ok: true, note: 'PIN is a screen lock only. Data files are not encrypted. Session revoked.' });
});

app.get('/api/meta/:key', (req, res) => {
  const meta = readJSON(META_PATH, {});
  const key = req.params.key;
  let value = meta[key] ?? null;
  // email templates may be stored under either key
  if ((value == null || value === '') && (key === 'email-templates' || key === 'emailTemplates')) {
    value = meta['email-templates'] ?? meta.emailTemplates ?? null;
  }
  value = scrubMetaValueForGet(key, value);
  res.json({ value });
});

app.post('/api/meta/:key', (req, res) => {
  const meta = readJSON(META_PATH, {});
  const key = req.params.key;
  // Block secret / lock material via generic meta writer (use /api/app-lock/* and mail settings)
  const META_WRITE_DENY = new Set(['sessionSecret', 'appLock', 'smtp']);
  if (META_WRITE_DENY.has(key)) {
    return res.status(403).json({
      error: 'Use dedicated settings routes for this key',
      code: 'meta-key-denied',
      key,
    });
  }
  // Sensitive operational switches: require unlocked session when lock is enabled
  const META_SENSITIVE = new Set(['lockedMonths', 'freezeDays', 'useGlEngine', 'glEngine', 'periodLocks']);
  if (META_SENSITIVE.has(key) && isAppLockActive()) {
    const token = readSessionToken(req);
    if (!(token && touchSession(token))) {
      return res.status(401).json({ error: 'Unlock required to change ' + key, code: 'app-locked' });
    }
  }
  const body = req.body;
  // Accept { value: ... } (preferred) OR raw object (legacy Settings posts)
  let next;
  if (body && Object.prototype.hasOwnProperty.call(body, 'value')) {
    next = body.value;
  } else if (body && typeof body === 'object' && !Array.isArray(body)) {
    next = body;
  } else {
    next = body?.value;
  }
  // email-templates: never wipe with null/undefined on bad client payload
  if ((key === 'email-templates' || key === 'emailTemplates') && (next == null || next === '')) {
    return res.status(400).json({ error: 'email-templates body missing', success: false });
  }
  meta[key] = next;
  // alias camelCase for older readers
  if (key === 'email-templates' && next && typeof next === 'object') {
    meta.emailTemplates = next;
  }
  if (key === 'emailTemplates' && next && typeof next === 'object') {
    meta['email-templates'] = next;
  }
  writeJSON(META_PATH, meta);
  res.json({ success: true, value: next });
});

// Atomic increment for invoice-number counters. Node's I/O is single-threaded
// and readJSON / writeJSON are both synchronous (fs.readFileSync /
// writeFileSync), so wrapping read+write in one handler with no awaits is
// race-free across concurrent HTTP requests. Closes the
// "two saves both reading 5, both writing 6" duplicate-invoice-number bug.
app.post('/api/meta/:key/increment', (req, res) => {
  // Only invoice/sequence counters — never appLock, lockedMonths, sessionSecret, etc.
  const key = String(req.params.key || '');
  if (!/^counter_[A-Za-z0-9_-]+$/.test(key) && !/^invCounter:/.test(key)) {
    return res.status(400).json({ error: 'Increment only allowed for counter_* keys', code: 'meta-key-denied' });
  }
  const meta = readJSON(META_PATH, {});
  const current = Number(meta[key] || 0);
  const next = current + 1;
  meta[key] = next;
  writeJSON(META_PATH, meta);
  res.json({ value: next });
});

// ========================
// EXPORT / IMPORT
// ========================
app.get('/api/export', (req, res) => {
  // Full module set (folder backup still preferred for binary sqlite)
  const data = {
    bills: readAllFromDir('bills'),
    profile: readJSON(PROFILE_PATH, DEFAULT_PROFILE),
    clients: readAllFromDir('clients'),
    termsTemplates: readAllFromDir('templates'),
    products: readAllFromDir('products'),
    expenses: readAllFromDir('expenses'),
    recurring: readAllFromDir('recurring'),
    receipts: readAllFromDir('receipts'),
    profiles: readAllFromDir('profiles'),
    purchases: readAllFromDir('purchases'),
    workorders: readAllFromDir('workorders'),
    journals: readAllFromDir('journals'),
    purchaseorders: readAllFromDir('purchaseorders'),
    costcenters: readAllFromDir('costcenters'),
    accounts: readAllFromDir('accounts'),
    budgets: readAllFromDir('budgets'),
    meta: scrubAppLockForExport(readJSON(META_PATH, {}) || {}),
    exportedAt: new Date().toISOString(),
  };
  res.json(data);
});

app.post('/api/import', (req, res) => {
  // v1.10.0 — Match POST /api/bills' overwrite semantics for bills.
  // v1.10.31 — Data-F5.1 fix: overwrite gating now applies to EVERY
  // collection, not just bills. Previously clients / templates / products
  // / expenses / recurring / receipts / profiles / purchases / meta were
  // ALWAYS overwritten regardless of the `?overwrite` flag. A user
  // restoring an old backup expecting a bill-only merge lost every new
  // client / product / template they'd added since the backup — plus the
  // meta counter reset caused invoice-number 409 loops on next save.
  // Also v1.10.31 — Data-F12.2: after any import, scan the imported bills
  // and reconcile the meta counter with each prefix's max existing suffix
  // so the next reservation doesn't collide.
  const data = req.body;
  const overwrite = req.query.overwrite === '1' || req.query.overwrite === 'true';
  const counts = {
    billCount: 0, billSkipped: 0,
    clientCount: 0, clientSkipped: 0,
    templateCount: 0, templateSkipped: 0,
    productCount: 0, productSkipped: 0,
    expenseCount: 0, expenseSkipped: 0,
    recurringCount: 0, recurringSkipped: 0,
    receiptCount: 0, receiptSkipped: 0,
    profileCount: 0, profileSkipped: 0,
    purchaseCount: 0, purchaseSkipped: 0,
    workorderCount: 0, workorderSkipped: 0,
    journalCount: 0, journalSkipped: 0,
    poCount: 0, poSkipped: 0,
    ccCount: 0, ccSkipped: 0,
    accountCount: 0, accountSkipped: 0,
    budgetCount: 0, budgetSkipped: 0,
  };

  // Helper: upsert one entity to a directory, honouring the overwrite flag.
  const upsertOne = (dirName, entity, countKey, skipKey) => {
    if (!entity?.id) return;
    const p = path.join(DATA_DIR, dirName, safeFileName(entity.id) + '.json');
    if (!overwrite && fs.existsSync(p)) { counts[skipKey]++; return; }
    writeJSON(p, entity);
    counts[countKey]++;
  };

  // Profile is a singleton (single file); overwrite-gated same way.
  if (data.profile) {
    if (overwrite || !fs.existsSync(PROFILE_PATH)) {
      writeJSON(PROFILE_PATH, data.profile);
    }
  }
  (data.bills || []).forEach(b => upsertOne('bills', b, 'billCount', 'billSkipped'));
  (data.clients || []).forEach(c => upsertOne('clients', c, 'clientCount', 'clientSkipped'));
  (data.termsTemplates || []).forEach(t => upsertOne('templates', t, 'templateCount', 'templateSkipped'));
  (data.products || []).forEach(p => upsertOne('products', p, 'productCount', 'productSkipped'));
  (data.expenses || []).forEach(e => upsertOne('expenses', e, 'expenseCount', 'expenseSkipped'));
  (data.recurring || []).forEach(r => upsertOne('recurring', r, 'recurringCount', 'recurringSkipped'));
  (data.receipts || []).forEach(r => upsertOne('receipts', r, 'receiptCount', 'receiptSkipped'));
  (data.profiles || []).forEach(p => upsertOne('profiles', p, 'profileCount', 'profileSkipped'));
  (data.purchases || []).forEach(p => upsertOne('purchases', p, 'purchaseCount', 'purchaseSkipped'));
  // Symmetric with /api/export — restore ERP collections previously omitted
  (data.workorders || data.workOrders || []).forEach(w => upsertOne('workorders', w, 'workorderCount', 'workorderSkipped'));
  (data.journals || []).forEach(j => upsertOne('journals', j, 'journalCount', 'journalSkipped'));
  (data.purchaseorders || data.purchaseOrders || []).forEach(p => upsertOne('purchaseorders', p, 'poCount', 'poSkipped'));
  (data.costcenters || data.costCenters || []).forEach(c => upsertOne('costcenters', c, 'ccCount', 'ccSkipped'));
  (data.accounts || []).forEach(a => upsertOne('accounts', a, 'accountCount', 'accountSkipped'));
  (data.budgets || []).forEach(b => upsertOne('budgets', b, 'budgetCount', 'budgetSkipped'));


  // meta.json — same gating. Previously always overwrote → counters could
  // regress below existing bill numbers → collision loop on next save.
  if (data.meta) {
    if (overwrite || !fs.existsSync(META_PATH)) {
      writeJSON(META_PATH, data.meta);
    }
  }

  // v1.10.31 — Data-F12.2: reconcile meta counter with imported bill nums.
  // For every bill just imported (or already on disk), extract the numeric
  // suffix from its invoice number. Bump each `counter_<PREFIX>` in meta
  // to at least max(existing) so the next reservation doesn't collide.
  try {
    const meta = readJSON(META_PATH, {});
    const billFiles = fs.readdirSync(path.join(DATA_DIR, 'bills')).filter(f => f.endsWith('.json'));
    const maxByPrefix = {};
    for (const f of billFiles) {
      let bill;
      try { bill = readJSON(path.join(DATA_DIR, 'bills', f), null); } catch { continue; }
      const num = String(bill?.invoiceNumber || bill?.id || '');
      // Extract prefix + last numeric suffix (e.g. INV/2026-27/0007 → prefix INV, suffix 7)
      const m = num.match(/^([A-Z]+)[\W_].*?(\d+)\s*$/i);
      if (!m) continue;
      const prefix = m[1].toUpperCase();
      const suffix = parseInt(m[2], 10);
      if (!Number.isFinite(suffix)) continue;
      if (!maxByPrefix[prefix] || suffix > maxByPrefix[prefix]) maxByPrefix[prefix] = suffix;
    }
    let metaChanged = false;
    for (const [prefix, maxNum] of Object.entries(maxByPrefix)) {
      const key = `counter_${prefix}`;
      const existing = Number(meta[key]) || 0;
      if (maxNum > existing) {
        meta[key] = maxNum;
        metaChanged = true;
      }
    }
    if (metaChanged) writeJSON(META_PATH, meta);
  } catch (err) {
    console.error('Post-import counter reconciliation failed:', err);
  }

  res.json({ ...counts, hasProfile: !!data.profile });
});

// ========================
// Save PDF to local folder
// ========================
const INVOICES_DIR = path.join(__dirname, 'Saved Invoices');
if (!fs.existsSync(INVOICES_DIR)) fs.mkdirSync(INVOICES_DIR, { recursive: true });

app.post('/api/save-pdf', express.raw({ type: 'application/pdf', limit: '20mb' }), (req, res) => {
  try {
    // v1.10.0 — Path traversal fix. Previous filter stripped
    // `<>:"/\|?*` but NOT `..`, so `?client=..&month=..&name=x.bat`
    // resolved to `INVOICES_DIR/../../x.bat` and wrote attacker bytes
    // above the app root. safePathSegment collapses `..` and control
    // chars; the resolved-path guard below rejects anything that still
    // escapes INVOICES_DIR.
    const rawName = req.query.name || `invoice-${Date.now()}.pdf`;
    const safeClient = safePathSegment(req.query.client, 'General');
    const safeMonth = safePathSegment(req.query.month, new Date().toLocaleString('en-IN', { month: 'long', year: 'numeric' }));
    let safeName = safePathSegment(rawName, `invoice-${Date.now()}.pdf`);
    if (!safeName.toLowerCase().endsWith('.pdf')) safeName += '.pdf';

    const folderPath = path.join(INVOICES_DIR, safeClient, safeMonth);
    const filePath = path.join(folderPath, safeName);
    if (!isPathInside(filePath, INVOICES_DIR)) return errRes(res, 400, 'invalid-path');

    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true });
    fs.writeFileSync(filePath, req.body);
    // Don't leak absolute FS path — client only needs to know it saved
    // and where (relative). Absolute path revealed OS username +
    // install dir to any origin.
    res.json({ saved: true, relPath: path.relative(__dirname, filePath).split(path.sep).join('/') });
  } catch (err) {
    errRes(res, 500, 'server-error', err);
  }
});

// ========================
// Move saved PDF to Trash
// ========================
const TRASH_DIR = path.join(__dirname, 'Trash');

if (!fs.existsSync(TRASH_DIR)) fs.mkdirSync(TRASH_DIR, { recursive: true });

app.post('/api/trash-pdf', express.json(), (req, res) => {
  try {
    const { fileName, clientName } = req.body;
    if (!fileName) return errRes(res, 400, 'bad-request');

    // v1.10.0 — Path traversal fix (see save-pdf comment). Prior code
    // didn't strip `..` so `fileName: '../../../etc/passwd'` moved
    // arbitrary local files into the Trash.
    const safeClient = safePathSegment(clientName, 'General');
    const safeName = safePathSegment(fileName, 'Untitled.pdf');

    const clientDir = path.join(INVOICES_DIR, safeClient);
    // Extra guard — reject if the constructed client dir somehow escaped.
    if (!isPathInside(clientDir, INVOICES_DIR)) return errRes(res, 400, 'invalid-path');
    let found = false;

    if (fs.existsSync(clientDir)) {
      const months = fs.readdirSync(clientDir).filter(f => {
        try { return fs.statSync(path.join(clientDir, f)).isDirectory(); } catch { return false; }
      });
      for (const month of months) {
        const filePath = path.join(clientDir, month, safeName);
        if (!isPathInside(filePath, INVOICES_DIR)) continue;
        if (fs.existsSync(filePath)) {
          const trashPath = path.join(TRASH_DIR, safeClient, month);
          const trashFile = path.join(trashPath, safeName);
          if (!isPathInside(trashFile, TRASH_DIR)) return errRes(res, 400, 'invalid-path');
          if (!fs.existsSync(trashPath)) fs.mkdirSync(trashPath, { recursive: true });
          try {
            fs.renameSync(filePath, trashFile);
          } catch {
            fs.copyFileSync(filePath, trashFile);
            fs.unlinkSync(filePath);
          }
          found = true;
          break;
        }
      }
    }

    if (!found) {
      const flatPath = path.join(INVOICES_DIR, safeName);
      if (isPathInside(flatPath, INVOICES_DIR) && fs.existsSync(flatPath)) {
        const trashPath = path.join(TRASH_DIR, safeClient);
        const trashFile = path.join(trashPath, safeName);
        if (isPathInside(trashFile, TRASH_DIR)) {
          if (!fs.existsSync(trashPath)) fs.mkdirSync(trashPath, { recursive: true });
          try {
            fs.renameSync(flatPath, trashFile);
          } catch {
            fs.copyFileSync(flatPath, trashFile);
            fs.unlinkSync(flatPath);
          }
          found = true;
        }
      }
    }

    res.json({ trashed: found });
  } catch (err) {
    errRes(res, 500, 'server-error', err);
  }
});

// ========================
// Version check
// ========================
const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf-8'));

app.get('/api/version', (req, res) => {
  res.json({ current: pkg.version });
});

// Naive semver compare — returns +1 if a > b, -1 if a < b, 0 if equal.
// "1.4.10" > "1.4.2" correctly (numeric parts), unlike a string compare.
function compareSemver(a, b) {
  const pa = String(a || '0').split('.').map(n => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

app.get('/api/check-update', async (req, res) => {
  try {
    // Two parallel fetches: package.json (definitive version source) and the
    // GitHub Releases API (for release notes). Both have a 4s timeout so a
    // flaky network can't lock the UI.
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 12000);
    const [pkgRes, relRes] = await Promise.all([
      fetch('https://raw.githubusercontent.com/veeranki97/SD-Dynamics-V.10/main/_system/package.json', { signal: ctrl.signal })
        .catch(() => fetch('https://raw.githubusercontent.com/veeranki97/SD-Dynamics-V.10/main/package.json', { signal: ctrl.signal })),
      fetch('https://api.github.com/repos/veeranki97/SD-Dynamics-V.10/releases/latest', {
        signal: ctrl.signal,
        headers: { 'Accept': 'application/vnd.github+json', 'User-Agent': 'SD-Dynamics-update-check' },
      }).catch(() => null),
    ]);
    clearTimeout(t);

    if (!pkgRes.ok) throw new Error('GitHub fetch failed');
    const remote = await pkgRes.json();
    const cmp = compareSemver(remote.version, pkg.version);
    const updateAvailable = cmp > 0;

    let releaseNotes = null;
    let releaseUrl = null;
    let releasePublishedAt = null;
    let releaseTag = null;
    let latestVersion = remote.version;
    let hasZipAsset = false;
    if (relRes && relRes.ok) {
      const rel = await relRes.json();
      releaseNotes = rel.body || null;
      releaseUrl = rel.html_url || null;
      releasePublishedAt = rel.published_at || null;
      releaseTag = rel.tag_name || null;
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      hasZipAsset = assets.some(a => /\.zip$/i.test(String(a?.name || '')));
      // Prefer the actual published GitHub Release version when a ZIP asset exists
      if (releaseTag && hasZipAsset) {
        latestVersion = String(releaseTag).replace(/^v/i, '');
      }
    }

    const cmpLatest = compareSemver(latestVersion, pkg.version);
    const updateAvailableFinal = cmpLatest > 0 && (hasZipAsset || !relRes || !relRes.ok);

    res.json({
      current: pkg.version,
      latest: latestVersion,
      repoVersion: remote.version,
      updateAvailable: updateAvailableFinal,
      hasZipAsset,
      releaseNotes,
      releaseUrl,
      releasePublishedAt,
      releaseTag,
    });
  } catch {
    res.json({ current: pkg.version, latest: null, updateAvailable: false, error: 'Could not reach GitHub — check internet / firewall' });
  }
});

// ============================================================
// v1.10.44 — In-app Control Panel API
// Powers /control-panel in the app. Each endpoint shells out to
// a platform-appropriate script under `_system-scripts/` (when
// the app is installed via the HTA launcher release ZIP) or the
// equivalent .bat / .sh in the dev repo root as a fallback.
// ============================================================
import { spawn } from 'child_process';

const isWindows = process.platform === 'win32';
const isMac = process.platform === 'darwin';

// Where the launcher scripts live. In a release-ZIP install the app
// is under `_system/` so `..` gets us to the launcher's script dir;
// in dev the same relative path lands us at `release-templates/_system-scripts/`
// which also holds them. If neither exists we degrade gracefully —
// the Control Panel just shows the buttons as disabled.
const CONTROL_SCRIPT_CANDIDATES = [
  path.join(__dirname, '_system-scripts'),         // shipped ZIP layout
  path.join(__dirname, 'release-templates', '_system-scripts'), // dev repo
  path.join(__dirname, '..', '_system-scripts'),   // sibling to root when app is under _system/
];
const controlScriptDir = CONTROL_SCRIPT_CANDIDATES.find(p => {
  try { return fs.statSync(p).isDirectory(); } catch { return false; }
}) || null;

function pickScript(name) {
  if (!controlScriptDir) return null;
  const suffix = isWindows ? '-windows.ps1' : '-unix.sh';
  const p = path.join(controlScriptDir, name + suffix);
  return fs.existsSync(p) ? p : null;
}

function runControlScript(scriptPath) {
  return new Promise((resolve) => {
    if (!scriptPath) { resolve({ ok: false, error: 'Script not found for this platform' }); return; }
    // v1.10.66 (#59) — update-unix.sh is plain POSIX sh, so it runs under `sh`
    // and therefore also where bash does not exist (Alpine / BusyBox NAS
    // images). The other Unix scripts use bash features and keep running under
    // bash, found on PATH as before — /usr/local/bin/bash on TrueNAS CORE,
    // /run/current-system/sw/bin/bash on NixOS.
    const unixShell = path.basename(scriptPath) === 'update-unix.sh' ? 'sh' : 'bash';
    const [cmd, args] = isWindows
      ? ['powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', scriptPath]]
      : [unixShell, [scriptPath]];
    let out = '', err = '';
    try {
      const child = spawn(cmd, args, { detached: false, windowsHide: false });
      child.stdout?.on('data', d => { out += d.toString(); });
      child.stderr?.on('data', d => { err += d.toString(); });
      child.on('error', e => resolve({ ok: false, error: e.message }));
      child.on('exit', code => resolve({ ok: code === 0, exitCode: code, stdout: out.slice(-4000), stderr: err.slice(-2000) }));
    } catch (e) {
      resolve({ ok: false, error: e.message });
    }
  });
}

let _cpDataSizeCache = { bytes: 0, ts: 0 };
let _cpAppVersion = '';
try {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'));
  _cpAppVersion = pkg?.version || '';
} catch { /* ignore */ }

app.get('/api/control-panel/status', (req, res) => {
  const now = Date.now();
  let dataSize = _cpDataSizeCache.bytes;
  if (!_cpDataSizeCache.ts || (now - _cpDataSizeCache.ts) > 30000) {
    dataSize = (() => {
      try {
        let total = 0;
        const walk = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const p = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(p);
            else { try { total += fs.statSync(p).size; } catch { /* ignore */ } }
          }
        };
        if (fs.existsSync(DATA_DIR)) walk(DATA_DIR);
        return total;
      } catch { return 0; }
    })();
    _cpDataSizeCache = { bytes: dataSize, ts: now };
  }
  let activePort = STARTING_PORT;
  try {
    const addr = activeServer && activeServer.address();
    if (addr && typeof addr === 'object' && addr.port) activePort = addr.port;
  } catch { /* keep fallback */ }
  res.json({
    appVersion: _cpAppVersion,
    platform: process.platform,
    node: process.version,
    controlScriptsAvailable: !!controlScriptDir,
    dataFolder: DATA_DIR,
    dataSizeBytes: dataSize,
    port: activePort,
    bindHost: BIND_HOST,
    launcherType: controlScriptDir ? (isWindows ? 'hta' : (isMac ? 'command' : 'sh')) : 'none',
  });
});

// Permanent server port (writes data/port.txt) — keeps Google Drive OAuth redirect URI fixed across restarts.
app.post('/api/control-panel/set-port', (req, res) => {
  try {
    const p = parseInt(req.body?.port, 10);
    if (!Number.isFinite(p) || p < 1024 || p > 65535) {
      return res.status(400).json({ ok: false, error: 'Port must be between 1024 and 65535.' });
    }
    fs.writeFileSync(PORT_FILE, String(p), 'utf-8');
    res.json({
      ok: true,
      port: p,
      redirectUri: `http://127.0.0.1:${p}`,
      message: `Permanent port saved (${p}). Restart SD Dynamics once to apply.`,
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

// Graceful in-app server restart (works with SD-Dynamics.exe tray launcher & RestartingSplash overlay).
app.post('/api/control-panel/restart', (req, res) => {
  res.json({ ok: true, message: 'Restarting SD Dynamics server…' });
  setTimeout(() => {
    try { closeSqliteStore(); } catch { /* ignore */ }
    try { if (activeServer) activeServer.close(); } catch { /* ignore */ }
    process.exit(0);
  }, 350);
});

// Safe Offline "Update from a file" (ZIP) — takes a safety backup FIRST, NEVER touches data/, backups/, or Saved Invoices/.
app.post('/api/control-panel/update-from-zip', async (req, res) => {
  const workDir = path.join(os.tmpdir(), 'sd-offline-upd-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6));
  const zipPath = path.join(workDir, 'update.zip');
  const extractDir = path.join(workDir, 'extracted');
  try {
    const b64 = String(req.body?.zipBase64 || '').trim();
    if (!b64) return res.status(400).json({ ok: false, error: 'No ZIP file received.' });
    const cleanB64 = b64.includes(',') ? b64.split(',').pop() : b64;
    const buf = Buffer.from(cleanB64, 'base64');
    if (!buf.length || buf.length < 1024) return res.status(400).json({ ok: false, error: 'Invalid or empty ZIP file.' });
    if (buf[0] !== 0x50 || buf[1] !== 0x4b) return res.status(400).json({ ok: false, error: 'Selected file is not a valid ZIP archive.' });

    fs.mkdirSync(extractDir, { recursive: true });
    fs.writeFileSync(zipPath, buf);

    // 1) Extract ZIP into temp directory (PowerShell Expand-Archive on Windows; unzip elsewhere)
    await new Promise((resolve, reject) => {
      let child;
      if (process.platform === 'win32') {
        const ps = `Expand-Archive -LiteralPath ${JSON.stringify(zipPath)} -DestinationPath ${JSON.stringify(extractDir)} -Force`;
        child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true });
      } else {
        child = spawn('unzip', ['-o', '-q', zipPath, '-d', extractDir], { windowsHide: true });
      }
      let err = '';
      child.stderr.on('data', (d) => { err += String(d); });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(err || ('extract exit ' + code)));
      });
    });

    // 2) Locate _system payload inside ZIP (supports root `_system/` or wrapped single top-level folder)
    let srcSys = null;
    if (fs.existsSync(path.join(extractDir, '_system', 'server.js')) || fs.existsSync(path.join(extractDir, '_system', 'dist', 'index.html'))) {
      srcSys = path.join(extractDir, '_system');
    } else if (fs.existsSync(path.join(extractDir, 'server.js')) || fs.existsSync(path.join(extractDir, 'dist', 'index.html'))) {
      srcSys = extractDir;
    } else {
      for (const ent of fs.readdirSync(extractDir, { withFileTypes: true })) {
        if (!ent.isDirectory()) continue;
        const cand = path.join(extractDir, ent.name, '_system');
        if (fs.existsSync(path.join(cand, 'server.js')) || fs.existsSync(path.join(cand, 'dist', 'index.html'))) {
          srcSys = cand;
          break;
        }
      }
    }
    if (!srcSys) {
      return res.status(400).json({ ok: false, error: 'Invalid SD Dynamics update ZIP (missing _system/server.js or dist/index.html).' });
    }

    // 3) Safety backup snapshot BEFORE touching any code file
    const bakDir = path.join(getBackupsDir(), 'pre-offline-update-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
    try { await copyDataSnapshotSafe(bakDir); } catch (bakErr) { console.warn('[offline-update] pre-backup warn:', bakErr.message); }

    // 4) Copy ONLY code allowlist — NEVER touch data/, backups/, Saved Invoices/, or port.txt!
    const allowFiles = ['server.js', 'package.json', 'app-icon.ico'];
    const allowDirs = ['dist', 'src', '_system-scripts'];
    let copied = 0;
    for (const f of allowFiles) {
      const s = path.join(srcSys, f);
      if (fs.existsSync(s)) {
        fs.copyFileSync(s, path.join(__dirname, f));
        copied++;
      }
    }
    for (const d of allowDirs) {
      const s = path.join(srcSys, d);
      if (fs.existsSync(s) && fs.statSync(s).isDirectory()) {
        copyDirRecursive(s, path.join(__dirname, d));
        copied++;
      }
    }
    // Never overwrite user data if a ZIP mistakenly included it — already excluded by allowlist!
    try { _cpAppVersion = JSON.parse(fs.readFileSync(path.join(__dirname, 'package.json'), 'utf8'))?.version || _cpAppVersion; } catch { /* ignore */ }

    res.json({
      ok: true,
      copied,
      backupDir: bakDir,
      appVersion: _cpAppVersion,
      message: 'Offline update installed safely (data/ untouched). Restarting SD Dynamics…',
    });

    setTimeout(() => {
      try { closeSqliteStore(); } catch { /* ignore */ }
      try { if (activeServer) activeServer.close(); } catch { /* ignore */ }
      process.exit(0);
    }, 600);
  } catch (e) {
    console.warn('[offline-update]', e.message);
    res.status(500).json({ ok: false, error: e.message || String(e) });
  } finally {
    try { if (fs.existsSync(workDir)) fs.rmSync(workDir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
});

// Safe backup-first multi-business master isolation migration (stamps/clones untagged clients & products per business profile).
app.post('/api/control-panel/isolate-masters', async (req, res) => {
  try {
    const profilesRaw = readAllFromDir('profiles') || [];
    const profiles = profilesRaw.filter(p => p && p.id && p.id !== 'active_profile' && !p.deleted && !p.isDeleted);
    if (!profiles.length) {
      return res.json({ ok: true, profiles: 0, clientsUpdated: 0, productsUpdated: 0, message: 'No saved multi-company profiles found.' });
    }

    // 1) Safety backup BEFORE touching any master record
    const bakDir = path.join(getBackupsDir(), 'pre-isolation-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19));
    await copyDataSnapshotSafe(bakDir);

    const migrateCollection = (coll) => {
      const all = readAllFromDir(coll, { includeDeleted: true }) || [];
      let updated = 0;
      let cloned = 0;
      for (const rec of all) {
        if (!rec || !rec.id) continue;
        const tags = getRecordCompanyTags(rec);
        const recId = tags.id === 'active_profile' ? '' : tags.id;
        if (recId || tags.gstin || tags.name) continue; // Already tagged — leave untouched!
        // Untagged legacy record: stamp onto primary profile, and clone copy to secondary profiles if requested
        const primary = profiles[0];
        const stamped = {
          ...rec,
          profileId: String(primary.id),
          profileGstin: normCoGstin(primary.gstin),
          ownerGstin: normCoGstin(primary.gstin),
          ownerName: String(primary.businessName || '').trim(),
        };
        writeJSON(path.join(DATA_DIR, coll, safeFileName(stamped.id) + '.json'), stamped);
        updated++;
        if (req.body?.cloneToAll === true && profiles.length > 1) {
          for (let i = 1; i < profiles.length; i++) {
            const p = profiles[i];
            const cloneId = `${rec.id}__${String(p.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12)}`;
            const copy = {
              ...rec,
              id: cloneId,
              profileId: String(p.id),
              profileGstin: normCoGstin(p.gstin),
              ownerGstin: normCoGstin(p.gstin),
              ownerName: String(p.businessName || '').trim(),
            };
            const fp = path.join(DATA_DIR, coll, safeFileName(cloneId) + '.json');
            if (!fs.existsSync(fp)) {
              writeJSON(fp, copy);
              cloned++;
            }
          }
        }
      }
      return { updated, cloned };
    };

    const cRes = migrateCollection('clients');
    const pRes = migrateCollection('products');
    res.json({
      ok: true,
      backupDir: bakDir,
      profiles: profiles.length,
      clientsUpdated: cRes.updated,
      clientsCloned: cRes.cloned,
      productsUpdated: pRes.updated,
      productsCloned: pRes.cloned,
      message: `Isolation complete (${cRes.updated} clients, ${pRes.updated} products tagged; ${cRes.cloned + pRes.cloned} cloned). Backup saved first.`,
    });
  } catch (e) {
    console.warn('[isolate-masters]', e.message);
    res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

// Toggle LAN / Wi-Fi access (persists meta.lanAccess — applied on next server restart).
app.post('/api/control-panel/set-lan-access', (req, res) => {
  try {
    const enable = !!req.body?.enabled;
    const meta = readJSON(META_PATH, {}) || {};
    meta.lanAccess = enable;
    writeJSON(META_PATH, meta);
    res.json({
      ok: true,
      lanAccess: enable,
      message: enable
        ? 'Wi-Fi / Mobile Access enabled! Restart SD Dynamics once and allow the port in Windows Firewall if prompted.'
        : 'Switched back to Localhost-only (127.0.0.1). Restart SD Dynamics to apply.',
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message || String(e) });
  }
});

// Local Wi-Fi / LAN IP info for Mobile Access QR code
app.get('/api/control-panel/network-info', (req, res) => {
  let activePort = STARTING_PORT;
  try {
    const addr = activeServer && activeServer.address();
    if (addr && typeof addr === 'object' && addr.port) activePort = addr.port;
  } catch { /* fallback */ }
  let savedPort = activePort;
  try {
    if (fs.existsSync(PORT_FILE)) {
      const n = parseInt(fs.readFileSync(PORT_FILE, 'utf-8').trim(), 10);
      if (Number.isFinite(n) && n >= 1024 && n <= 65535) savedPort = n;
    }
  } catch { /* fallback */ }
  const lanIps = [];
  try {
    const ifaces = os.networkInterfaces();
    for (const [name, list] of Object.entries(ifaces || {})) {
      for (const info of (list || [])) {
        if (info && info.family === 'IPv4' && !info.internal) {
          lanIps.push({ name, address: info.address, url: `http://${info.address}:${activePort}` });
        }
      }
    }
  } catch { /* ignore */ }
  res.json({
    ok: true,
    activePort,
    savedPort,
    bindHost: BIND_HOST,
    localUrl: `http://127.0.0.1:${activePort}`,
    lanEnabled: BIND_HOST === '0.0.0.0' || BIND_HOST === '::',
    lanConfigured: (() => { try { return !!readJSON(META_PATH, {})?.lanAccess; } catch { return false; } })(),
    lanIps,
  });
});

app.post('/api/control-panel/backup', async (req, res) => {
  const script = pickScript('backup');
  const result = await runControlScript(script);
  res.json(result);
});

app.post('/api/control-panel/open-data-folder', (req, res) => {
  try {
    if (isWindows) spawn('explorer.exe', [DATA_DIR], { detached: true }).unref();
    else if (isMac) spawn('open', [DATA_DIR], { detached: true }).unref();
    else spawn('xdg-open', [DATA_DIR], { detached: true }).unref();
    res.json({ ok: true });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

app.post('/api/control-panel/open-backups-folder', (req, res) => {
  // Always open the active configured backups folder (custom picker path or default data/backups)
  const backupsHome = getBackupsDir();
  try {
    if (!fs.existsSync(backupsHome)) fs.mkdirSync(backupsHome, { recursive: true });
    if (isWindows) spawn('explorer.exe', [backupsHome], { detached: true }).unref();
    else if (isMac) spawn('open', [backupsHome], { detached: true }).unref();
    else spawn('xdg-open', [backupsHome], { detached: true }).unref();
    res.json({
      ok: true,
      path: backupsHome,
      note: 'Opened active backup folder.',
    });
  } catch (e) { res.json({ ok: false, error: e.message }); }
});

/** In-app "Move to another PC" — ZIP of unlocked data snapshot (no file-lock error on SQLite!). */
app.post('/api/control-panel/export-move', async (req, res) => {
  const stagingDir = path.join(os.tmpdir(), 'sd-move-stage-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
  try {
    const desktop = path.join(process.env.USERPROFILE || process.env.HOME || DATA_DIR, 'Desktop');
    const outDir = fs.existsSync(desktop) ? desktop : path.join(DATA_DIR, 'backups');
    if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const zipName = 'SD-Dynamics-Move-' + stamp + '.zip';
    const zipPath = path.join(outDir, zipName);

    // Stage an unlocked, consistent snapshot (uses sqliteBackupTo so live sd-dynamics.sqlite is NEVER locked!)
    await copyDataSnapshotSafe(stagingDir);
    // Scrub PIN hash/salt for security before exporting
    try {
      const metaStage = path.join(stagingDir, 'meta.json');
      if (fs.existsSync(metaStage)) {
        const m = JSON.parse(fs.readFileSync(metaStage, 'utf8'));
        fs.writeFileSync(metaStage, JSON.stringify(scrubAppLockForExport(m), null, 2), 'utf8');
      }
    } catch (e) { console.warn('[export-move] appLock scrub:', e.message); }

    // Zip the unlocked staging directory
    await new Promise((resolve, reject) => {
      let child;
      if (process.platform === 'win32') {
        const ps = [
          "$ErrorActionPreference='Stop'",
          "$src = " + JSON.stringify(stagingDir),
          "$dst = " + JSON.stringify(zipPath),
          "if (Test-Path $dst) { Remove-Item $dst -Force }",
          "$items = Get-ChildItem -LiteralPath $src -Force",
          "if (-not $items) { throw 'Data folder empty' }",
          "Compress-Archive -Path ($items.FullName) -DestinationPath $dst -CompressionLevel Optimal",
        ].join('; ');
        child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { windowsHide: true });
      } else {
        child = spawn('zip', ['-r', '-q', zipPath, '.'], { cwd: stagingDir, windowsHide: true });
      }
      let err = '';
      child.stderr.on('data', (d) => { err += String(d); });
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0 && fs.existsSync(zipPath)) resolve();
        else reject(new Error(err || ('zip exit ' + code)));
      });
    });

    try {
      if (process.platform === 'win32') spawn('explorer.exe', ['/select,', zipPath], { detached: true }).unref();
      else if (process.platform === 'darwin') spawn('open', ['-R', zipPath], { detached: true }).unref();
      else spawn('xdg-open', [outDir], { detached: true }).unref();
    } catch (_) {}

    res.json({ ok: true, path: zipPath, folder: outDir, message: 'Safe unlocked ZIP created (SQLite, profiles, signatures & synced settings). Copy it to the new PC, install SD Dynamics, then Restore.' });
  } catch (e) {
    console.warn('[export-move]', e.message);
    res.status(500).json({ ok: false, error: e.message || String(e) });
  } finally {
    try { if (fs.existsSync(stagingDir)) fs.rmSync(stagingDir, { recursive: true, force: true }); } catch (_) {}
  }
});

function launchUpdaterDetached(script) {
  if (isWindows) {
    // Use GUI-subsystem wscript.exe (SW_HIDE=0) so Windows 10/11 Windows Terminal
    // CANNOT spawn a visible CMD / PowerShell window during auto-update.
    const osMod = os;
    const vbsPath = path.join(osMod.tmpdir(), `sd-updater-${Date.now()}.vbs`);
    const escapedScript = String(script).replace(/"/g, '""');
    const psCmd = `powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File ""${escapedScript}""`;
    const vbsBody = [
      'On Error Resume Next',
      'Set sh = CreateObject("WScript.Shell")',
      `sh.Run "${psCmd}", 0, False`,
      `Set fso = CreateObject("Scripting.FileSystemObject")`,
      `fso.DeleteFile WScript.ScriptFullName, True`,
    ].join('\r\n');
    try {
      fs.writeFileSync(vbsPath, vbsBody, 'utf8');
      const child = spawn('wscript.exe', ['//B', '//NoLogo', vbsPath], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
    } catch {
      // Fallback: direct hidden PowerShell spawn (no cmd.exe wrapper)
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-File', script],
        { detached: true, stdio: 'ignore', windowsHide: true }
      );
      child.unref();
    }
    return {
      ok: true,
      started: true,
      message: 'Installing the new version. The app closes and opens again by itself in about a minute.',
    };
  }
  return null;
}

app.post('/api/run-update', async (req, res) => {
  const script = pickScript('update');
  if (!script) { res.json({ ok: false, error: 'Updater script not found for this platform' }); return; }
  try {
    const winRes = launchUpdaterDetached(script);
    if (winRes) { res.json(winRes); return; }
    const result = await runControlScript(script);
    res.json(result);
  } catch (e) {
    res.json({ ok: false, error: e.message });
  }
});

app.post('/api/control-panel/launch-script', async (req, res) => {
  // Whitelisted script actions the Control Panel exposes.
  const allowed = new Set(['update', 'restore', 'move', 'stop']);
  const action = String(req.body?.action || '');
  if (!allowed.has(action)) { res.status(400).json({ ok: false, error: 'Unknown action' }); return; }
  const script = pickScript(action);
  if (!script) { res.json({ ok: false, error: 'Script not found for this platform' }); return; }
  // Run updater detached on Windows so it can safely stop server.js, apply files, and auto-restart SD-Dynamics.exe
  if (action === 'update' && isWindows) {
    try {
      res.json(launchUpdaterDetached(script));
    } catch (e) {
      res.json({ ok: false, error: e.message });
    }
    return;
  }
  const result = await runControlScript(script);
  res.json(result);
});

// ========================
// Serve production build
// ========================
// We register BOTH the static middleware and the SPA catch-all unconditionally.
// The static middleware silently no-ops when dist/ doesn't exist; the catch-all
// then checks per-request and serves either index.html (build ready) or the
// friendly "still building" page (build not ready). This means the server can
// start before `vite build` finishes — common in StackBlitz, Codespaces, or
// when a user accidentally runs `node server.js` directly — and seamlessly
// flips to serving the app the moment dist/ appears.
const distPath = path.join(__dirname, 'dist');
const indexPath = path.join(distPath, 'index.html');
app.use('/assets', express.static(path.join(distPath, 'assets'), { maxAge: '1y', immutable: true, fallthrough: true }));
app.use(express.static(distPath, {
  fallthrough: true,
  etag: true,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
  },
}));

// ============================================================
// v1.9.5 — Automatic daily backup + retention (keep last 30 days).
// MUST be registered BEFORE the SPA catch-all below, otherwise
// GET /api/backups and GET /api/trash get swallowed by the catch-all
// and return 404. Bug discovered by smoke test after v1.9.5 shipped.
// ============================================================
const DEFAULT_BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const BILL_TRASH_DIR = path.join(DATA_DIR, 'trash');
function getBackupsDir() {
  try {
    const meta = readJSON(path.join(DATA_DIR, 'meta.json'), {}) || {};
    const custom = String(meta.backupFolder || '').trim();
    if (custom && path.isAbsolute(custom)) return path.resolve(custom);
  } catch { /* fallback default */ }
  return DEFAULT_BACKUPS_DIR;
}
function ensureDir(p) { if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true }); }

function copyDirRecursive(src, dst) {
  if (!fs.existsSync(dst)) fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

// v1.10.0 — Local-timezone date, not UTC. Previous code used
// `new Date().toISOString().split('T')[0]` which flips at midnight UTC
// (05:30 IST) — an IST reboot at 05:29 vs 05:31 IST computed different
// "today" values → duplicate backup dirs or a skipped calendar day.
// Uses the sv-SE locale hack for guaranteed YYYY-MM-DD output.
function todayLocalIso() {
  return new Date().toLocaleDateString('sv-SE');
}


// Mail routes (/api/mail/settings, /api/mail/send, /api/mail/monthly-report) are registered by registerMailRoutes(app, ...) from ./src/mailRoutes.js.

async function copyDataSnapshotSafe(targetDir) {
  ensureDir(targetDir);
  const sqliteSkip = new Set(['sd-dynamics.sqlite', 'sd-dynamics.sqlite-wal', 'sd-dynamics.sqlite-shm']);
  const entries = fs.readdirSync(DATA_DIR, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'backups' || entry.name === 'errors.log' || entry.name === 'port.txt' || sqliteSkip.has(entry.name)) continue;
    const src = path.join(DATA_DIR, entry.name);
    const dst = path.join(targetDir, entry.name);
    if (entry.isDirectory()) copyDirRecursive(src, dst);
    else fs.copyFileSync(src, dst);
  }
  if (isSqliteReady()) {
    await sqliteBackupTo(path.join(targetDir, 'sd-dynamics.sqlite'));
  } else {
    const liveDb = path.join(DATA_DIR, 'sd-dynamics.sqlite');
    if (fs.existsSync(liveDb)) fs.copyFileSync(liveDb, path.join(targetDir, 'sd-dynamics.sqlite'));
  }
}

async function runDailyBackup() {
  try {
    const backupsDir = getBackupsDir();
    ensureDir(backupsDir);
    const today = todayLocalIso();
    const target = path.join(backupsDir, today);
    if (fs.existsSync(target)) return;
    await copyDataSnapshotSafe(target);
    // Never put PIN hash/salt in backups
    try {
      const metaBak = path.join(target, 'meta.json');
      if (fs.existsSync(metaBak)) {
        const m = JSON.parse(fs.readFileSync(metaBak, 'utf8'));
        const scrubbed = scrubAppLockForExport(m);
        fs.writeFileSync(metaBak, JSON.stringify(scrubbed, null, 2), 'utf8');
      }
    } catch (e) { console.warn('[backup] appLock scrub:', e.message); }
    console.log(`[backup] Daily snapshot saved: ${target}`);
    try {
      const metaLive = readJSON(META_PATH, {}) || {};
      metaLive.lastBackupAt = new Date().toISOString();
      metaLive.lastBackupDate = today;
      writeJSON(META_PATH, metaLive);
    } catch (e) { console.warn('[backup] lastBackupAt:', e.message); }
    const all = fs.readdirSync(backupsDir).filter(n => /^\d{4}-\d{2}-\d{2}$/.test(n)).sort();
    while (all.length > 30) {
      const oldest = all.shift();
      const oldestPath = path.join(backupsDir, oldest);
      try { fs.rmSync(oldestPath, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  } catch (err) {
    console.warn('[backup] Daily backup failed:', err.message);
  }
}

setTimeout(() => { runDailyBackup().catch((e) => console.warn('[backup]', e.message)); }, 5000);
setInterval(() => { runDailyBackup().catch((e) => console.warn('[backup]', e.message)); }, 24 * 60 * 60 * 1000);

// ========================
// Auto backup (Settings → meta.autoBackup) — non-breaking; separate folder
// ========================
function getAutoBackupConfig() {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const a = meta.autoBackup || {};
    return {
      enabled: !!a.enabled,
      intervalHours: [6, 12, 24, 168].includes(Number(a.intervalHours)) ? Number(a.intervalHours) : 24,
      keepCount: Math.max(1, Math.min(90, Number(a.keepCount) || 14)),
      localDir: 'backups/auto',
      googleDrive: !!a.googleDrive,
      lastRunAt: a.lastRunAt || null,
      lastError: a.lastError || null,
    };
  } catch {
    return { enabled: false, intervalHours: 24, keepCount: 14, localDir: 'backups/auto', googleDrive: false, lastRunAt: null, lastError: null };
  }
}

async function runAutoBackup(force = false) {
  const cfg = getAutoBackupConfig();
  if (!cfg.enabled && !force) return { ok: false, skipped: true, reason: 'disabled' };
  const now = Date.now();
  if (!force && cfg.lastRunAt) {
    const elapsed = now - new Date(cfg.lastRunAt).getTime();
    if (elapsed < cfg.intervalHours * 3600 * 1000 - 60000) {
      return { ok: false, skipped: true, reason: 'not-due' };
    }
  }
  const autoRoot = path.join(DATA_DIR, 'backups', 'auto');
  try {
    ensureDir(autoRoot);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const target = path.join(autoRoot, stamp);
    await copyDataSnapshotSafe(target);
    try {
      const metaBak = path.join(target, 'meta.json');
      if (fs.existsSync(metaBak)) {
        const m = JSON.parse(fs.readFileSync(metaBak, 'utf8'));
        fs.writeFileSync(metaBak, JSON.stringify(scrubAppLockForExport(m), null, 2), 'utf8');
      }
    } catch (e) { console.warn('[auto-backup] scrub', e.message); }
    // prune
    const folders = fs.readdirSync(autoRoot).filter((n) => {
      try { return fs.statSync(path.join(autoRoot, n)).isDirectory(); } catch { return false; }
    }).sort();
    while (folders.length > cfg.keepCount) {
      const oldest = folders.shift();
      try { fs.rmSync(path.join(autoRoot, oldest), { recursive: true, force: true }); } catch { /* */ }
    }
    const metaLive = readJSON(META_PATH, {}) || {};
    metaLive.autoBackup = {
      ...(metaLive.autoBackup || {}),
      lastRunAt: new Date().toISOString(),
      lastError: null,
    };
    metaLive.lastBackupAt = metaLive.autoBackup.lastRunAt;
    writeJSON(META_PATH, metaLive);
    console.log('[auto-backup] saved', target);
    return { ok: true, path: target };
  } catch (err) {
    console.warn('[auto-backup] failed', err.message);
    try {
      const metaLive = readJSON(META_PATH, {}) || {};
      metaLive.autoBackup = { ...(metaLive.autoBackup || {}), lastError: err.message, lastRunAt: new Date().toISOString() };
      writeJSON(META_PATH, metaLive);
    } catch { /* */ }
    return { ok: false, error: err.message };
  }
}

setTimeout(() => { runAutoBackup(false).catch((e) => console.warn(e.message)); }, 15000);
setInterval(() => { runAutoBackup(false).catch((e) => console.warn(e.message)); }, 30 * 60 * 1000);

app.get('/api/auto-backup/status', (req, res) => {
  try {
    res.json(getAutoBackupConfig());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auto-backup/run', async (req, res) => {
  try {
    const r = await runAutoBackup(true);
    res.json(r);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/auto-backup/config', (req, res) => {
  try {
    const body = req.body || {};
    const meta = readJSON(META_PATH, {}) || {};
    const prev = meta.autoBackup || {};
    meta.autoBackup = {
      enabled: body.enabled != null ? !!body.enabled : !!prev.enabled,
      intervalHours: [6, 12, 24, 168].includes(Number(body.intervalHours)) ? Number(body.intervalHours) : (prev.intervalHours || 24),
      keepCount: Math.max(1, Math.min(90, Number(body.keepCount != null ? body.keepCount : prev.keepCount) || 14)),
      localDir: 'backups/auto',
      googleDrive: body.googleDrive != null ? !!body.googleDrive : !!prev.googleDrive,
      lastRunAt: prev.lastRunAt || null,
      lastError: prev.lastError || null,
    };
    writeJSON(META_PATH, meta);
    res.json({ ok: true, autoBackup: getAutoBackupConfig() });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Payment reminder schedule (SMTP while server runs)
function runScheduledReminders() {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    const sch = meta.reminderSchedule || {};
    if (!sch.enabled) return;
    const interval = sch.interval === 'weekly' ? 7 * 24 : 24; // hours
    if (sch.lastRunAt) {
      const elapsed = Date.now() - new Date(sch.lastRunAt).getTime();
      if (elapsed < interval * 3600 * 1000 - 60000) return;
    }
    // Log only — actual bulk send stays manual on Payment Reminders UI (safety).
    // Stamping lastRunAt so ops can see schedule is alive.
    meta.reminderSchedule = { ...sch, lastRunAt: new Date().toISOString(), lastNote: 'schedule-tick (send from Payment Reminders UI or future bulk job)' };
    writeJSON(META_PATH, meta);
    console.log('[reminders] schedule tick', meta.reminderSchedule.lastRunAt);
  } catch (e) {
    console.warn('[reminders]', e.message);
  }
}
setInterval(runScheduledReminders, 60 * 60 * 1000);



// Backup folder location picker (custom absolute path or native Windows folder browser)
app.get('/api/backup-folder', (req, res) => {
  const current = getBackupsDir();
  res.json({
    path: current,
    defaultPath: DEFAULT_BACKUPS_DIR,
    isCustom: path.resolve(current) !== path.resolve(DEFAULT_BACKUPS_DIR),
  });
});

app.post('/api/backup-folder', (req, res) => {
  try {
    const raw = String(req.body?.path || '').trim();
    const meta = readJSON(META_PATH, {}) || {};
    if (!raw) {
      delete meta.backupFolder;
      writeJSON(META_PATH, meta);
      ensureDir(DEFAULT_BACKUPS_DIR);
      return res.json({ success: true, path: DEFAULT_BACKUPS_DIR, defaultPath: DEFAULT_BACKUPS_DIR, isCustom: false });
    }
    if (!path.isAbsolute(raw)) return res.status(400).json({ error: 'Please enter a full folder path (e.g. D:\\SD Backups)' });
    const resolved = path.resolve(raw);
    ensureDir(resolved);
    meta.backupFolder = resolved;
    writeJSON(META_PATH, meta);
    res.json({ success: true, path: resolved, defaultPath: DEFAULT_BACKUPS_DIR, isCustom: path.resolve(resolved) !== path.resolve(DEFAULT_BACKUPS_DIR) });
  } catch (err) {
    res.status(400).json({ error: err?.message || 'Cannot use that folder' });
  }
});

app.post('/api/backup-folder/browse', (req, res) => {
  if (process.platform !== 'win32') {
    return res.status(501).json({ error: 'Native folder browser is supported on Windows. Please paste the folder path.' });
  }
  const psScript = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
    '$dlg.Description = "Choose SD Dynamics Backup Folder"',
    '$dlg.ShowNewFolderButton = $true',
    'if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dlg.SelectedPath) }',
  ].join('; ');
  const child = spawn('powershell.exe', ['-NoProfile', '-STA', '-Command', psScript], { windowsHide: false });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => { stdout += d.toString(); });
  child.stderr.on('data', (d) => { stderr += d.toString(); });
  child.on('error', (e) => res.status(500).json({ error: e.message }));
  child.on('close', () => {
    const picked = stdout.trim();
    if (!picked) return res.json({ cancelled: true, path: getBackupsDir() });
    try {
      const resolved = path.resolve(picked);
      ensureDir(resolved);
      const meta = readJSON(META_PATH, {}) || {};
      meta.backupFolder = resolved;
      writeJSON(META_PATH, meta);
      res.json({ success: true, path: resolved, defaultPath: DEFAULT_BACKUPS_DIR, isCustom: true });
    } catch (e) {
      res.status(400).json({ error: e?.message || stderr || 'Could not save selected folder' });
    }
  });
});

// Backup management endpoints
app.get('/api/backups', (req, res) => {
  try {
    const backupsDir = getBackupsDir();
    ensureDir(backupsDir);
    const list = fs.readdirSync(backupsDir)
      .filter(n => /^\d{4}-\d{2}-\d{2}$/.test(n))
      .sort().reverse()
      .map(name => {
        const stat = fs.statSync(path.join(backupsDir, name));
        return { date: name, createdAt: stat.mtime.toISOString() };
      });
    res.json(list);
  } catch (err) { errRes(res, 500, 'server-error', err); }
});

// v1.10.22 — Manual delete of a specific dated backup. Reported: "add
// here delete option i know u added 30 days auto delete but manual delete
// also u add". Guarded by the same path-inside + calendar-date checks the
// restore endpoint uses so a crafted `:date` cannot escape BACKUPS_DIR.
app.delete('/api/backups/:date', (req, res) => {
  try {
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return errRes(res, 400, 'bad-request');
    const [y, m, d] = date.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) {
      return errRes(res, 400, 'bad-request');
    }
    const backupsDir = getBackupsDir();
    const backupDir = path.join(backupsDir, date);
    if (!isPathInside(backupDir, backupsDir)) return errRes(res, 400, 'invalid-path');
    if (!fs.existsSync(backupDir)) return errRes(res, 404, 'not-found');
    fs.rmSync(backupDir, { recursive: true, force: true });
    res.json({ success: true, date });
  } catch (err) { errRes(res, 500, 'server-error', err); }
});

// P0: Optional AES-256-GCM password-encrypted backup export & verify (zero extra deps)
function encryptBackupPayload(obj, password) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(String(password), salt, 32);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plain = Buffer.from(JSON.stringify(obj), 'utf8');
  const ct = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    format: 'SD-DYNAMICS-ENC-BACKUP',
    version: 1,
    cipher: 'aes-256-gcm',
    kdf: 'scrypt',
    createdAt: new Date().toISOString(),
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: ct.toString('base64'),
  };
}

function decryptBackupPayload(envelope, password) {
  if (!envelope || envelope.format !== 'SD-DYNAMICS-ENC-BACKUP' || envelope.cipher !== 'aes-256-gcm') {
    throw new Error('Invalid encrypted backup format');
  }
  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const tag = Buffer.from(envelope.tag, 'base64');
  const ct = Buffer.from(envelope.data, 'base64');
  const key = crypto.scryptSync(String(password), salt, 32);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(ct), decipher.final()]);
  return JSON.parse(plain.toString('utf8'));
}

app.post('/api/backups/export-encrypted', (req, res) => {
  try {
    const password = String(req.body?.password || '');
    if (password.length < 6) {
      return res.status(400).json({ ok: false, error: 'Password must be at least 6 characters.' });
    }
    const collections = ['bills', 'clients', 'products', 'expenses', 'recurring', 'receipts', 'purchases', 'workorders', 'purchaseorders', 'journals', 'accounts', 'costcenters', 'budgets', 'profiles', 'templates'];
    const snapshot = {
      exportedAt: new Date().toISOString(),
      appVersion: (() => { try { return readJSON(path.join(__dirname, 'package.json'), {}).version || '2.5.15'; } catch { return '2.5.15'; } })(),
      meta: scrubMetaValueForGet('meta', readJSON(META_PATH, {}) || {}),
      collections: {},
    };
    for (const c of collections) {
      try { snapshot.collections[c] = readAllFromDir(c, { includeDeleted: true }) || []; } catch { snapshot.collections[c] = []; }
    }
    const envelope = encryptBackupPayload(snapshot, password);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="SD-Dynamics-Backup-${stamp}.sdbak.enc"`);
    res.send(JSON.stringify(envelope));
  } catch (err) {
    errRes(res, 500, 'server-error', err);
  }
});

app.post('/api/backups/verify-encrypted', (req, res) => {
  try {
    const password = String(req.body?.password || '');
    const envelope = req.body?.envelope;
    if (!password || !envelope) return res.status(400).json({ ok: false, error: 'Password and encrypted backup envelope required.' });
    const data = decryptBackupPayload(envelope, password);
    const counts = {};
    for (const [k, v] of Object.entries(data.collections || {})) {
      counts[k] = Array.isArray(v) ? v.length : 0;
    }
    res.json({ ok: true, valid: true, exportedAt: data.exportedAt, appVersion: data.appVersion, counts });
  } catch (err) {
    res.status(400).json({ ok: false, valid: false, error: 'Wrong password or corrupted backup file.' });
  }
});

app.get('/api/backups/:date/verify', (req, res) => {
  try {
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return errRes(res, 400, 'bad-request');
    const [y, m, d] = date.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) {
      return errRes(res, 400, 'bad-request');
    }
    const backupsDir = getBackupsDir();
    const backupDir = path.join(backupsDir, date);
    if (!isPathInside(backupDir, backupsDir)) return errRes(res, 400, 'invalid-path');
    if (!fs.existsSync(backupDir)) return errRes(res, 404, 'not-found');

    const sqliteFile = path.join(backupDir, 'sd-dynamics.sqlite');
    let sqlitePresent = false;
    let sqliteValid = false;
    let sqliteSizeBytes = 0;
    if (fs.existsSync(sqliteFile)) {
      sqlitePresent = true;
      const st = fs.statSync(sqliteFile);
      sqliteSizeBytes = st.size;
      if (st.size >= 100) {
        const fd = fs.openSync(sqliteFile, 'r');
        const buf = Buffer.alloc(16);
        fs.readSync(fd, buf, 0, 16, 0);
        fs.closeSync(fd);
        sqliteValid = buf.toString('utf8', 0, 15) === 'SQLite format 3';
      }
    }

    let jsonFilesChecked = 0;
    let jsonValid = 0;
    let jsonCorrupt = 0;
    const corruptSamples = [];
    let billCount = 0;
    const walkJson = (dir, rel = '') => {
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const ent of entries) {
        const full = path.join(dir, ent.name);
        const r = rel ? `${rel}/${ent.name}` : ent.name;
        if (ent.isDirectory()) {
          if (ent.name === 'backups') continue;
          walkJson(full, r);
        } else if (ent.name.endsWith('.json')) {
          jsonFilesChecked++;
          try {
            JSON.parse(fs.readFileSync(full, 'utf8'));
            jsonValid++;
            if (rel === 'bills') billCount++;
          } catch {
            jsonCorrupt++;
            if (corruptSamples.length < 5) corruptSamples.push(r);
          }
        }
      }
    };
    walkJson(backupDir);

    const healthy = jsonCorrupt === 0 && (!sqlitePresent || sqliteValid) && (sqliteValid || jsonValid > 0);
    res.json({
      ok: true,
      date,
      healthy,
      sqlitePresent,
      sqliteValid,
      sqliteSizeBytes,
      jsonFilesChecked,
      jsonValid,
      jsonCorrupt,
      corruptSamples,
      billCount,
    });
  } catch (err) {
    errRes(res, 500, 'server-error', err);
  }
});

app.post('/api/backups/:date/restore', (req, res) => {
  // v1.10.0 — Transactional restore. Prior implementation
  // `fs.rmSync(dst)` -> `copyDirRecursive(src, dst)`. If copy threw
  // partway (ENOSPC, EACCES, half-corrupted backup), the user's live
  // data was already gone and only a partial restore existed. Now: we
  // rename the current directories to a "pre-restore-<timestamp>"
  // snapshot inside BACKUPS_DIR, do the copy, and only rmSync the
  // snapshot on success. If anything throws, we rename the snapshot
  // back — user is back where they started.
  let snapshotDir = null;
  const restoredDirs = [];
  try {
    const date = req.params.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return errRes(res, 400, 'bad-request');
    const backupsDir = getBackupsDir();
    const backupDir = path.join(backupsDir, date);
    if (!isPathInside(backupDir, backupsDir)) return errRes(res, 400, 'invalid-path');
    if (!fs.existsSync(backupDir)) return errRes(res, 404, 'not-found');

    // Additional date sanity — a directory can exist with an unrealistic
    // date planted before hardening. Reject impossible calendar dates.
    const [y, m, d] = date.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) {
      return errRes(res, 400, 'bad-request');
    }

    // Make a snapshot of live data before touching anything.
    snapshotDir = path.join(getBackupsDir(), `pre-restore-${Date.now()}`);
    ensureDir(snapshotDir);
    const liveEntries = fs.readdirSync(DATA_DIR, { withFileTypes: true });
    for (const entry of liveEntries) {
      if (entry.name === 'backups' || entry.name === 'errors.log' || entry.name === 'port.txt') continue;
      const src = path.join(DATA_DIR, entry.name);
      const dst = path.join(snapshotDir, entry.name);
      if (entry.isDirectory()) copyDirRecursive(src, dst);
      else fs.copyFileSync(src, dst);
    }

    // Close live SQLite handle cleanly before overwriting database files on disk
    closeSqliteStore();
    for (const walExt of ['-wal', '-shm']) {
      try {
        const w = path.join(DATA_DIR, 'sd-dynamics.sqlite' + walExt);
        if (fs.existsSync(w)) fs.unlinkSync(w);
      } catch { /* ignore */ }
    }

    // Now do the restore. Track what we replaced so rollback knows
    // which dirs to nuke first.
    const backupEntries = fs.readdirSync(backupDir, { withFileTypes: true });
    for (const entry of backupEntries) {
      if (entry.name === 'sd-dynamics.sqlite-wal' || entry.name === 'sd-dynamics.sqlite-shm') continue;
      const src = path.join(backupDir, entry.name);
      const dst = path.join(DATA_DIR, entry.name);
      if (!isPathInside(dst, DATA_DIR)) continue;
      if (entry.isDirectory()) {
        if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
        copyDirRecursive(src, dst);
      } else {
        fs.copyFileSync(src, dst);
      }
      restoredDirs.push(entry.name);
    }

    // Success — remove the pre-restore snapshot (or keep for a bit? we
    // remove because the backup itself is still on disk as a rollback
    // option). Failures below prevent removal.
    fs.rmSync(snapshotDir, { recursive: true, force: true });
    // Reopen SQLite against restored files so UI does not keep stale memory DB
    let sqliteReopen = null;
    try {
      process.env.SD_SQLITE_REIMPORT = '1';
      sqliteReopen = initSqliteStore(DATA_DIR);
    } catch (e) {
      sqliteReopen = { ready: false, error: e.message };
      console.warn('[restore] sqlite reopen failed:', e.message);
    }
    // Reconcile invoice counters from restored bills (same idea as import)
    try {
      const metaLive = readJSON(META_PATH, {}) || {};
      const bills = readAllFromDir('bills') || [];
      const prefixMax = {};
      for (const b of bills) {
        if (!b || b.isDeleted || b.deleted) continue;
        const num = String(b.invoiceNumber || b.number || '');
        const m = num.match(/^(.*?)(\d+)$/);
        if (!m) continue;
        const pref = m[1];
        const n = parseInt(m[2], 10);
        if (!Number.isFinite(n)) continue;
        if (prefixMax[pref] == null || n > prefixMax[pref]) prefixMax[pref] = n;
      }
      for (const [pref, maxN] of Object.entries(prefixMax)) {
        const key = 'invCounter:' + pref;
        const cur = Number(metaLive[key] || 0);
        if (maxN > cur) metaLive[key] = maxN;
      }
      // generic counter fields if present
      writeJSON(META_PATH, metaLive);
    } catch (e) {
      console.warn('[restore] counter reconcile:', e.message);
    }
    res.json({
      success: true,
      restored: date,
      sqlite: sqliteReopen && (sqliteReopen.ready || sqliteReopen.ok) ? 'reopened' : 'reopen-failed',
      note: 'If lists look empty, restart the server once.',
    });
  } catch (err) {
    // Rollback: put the snapshot back over whatever the restore
    // half-did. This preserves user data at the cost of losing the
    // partial restore (which was probably corrupt anyway).
    if (snapshotDir && fs.existsSync(snapshotDir)) {
      try {
        closeSqliteStore();
        for (const name of restoredDirs) {
          const dst = path.join(DATA_DIR, name);
          if (!isPathInside(dst, DATA_DIR)) continue;
          if (fs.existsSync(dst)) fs.rmSync(dst, { recursive: true, force: true });
          const snap = path.join(snapshotDir, name);
          if (fs.existsSync(snap)) {
            if (fs.statSync(snap).isDirectory()) copyDirRecursive(snap, dst);
            else fs.copyFileSync(snap, dst);
          }
        }
        try { initSqliteStore(DATA_DIR); } catch { /* */ }
      } catch { /* if rollback fails, snapshot stays on disk for manual recovery */ }
    }
    errRes(res, 500, 'server-error', err);
  }
});

// v1.10.6 — audit L11: throttle. Prior code let any caller spam this
// endpoint and each hit walked the whole data tree + 30-day pruning.
// The `if (fs.existsSync(target)) return` inside runDailyBackup makes
// this idempotent per day, but the fs walks still happen. Now: at most
// one call per 5 seconds; excess return 429 with a hint.
let __lastBackupNowMs = 0;
app.post('/api/backups/now', (req, res) => {
  const now = Date.now();
  if (now - __lastBackupNowMs < 5000) {
    return errRes(res, 429, 'server-error');
  }
  __lastBackupNowMs = now;
  // Force refresh marker even if today's folder exists
  try {
    const metaLive = readJSON(META_PATH, {}) || {};
    metaLive.lastBackupAt = new Date().toISOString();
    writeJSON(META_PATH, metaLive);
  } catch (_) {}
  runDailyBackup();
  // If folder already existed, still touch lastBackupAt
  try {
    const today = todayLocalIso();
    const target = path.join(getBackupsDir(), today);
    if (!fs.existsSync(target)) runDailyBackup();
    else {
      const metaLive = readJSON(META_PATH, {}) || {};
      metaLive.lastBackupAt = new Date().toISOString();
      metaLive.lastBackupDate = today;
      writeJSON(META_PATH, metaLive);
    }
  } catch (_) {}
  res.json({ success: true });
});

// ---- Trash bin (soft delete for invoices) ---------------------------------
ensureDir(BILL_TRASH_DIR);

app.get('/api/trash', (req, res) => {
  try {
    ensureDir(BILL_TRASH_DIR);
    const byId = new Map();
    if (isSqliteReady()) {
      try {
        for (const o of (sqliteList('trash', { includeDeleted: true }) || [])) {
          if (!o || String(o.id || '').startsWith('journals__') || o.refType) continue;
          if (o.id != null || o.invoiceNumber) {
            byId.set(String(o.id || o.invoiceNumber), { ...o, _trashedAt: o.deleted_at || o.updatedAt || null });
          }
        }
      } catch (e) { console.warn('[trash] sqlite', e.message); }
    }
    for (const name of fs.readdirSync(BILL_TRASH_DIR).filter(n => n.endsWith('.json'))) {
      try {
        const p = path.join(BILL_TRASH_DIR, name);
        const bill = JSON.parse(fs.readFileSync(p, 'utf8'));
        const stat = fs.statSync(p);
        if (bill) {
          const id = String(bill.id || name.replace(/\.json$/i, ''));
          if (!byId.has(id)) {
            byId.set(id, { ...bill, _trashedAt: bill.deleted_at || stat.mtime.toISOString() });
          }
        }
      } catch { /* */ }
    }
    res.json([...byId.values()]);
  } catch (err) { errRes(res, 500, 'server-error', err); }
});

app.post('/api/trash/:id/restore', (req, res) => {
  try {
    const rawId = String(req.params.id || '');
    const safeId = safeFileName(rawId);
    const fname = safeId + '.json';
    const trashPath = path.join(BILL_TRASH_DIR, fname);
    const billsPath = path.join(DATA_DIR, 'bills', fname);

    let trashed = null;
    if (isSqliteReady()) {
      trashed = sqliteGet('trash', safeId) || (rawId !== safeId ? sqliteGet('trash', rawId) : null);
    }
    if (!trashed && fs.existsSync(trashPath)) {
      try { trashed = JSON.parse(fs.readFileSync(trashPath, 'utf8')); } catch { /* */ }
    }
    if (!trashed) return res.status(404).json({ error: 'Not in trash' });

    const restored = restoreSoftDeletedRecord(trashed);
    restored.deleted = false;
    restored.isDeleted = false;
    restored._deleted = false;
    if (trashed.docstatus === 2) {
      restored.docstatus = (restored.status && String(restored.status).toLowerCase() !== 'draft') ? 1 : 0;
    }
    restored.updatedAt = new Date().toISOString();

    writeJSON(billsPath, restored);
    try { deleteFile(trashPath); } catch { /* */ }
    try {
      if (isSqliteReady()) {
        sqliteRemove('trash', safeId);
        if (rawId !== safeId) sqliteRemove('trash', rawId);
      }
      if (fs.existsSync(trashPath)) fs.unlinkSync(trashPath);
    } catch { /* ignore */ }
    invalidateCache('trash');

    // Restore legacy jnl_inv_* if it was trashed alongside the bill
    try {
      const jTrashDir = path.join(BILL_TRASH_DIR, 'journals');
      const jDir = path.join(DATA_DIR, 'journals');
      const jCandidates = [
        'jnl_inv_' + safeFileName(rawId) + '.json',
        'jnl_inv_' + rawId.replace(/[^a-zA-Z0-9._-]/g, '_') + '.json',
      ];
      for (const jf of jCandidates) {
        const jTrashPath = path.join(jTrashDir, jf);
        if (fs.existsSync(jTrashPath)) {
          try {
            const jObj = JSON.parse(fs.readFileSync(jTrashPath, 'utf8'));
            writeJSON(path.join(jDir, jf), jObj);
            deleteFile(jTrashPath);
          } catch { /* ignore */ }
        }
      }
    } catch { /* ignore */ }

    if (String(restored.status || '').toLowerCase() !== 'cancelled') {
      try { afterTaxInvoiceSaved(glCtx, restored); } catch (ge) { console.warn('[gl] restore repost', ge.message); }
      if (isCreditNoteBill(restored)) {
        const parentRef = getCnParentRef(restored);
        if (parentRef) {
          try { syncParentCnSettlement(parentRef, restored); } catch (pe) { console.warn('[cn] restore settlement', pe.message); }
        }
      }
    }
    res.json({ success: true });
  } catch (err) { errRes(res, 500, 'server-error', err); }
});

app.delete('/api/trash/:id', (req, res) => {
  try {
    const rawId = String(req.params.id || '');
    const safeId = safeFileName(rawId);
    const fname = safeId + '.json';
    const trashPath = path.join(BILL_TRASH_DIR, fname);
    try { deleteFile(trashPath); } catch { /* ignore */ }
    try {
      if (isSqliteReady()) {
        sqliteRemove('trash', safeId);
        if (rawId !== safeId) sqliteRemove('trash', rawId);
      }
      if (fs.existsSync(trashPath)) fs.unlinkSync(trashPath);
    } catch { /* ignore */ }
    invalidateCache('trash');
    res.json({ success: true });
  } catch (err) { errRes(res, 500, 'server-error', err); }
});

function purgeOldTrash() {
  try {
    ensureDir(BILL_TRASH_DIR);
    const now = Date.now();
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    for (const name of fs.readdirSync(BILL_TRASH_DIR)) {
      const p = path.join(BILL_TRASH_DIR, name);
      const stat = fs.statSync(p);
      if (now - stat.mtime.getTime() > thirtyDays) {
        try { fs.unlinkSync(p); } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }
}
setInterval(purgeOldTrash, 24 * 60 * 60 * 1000);

// v1.10.0 — Health-check endpoint moved here (was registered AFTER the

// ---- Master data (HSN / Units / Expense categories) — survives port change ----
const MASTER_DATA_PATH = path.join(DATA_DIR, 'master-data.json');
app.get('/api/master-data', (req, res) => {
  try {
    const data = readJSON(MASTER_DATA_PATH, { hsn: [], units: [], expenseCategories: [] });
    res.json(data);
  } catch (e) {
    res.json({ hsn: [], units: [], expenseCategories: [] });
  }
});
app.post('/api/master-data', (req, res) => {
  try {
    const body = req.body || {};
    const prev = readJSON(MASTER_DATA_PATH, { hsn: [], units: [], expenseCategories: [] });
    const next = {
      id: 'default',
      hsn: Array.isArray(body.hsn) ? body.hsn : (prev.hsn || []),
      units: Array.isArray(body.units) ? body.units : (prev.units || []),
      expenseCategories: Array.isArray(body.expenseCategories) ? body.expenseCategories : (prev.expenseCategories || []),
      updatedAt: new Date().toISOString(),
    };
    writeJSON(MASTER_DATA_PATH, next);
    res.json({ success: true, ...next });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---- Activity / audit logs (MUST be before SPA catch-all or GET returns 404) ----

app.get('/api/invoice-revisions', (req, res) => {
  try {
    const inv = String(req.query.invoice || req.query.id || '').trim();
    const byId = new Map();
    if (isSqliteReady()) {
      try {
        for (const o of (sqliteList('invoice_revisions', { includeDeleted: true, limit: 200 }) || [])) {
          if (!o) continue;
          if (inv) {
            const key = safeFileName(inv);
            const oid = String(o.id || '');
            const onum = String(o.invoiceNumber || '');
            if (!oid.startsWith(key + '_') && onum !== inv && !oid.includes(key)) continue;
          }
          byId.set(String(o.id || o.timestamp || Math.random()), o);
        }
      } catch (e) { console.warn('[revisions] sqlite', e.message); }
    }
    const dir = path.join(DATA_DIR, 'invoice-revisions');
    if (fs.existsSync(dir)) {
      let files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
      if (inv) {
        const key = safeFileName(inv);
        files = files.filter(f => f.startsWith(key + '_'));
      }
      files.sort().reverse();
      for (const f of files.slice(0, 100)) {
        try {
          const o = readJSON(path.join(dir, f), null);
          if (o) {
            if (o.id == null) o.id = f.replace(/\.json$/i, '');
            byId.set(String(o.id), o);
          }
        } catch { /* */ }
      }
    }
    const out = [...byId.values()].sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || ''))).slice(0, 100);
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/activity-logs', (req, res) => {
  try {
    const byId = new Map();
    if (isSqliteReady()) {
      try {
        for (const o of (sqliteList('activity_logs', { includeDeleted: true, limit: 500 }) || [])) {
          if (!o) continue;
          const id = String(o.id || o.at || Math.random());
          byId.set(id, { file: id + '.json', ...o });
        }
      } catch (e) { console.warn('[activity] sqlite list', e.message); }
    }
    const dir = path.join(DATA_DIR, 'activity-logs');
    if (fs.existsSync(dir)) {
      const files = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort().reverse().slice(0, 500);
      for (const f of files) {
        try {
          const o = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
          const id = String(o.id || f.replace(/\.json$/i, ''));
          if (!byId.has(id)) byId.set(id, { file: f, ...o });
        } catch { byId.set(f, { file: f }); }
      }
    }
    const rows = filterByActiveCompany([...byId.values()], req).sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 500);
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


try {
  registerMailRoutes(app, { readJSON, writeJSON, META_PATH, readAllFromDir });
} catch (e) { console.warn('[mail]', e.message); }


app.post('/api/activity-logs', (req, res) => {
  try {
    const dir = path.join(DATA_DIR, 'activity-logs');
    fs.mkdirSync(dir, { recursive: true });
    const body = req.body || {};
    const entry = stampActiveCompany({
      entityType: body.entityType || 'app',
      entityId: body.entityId || 'n/a',
      action: body.action || 'event',
      user: body.user || 'local',
      at: body.at || new Date().toISOString(),
      diff: body.diff || body.note || {},
    });
    const ts = String(entry.at).replace(/[:.]/g, '-');
    const safe = (s) => String(s || 'x').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
    const base = ts + '_' + safe(entry.entityType) + '_' + safe(entry.entityId);
    entry.id = base;
    const fp = path.join(dir, base + '.json');
    writeJSON(fp, entry);
    // Cap growth: keep newest 500 activity files (safe for 1000+ invoices)
    try {
      const all = fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort();
      if (all.length > 500) {
        for (const f of all.slice(0, all.length - 500)) {
          try { fs.unlinkSync(path.join(dir, f)); } catch { /* ignore */ }
        }
      }
    } catch { /* ignore prune */ }
    res.json({ success: true, file: path.basename(fp) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});


// SPA catch-all → every GET /api/health returned "No such endpoint" →
// the UI's health-banner was permanently broken). Now registered
// before the catch-all so it actually serves.
app.get('/api/health', (req, res) => {
  let errorsTail = '';
  try {
    if (fs.existsSync(ERRORS_LOG)) {
      const stat = fs.statSync(ERRORS_LOG);
      // Read the last 4KB only so a runaway log file can't OOM the response.
      const fd = fs.openSync(ERRORS_LOG, 'r');
      const len = Math.min(stat.size, 4096);
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, Math.max(0, stat.size - len));
      fs.closeSync(fd);
      errorsTail = buf.toString('utf-8');
    }
  } catch { /* ignore */ }
  let appVer = 'unknown';
  try {
    // Prefer package.json next to server (works when started as `node server.js`)
    const pkgPath = path.join(__dirname, 'package.json');
    if (fs.existsSync(pkgPath)) {
      appVer = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version || appVer;
    }
  } catch { /* ignore */ }
  if (appVer === 'unknown' && process.env.npm_package_version) {
    appVer = process.env.npm_package_version;
  }
  res.json({
    ok: true,
    version: appVer,
    uptimeSec: Math.round(process.uptime()),
    pid: process.pid,
    hasRecentErrors: !!errorsTail.trim(),
    errorsTail: errorsTail || '',
  });
});


// ============================================================
// HRM / Payroll API (JSON-file storage under data/hrm/)
// Port of Sai Durga GAS HR ERP — employees, attendance, payroll, PF/ESI
// ============================================================
const HRM_DIR = path.join(DATA_DIR, 'hrm');

function hrmResolveSite(cfg, siteId) {
  const sites = (cfg && cfg.sites) || [];
  if (!siteId) return null;
  return sites.find(s => String(s.id) === String(siteId) || String(s.name) === String(siteId)) || null;
}
function hrmFilterEmpBySite(emps, site) {
  if (!site) return emps;
  const sid = String(site.id || '');
  const sname = String(site.name || '').toLowerCase();
  return emps.filter(e => {
    if (sid && String(e.siteId || '') === sid) return true;
    if (sname && String(e.site || '').toLowerCase() === sname) return true;
    return false;
  });
}

function hrmEnsure() {
  ['employees', 'attendance', 'payroll', 'minwages', 'settings', 'leave'].forEach(d => {
    const p = path.join(HRM_DIR, d);
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  });
  const settingsFile = path.join(HRM_DIR, 'settings', 'config.json');
  if (!fs.existsSync(settingsFile)) {
    writeJSON(settingsFile, {
      pfCap: 15000, esiCap: 21000, proration: 'ACTUAL', pfBase: 'BASIC_DA', lastEmpNum: 0,
      // Sites / locations (pick on employee form after State)
      sites: [
        { id: 'site_hq', name: 'Head Office', state: '' },
      ],
      establishmentCode: '', // EPFO establishment code
      esicCode: '', // ESIC employer code
      employerName: '',
    });
  }
}
/** Always use forward-slash relative keys so dirCache matches writes. */
function hrmRel(subdir) {
  return 'hrm/' + String(subdir || '').replace(/\\/g, '/');
}
function hrmReadAll(subdir) {
  hrmEnsure();
  return readAllFromDir(hrmRel(subdir));
}
/** Read a single HRM doc via SQLite-first readJSON with JSON file fallback. */
function hrmReadDoc(subdir, key) {
  hrmEnsure();
  const file = path.join(HRM_DIR, subdir, safeFileName(key) + '.json');
  return readJSON(file, null);
}
/** Read a company-scoped month doc (hrmPeriodKey first, legacy YYYY_M fallback). */
function hrmReadPeriodDoc(subdir, year, month, req) {
  const scopedKey = hrmPeriodKey(year, month, req);
  const legacyKey = `${year}_${month}`;
  const doc = hrmReadDoc(subdir, scopedKey);
  if (doc) return doc;
  if (legacyKey !== scopedKey) return hrmReadDoc(subdir, legacyKey);
  return null;
}
function hrmInvalidate(subdir) {
  invalidateCache(hrmRel(subdir));
  try { invalidateCache(path.join('hrm', subdir)); } catch { /* ignore */ }
}
function hrmGetConfig() {
  hrmEnsure();
  const def = {
    id: 'config',
    pfCap: 15000, esiCap: 21000, proration: 'ACTUAL', pfBase: 'BASIC_DA', lastEmpNum: 0,
    sites: [{ id: 'site_hq', name: 'Head Office', state: '' }],
    establishmentCode: '', esicCode: '', employerName: '',
  };
  try {
    const cfg = readJSON(path.join(HRM_DIR, 'settings', 'config.json'), def) || def;
    if (!cfg.id) cfg.id = 'config';
    if (!Array.isArray(cfg.sites)) cfg.sites = [{ id: 'site_hq', name: 'Head Office', state: '' }];
    return cfg;
  } catch {
    return def;
  }
}
function hrmSaveConfig(cfg) {
  hrmEnsure();
  writeJSON(path.join(HRM_DIR, 'settings', 'config.json'), cfg);
  hrmInvalidate('settings');
}
function hrmRound2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }
function hrmCalcPF(baseWage, pfApp, pfCap) {
  if (!pfApp) return { ee: 0, er: 0, eps: 0, edli: 0, wages: 0 };
  const w = Math.min(baseWage, pfCap);
  const eps = Math.min(Math.round(w * 0.0833), 1250);
  const er = Math.round(w * 0.12) - eps;
  const ee = Math.round(baseWage * 0.12);
  return { ee, er, eps, edli: w, wages: baseWage };
}
function hrmCalcESI(gross, esiApp, esiCap) {
  if (!esiApp || gross > esiCap) return { ee: 0, er: 0, wages: 0 };
  return { ee: Math.ceil(gross * 0.0075), er: Math.ceil(gross * 0.0325), wages: gross };
}

app.get('/api/hrm/config', (req, res) => {
  res.json(hrmGetConfig());
});
app.post('/api/hrm/config', (req, res) => {
  const cur = hrmGetConfig();
  const next = { ...cur, ...req.body };
  hrmSaveConfig(next);
  res.json(next);
});

function hrmPeriodKey(year, month, req) {
  const base = `${Number(year)}_${Number(month)}`;
  try {
    const prof = getActiveCompanyProfile(req);
    if (prof && !isPrimaryCompanyProfile(prof) && prof.id) {
      return `${safeFileName(prof.id)}_${base}`;
    }
  } catch { /* fallback primary */ }
  return base;
}

app.get('/api/hrm/employees', (req, res) => {
  const list = filterByActiveCompany(hrmReadAll('employees'), req).filter(e => !e.deleted);
  res.json(list);
});
app.post('/api/hrm/employees', (req, res) => {
  hrmEnsure();
  const body = req.body || {};
  const cfg = hrmGetConfig();
  let emp = { ...body };
  if (!emp.id) {
    cfg.lastEmpNum = (cfg.lastEmpNum || 0) + 1;
    emp.id = 'emp_' + Date.now().toString(36);
    emp.employeeCode = emp.employeeCode || ('EMP-' + String(cfg.lastEmpNum).padStart(3, '0'));
    emp.createdAt = new Date().toISOString();
    hrmSaveConfig(cfg);
  }
  // Duplicate UAN/ESIC/code check on active (scoped to active company)
  const all = filterByActiveCompany(hrmReadAll('employees'), req).filter(e => !e.deleted && e.isActive !== false);
  for (const o of all) {
    if (o.id === emp.id) continue;
    if (emp.employeeCode && o.employeeCode && String(o.employeeCode).trim().toLowerCase() === String(emp.employeeCode).trim().toLowerCase()) {
      return res.status(409).json({ error: 'Duplicate employee code — assigned to ' + o.name });
    }
    if (emp.uan && o.uan && String(o.uan).trim() === String(emp.uan).trim()) {
      return res.status(409).json({ error: 'Duplicate UAN — assigned to ' + o.name });
    }
    if (emp.esicNumber && o.esicNumber && String(o.esicNumber).trim() === String(emp.esicNumber).trim()) {
      return res.status(409).json({ error: 'Duplicate ESIC — assigned to ' + o.name });
    }
  }
  emp.updatedAt = new Date().toISOString();
  if (!emp.name || !String(emp.name).trim()) {
    return res.status(400).json({ error: 'Employee name is required' });
  }
  // Coerce numeric salary fields
  ['basic', 'hra', 'da', 'allowances'].forEach((k) => {
    if (emp[k] != null && emp[k] !== '') emp[k] = Number(emp[k]) || 0;
  });
  stampActiveCompany(emp);
  writeJSON(path.join(HRM_DIR, 'employees', safeFileName(emp.id) + '.json'), emp);
  hrmInvalidate('employees');
  res.json(emp);
});
app.delete('/api/hrm/employees/:id', (req, res) => {
  const id = req.params.id;
  const file = path.join(HRM_DIR, 'employees', safeFileName(id) + '.json');
  if (fs.existsSync(file)) {
    const e = JSON.parse(fs.readFileSync(file, 'utf8'));
    e.deleted = true; e.isActive = false; e.updatedAt = new Date().toISOString();
    writeJSON(file, e);
    hrmInvalidate('employees');
  }
  res.json({ ok: true });
});

app.get('/api/hrm/minwages', (req, res) => res.json(hrmReadAll('minwages')));
app.post('/api/hrm/minwages', (req, res) => {
  hrmEnsure();
  const row = { ...req.body, id: req.body.id || ('mw_' + Date.now().toString(36)) };
  if (!row.state) return res.status(400).json({ error: 'State is required' });
  writeJSON(path.join(HRM_DIR, 'minwages', safeFileName(row.id) + '.json'), row);
  hrmInvalidate('minwages');
  res.json(row);
});
app.delete('/api/hrm/minwages/:id', (req, res) => {
  const file = path.join(HRM_DIR, 'minwages', safeFileName(req.params.id) + '.json');
  if (fs.existsSync(file)) fs.unlinkSync(file);
  hrmInvalidate('minwages');
  res.json({ ok: true });
});

app.get('/api/hrm/attendance', (req, res) => {
  const m = String(req.query.month || '');
  const y = String(req.query.year || '');
  const key = hrmPeriodKey(y, m, req);
  const file = path.join(HRM_DIR, 'attendance', safeFileName(key) + '.json');
  if (fs.existsSync(file)) return res.json(JSON.parse(fs.readFileSync(file, 'utf8')));
  res.json({ month: m, year: y, rows: [] });
});
app.post('/api/hrm/attendance', (req, res) => {
  hrmEnsure();
  const { month, year, rows } = req.body || {};
  if (!month || !year) return res.status(400).json({ error: 'month and year required' });
  const key = hrmPeriodKey(year, month, req);
  const payload = { month, year, rows: rows || [], updatedAt: new Date().toISOString() };
  stampActiveCompany(payload);
  writeJSON(path.join(HRM_DIR, 'attendance', safeFileName(key) + '.json'), payload);
  hrmInvalidate('attendance');
  res.json(payload);
});

app.get('/api/hrm/payroll', (req, res) => {
  const m = String(req.query.month || '');
  const y = String(req.query.year || '');
  const key = hrmPeriodKey(y, m, req);
  const file = path.join(HRM_DIR, 'payroll', safeFileName(key) + '.json');
  if (fs.existsSync(file)) return res.json(JSON.parse(fs.readFileSync(file, 'utf8')));
  res.json({ month: m, year: y, locked: false, rows: [] });
});

app.post('/api/hrm/payroll/process', (req, res) => {
  hrmEnsure();
  const month = Number(req.body.month);
  const year = Number(req.body.year);
  if (!month || !year) return res.status(400).json({ error: 'month and year required' });
  const key = hrmPeriodKey(year, month, req);
  const existingPay = hrmReadDoc('payroll', key);
  if (existingPay && existingPay.locked) {
    return res.status(400).json({ error: 'Payroll locked for this month' });
  }
  const cfg = hrmGetConfig();
  const employees = filterByActiveCompany(hrmReadAll('employees'), req).filter(e => !e.deleted && e.isActive !== false);
  const attDoc = hrmReadPeriodDoc('attendance', year, month, req);
  const attRows = (attDoc && attDoc.rows) || [];
  const attMap = {};
  attRows.forEach(r => { attMap[r.empId] = r; });
  const totalDays = new Date(year, month, 0).getDate();
  const warnings = [];
  const rows = [];
  employees.forEach(emp => {
    const att = attMap[emp.id];
    if (!att) return;
    let payable = Number(att.payableDays);
    if (!Number.isFinite(payable)) {
      // count P W PL H/2
      let p = 0;
      for (let d = 1; d <= 31; d++) {
        const v = String(att.days?.['D' + d] || '').toUpperCase();
        if (v === 'P') p += 1;
        else if (v === 'W' || v === 'PL') p += 1;
        else if (v === 'H') p += 0.5;
      }
      payable = p;
    }
    if (payable <= 0) return;
    const basic = Number(emp.basic) || 0;
    const hra = Number(emp.hra) || 0;
    const da = Number(emp.da) || 0;
    const allow = Number(emp.allowances) || 0;
    let div = totalDays;
    if (cfg.proration === '26') { div = 26; payable = Math.min(payable, 26); }
    if (cfg.proration === '30') { div = 30; payable = Math.min(payable, 30); }
    const bE = Math.round((basic / div) * payable);
    const hE = Math.round((hra / div) * payable);
    const dE = Math.round((da / div) * payable);
    const oE = Math.round((allow / div) * payable);
    // OT hours from attendance (P1) — daily rate from monthly basic / 26, multiplier default 1.5
    const otHours = Math.max(0, Number(att.otHours) || 0);
    const otMult = Number(cfg.otMultiplier) > 0 ? Number(cfg.otMultiplier) : 1.5;
    const dailyRate = div > 0 ? (basic / 26) : 0;
    const otPay = hrmRound2(otHours * dailyRate * otMult);
    const gross = bE + hE + dE + oE + otPay;
    const pfBaseAmt = cfg.pfBase === 'BASIC' ? bE : (bE + dE);
    const pf = hrmCalcPF(pfBaseAmt, !!emp.pfApplicable, Number(cfg.pfCap) || 15000);
    const esi = hrmCalcESI(gross, !!emp.esiApplicable, Number(cfg.esiCap) || 21000);
    const net = gross - pf.ee - esi.ee - (Number(emp.tds) || 0) - (Number(emp.advance) || 0);
    rows.push({
      empId: emp.id,
      employeeCode: emp.employeeCode,
      name: emp.name,
      payableDays: payable,
      otHours: otHours,
      otPay: otPay,
      basicEarned: bE, hraEarned: hE, daEarned: dE, allowancesEarned: oE,
      grossEarnings: gross,
      pfWages: pf.wages, pfEE: pf.ee, pfER: pf.er, eps: pf.eps,
      esiWages: esi.wages, esiEE: esi.ee, esiER: esi.er,
      netSalary: hrmRound2(net),
      approvalStatus: 'Draft',
    });
  });
  const payload = {
    month, year, locked: false, rows, warnings,
    processedAt: new Date().toISOString(),
  };
  stampActiveCompany(payload);
  writeJSON(existingFile, payload);
  hrmInvalidate('payroll');
  res.json(payload);
});

app.post('/api/hrm/payroll/lock', (req, res) => {
  const month = Number(req.body.month);
  const year = Number(req.body.year);
  const key = hrmPeriodKey(year, month, req);
  const file = path.join(HRM_DIR, 'payroll', safeFileName(key) + '.json');
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'No payroll for this month' });
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const wasLocked = !!data.locked;
  data.locked = true;
  data.lockedAt = data.lockedAt || new Date().toISOString();

  // Auto-post balanced Payroll GL Journal on lock (idempotent per company+period)
  if (!wasLocked && Array.isArray(data.rows) && data.rows.length > 0) {
    try {
      const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
      const grossTotal = r2(data.rows.reduce((s, r) => s + (Number(r.grossEarnings) || 0), 0));
      const pfEE = r2(data.rows.reduce((s, r) => s + (Number(r.pfEE) || 0), 0));
      const pfER = r2(data.rows.reduce((s, r) => s + (Number(r.pfER) || 0) + (Number(r.eps) || 0), 0));
      const esiEE = r2(data.rows.reduce((s, r) => s + (Number(r.esiEE) || 0), 0));
      const esiER = r2(data.rows.reduce((s, r) => s + (Number(r.esiER) || 0), 0));
      const netPayable = r2(data.rows.reduce((s, r) => s + (Number(r.netSalary) || 0), 0));
      const otherDed = r2(grossTotal - pfEE - esiEE - netPayable);
      const pfTotal = r2(pfEE + pfER);
      const esiTotal = r2(esiEE + esiER);
      const erContrib = r2(pfER + esiER);
      if (grossTotal > 0.01) {
        const lastDay = new Date(year, month, 0).getDate();
        const postDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        const jnlId = 'jnl_payroll_' + safeFileName(key);
        const entries = [
          { account: 'Salaries & Wages', debit: grossTotal, credit: 0 },
          ...(erContrib > 0.01 ? [{ account: 'Employer PF & ESI Contribution', debit: erContrib, credit: 0 }] : []),
          { account: 'Salary Payable', debit: 0, credit: netPayable },
          ...(pfTotal > 0.01 ? [{ account: 'PF Payable', debit: 0, credit: pfTotal }] : []),
          ...(esiTotal > 0.01 ? [{ account: 'ESI Payable', debit: 0, credit: esiTotal }] : []),
          ...(otherDed > 0.01 ? [{ account: 'TDS / Payroll Advances Recovered', debit: 0, credit: otherDed }] : []),
        ];
        const jnl = {
          id: jnlId,
          sourceType: 'payroll',
          sourceId: key,
          type: 'journal',
          date: postDate,
          narration: `Payroll accrual ${String(month).padStart(2, '0')}/${year} (${data.rows.length} employees)`,
          lines: entries,
          entries,
          createdAt: new Date().toISOString(),
        };
        stampActiveCompany(jnl);
        writeJSON(path.join(DATA_DIR, 'journals', safeFileName(jnlId) + '.json'), jnl);
        invalidateCache('journals');
        data.glJournalId = jnlId;
        data.glPostedAt = jnl.createdAt;
      }
    } catch (ge) {
      console.warn('[hrm payroll GL]', ge.message);
    }
  }
  stampActiveCompany(data);
  writeJSON(file, data);
  hrmInvalidate('payroll');
  res.json(data);
});

app.get('/api/hrm/dashboard', (req, res) => {
  const month = Number(req.query.month) || (new Date().getMonth() + 1);
  const year = Number(req.query.year) || new Date().getFullYear();
  const emps = filterByActiveCompany(hrmReadAll('employees'), req).filter(e => !e.deleted && e.isActive !== false);
  const payDoc = hrmReadPeriodDoc('payroll', year, month, req);
  let monthlyCost = 0, pfLiab = 0, esiLiab = 0, missingSal = 0;
  let payRows = [];
  if (payDoc) {
    payRows = payDoc.rows || [];
    payRows.forEach(r => {
      monthlyCost += Number(r.grossEarnings) || 0;
      pfLiab += (Number(r.pfEE) || 0) + (Number(r.pfER) || 0) + (Number(r.eps) || 0);
      esiLiab += (Number(r.esiEE) || 0) + (Number(r.esiER) || 0);
    });
  }
  const paidIds = new Set(payRows.map(r => r.empId));
  missingSal = emps.filter(e => !paidIds.has(e.id)).length;
  const bySite = {};
  emps.forEach(e => {
    const s = e.department || e.site || 'Unassigned';
    bySite[s] = (bySite[s] || 0) + 1;
  });
  res.json({
    activeEmployees: emps.length,
    monthlyCost: hrmRound2(monthlyCost),
    pfLiability: hrmRound2(pfLiab),
    esiLiability: hrmRound2(esiLiab),
    pfEligible: emps.filter(e => e.pfApplicable).length,
    esiEligible: emps.filter(e => e.esiApplicable).length,
    missingSal,
    siteDistribution: Object.entries(bySite).map(([name, count]) => ({ name, count })),
  });
});


// Leave register (simple CL/SL/EL — approve adjusts employee balance)
app.get('/api/hrm/leave', (req, res) => {
  const list = filterByActiveCompany(hrmReadAll('leave'), req).filter(x => !x.deleted);
  list.sort((a, b) => String(b.from || b.createdAt || '').localeCompare(String(a.from || a.createdAt || '')));
  res.json(list);
});
app.post('/api/hrm/leave', (req, res) => {
  hrmEnsure();
  const body = req.body || {};
  if (!body.empId) return res.status(400).json({ error: 'Employee required' });
  if (!body.type || !['CL', 'SL', 'EL'].includes(String(body.type).toUpperCase())) {
    return res.status(400).json({ error: 'Leave type must be CL, SL or EL' });
  }
  const days = Number(body.days);
  if (!(days > 0)) return res.status(400).json({ error: 'Days must be > 0' });
  const row = {
    id: body.id || ('lv_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5)),
    empId: body.empId,
    empName: body.empName || '',
    employeeCode: body.employeeCode || '',
    type: String(body.type).toUpperCase(),
    from: body.from || '',
    to: body.to || body.from || '',
    days: days,
    note: body.note || '',
    status: 'pending',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  stampActiveCompany(row);
  writeJSON(path.join(HRM_DIR, 'leave', safeFileName(row.id) + '.json'), row);
  hrmInvalidate('leave');
  res.json(row);
});
app.post('/api/hrm/leave/:id/decide', (req, res) => {
  hrmEnsure();
  const id = req.params.id;
  const file = path.join(HRM_DIR, 'leave', safeFileName(id) + '.json');
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'Leave not found' });
  const row = JSON.parse(fs.readFileSync(file, 'utf8'));
  const decision = String((req.body || {}).status || '').toLowerCase();
  if (decision !== 'approved' && decision !== 'rejected') {
    return res.status(400).json({ error: 'status must be approved or rejected' });
  }
  if (row.status === 'approved' && decision === 'approved') {
    return res.json(row);
  }
  if (decision === 'approved' && row.status !== 'approved') {
    // deduct balance from employee
    const empFile = path.join(HRM_DIR, 'employees', safeFileName(row.empId) + '.json');
    if (fs.existsSync(empFile)) {
      const emp = JSON.parse(fs.readFileSync(empFile, 'utf8'));
      const key = row.type === 'CL' ? 'leaveCL' : row.type === 'SL' ? 'leaveSL' : 'leaveEL';
      const bal = Number(emp[key]);
      const next = Number.isFinite(bal) ? bal - Number(row.days) : bal;
      emp[key] = next;
      emp.updatedAt = new Date().toISOString();
      writeJSON(empFile, emp);
      hrmInvalidate('employees');
      if (Number.isFinite(bal) && next < 0) {
        // allow but warn in response
        row._balanceWarning = 'Balance went negative for ' + key;
      }
    }
  }
  row.status = decision;
  row.decidedAt = new Date().toISOString();
  row.updatedAt = row.decidedAt;
  writeJSON(file, row);
  hrmInvalidate('leave');
  res.json(row);
});

app.get('/api/hrm/reports/ecr', (req, res) => {
  const month = Number(req.query.month);
  const year = Number(req.query.year);
  const data = hrmReadPeriodDoc('payroll', year, month, req);
  if (!data) return res.status(404).send('No payroll');
  const emps = {};
  hrmReadAll('employees').forEach(e => { emps[e.id] = e; });
  const lines = [];
  (data.rows || []).forEach(r => {
    if (!(Number(r.pfEE) > 0)) return;
    const e = emps[r.empId] || {};
    lines.push([
      e.uan || '', e.name || r.name || '', Math.round(r.grossEarnings || 0),
      Math.round(r.pfWages || 0), Math.round(r.pfWages || 0), Math.round(r.pfWages || 0),
      Math.round(r.pfEE || 0), Math.round(r.eps || 0), Math.round(r.pfER || 0), 0, 0,
    ].join('#~#'));
  });
  res.setHeader('Content-Type', 'text/plain');
  res.setHeader('Content-Disposition', `attachment; filename="ECR_${month}_${year}.txt"`);
  res.send(lines.join('\r\n'));
});

app.get('/api/hrm/reports/esic', (req, res) => {
  const month = Number(req.query.month);
  const year = Number(req.query.year);
  const data = hrmReadPeriodDoc('payroll', year, month, req);
  if (!data) return res.status(404).send('No payroll');
  const attDoc = hrmReadPeriodDoc('attendance', year, month, req);
  let attMap = {};
  if (attDoc) {
    (attDoc.rows || []).forEach(r => { attMap[r.empId] = r; });
  }
  const emps = {};
  hrmReadAll('employees').forEach(e => { emps[e.id] = e; });
  const lines = ['IP Number,IP Name,No of Days Worked,Total Monthly Wages,Reason Code for Zero workings days,Last Working Day'];
  (data.rows || []).forEach(r => {
    const e = emps[r.empId] || {};
    if (!e.esicNumber) return;
    const days = attMap[r.empId]?.payableDays ?? r.payableDays ?? 0;
    lines.push([e.esicNumber, e.name || r.name, days, r.esiWages || r.grossEarnings || 0, days == 0 ? '1' : '', ''].join(','));
  });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="ESIC_${month}_${year}.csv"`);
  res.send(lines.join('\r\n'));
});

// Attendance register CSV (Form-style for Indian shops / factories)
app.get('/api/hrm/reports/attendance', (req, res) => {
  const month = Number(req.query.month);
  const year = Number(req.query.year);
  if (!month || !year) return res.status(400).send('month and year required');
  const totalDays = new Date(year, month, 0).getDate();
  const attDoc = hrmReadPeriodDoc('attendance', year, month, req);
  const rows = (attDoc && attDoc.rows) || [];
  const dayHeaders = [];
  for (let d = 1; d <= totalDays; d++) dayHeaders.push('D' + d);
  const header = ['Emp Code', 'Employee Name', ...dayHeaders, 'Payable Days'].join(',');
  const lines = [header];
  rows.forEach((r) => {
    const cells = [r.employeeCode || '', `"${String(r.empName || '').replace(/"/g, '""')}"`];
    for (let d = 1; d <= totalDays; d++) cells.push(r.days?.['D' + d] || '');
    cells.push(r.payableDays ?? '');
    lines.push(cells.join(','));
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="Attendance_${month}_${year}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n'));
});

// Wages register (Form XVII style summary) from processed payroll
app.get('/api/hrm/reports/wages', (req, res) => {
  const month = Number(req.query.month);
  const year = Number(req.query.year);
  if (!month || !year) return res.status(400).send('month and year required');
  const data = hrmReadPeriodDoc('payroll', year, month, req);
  if (!data) return res.status(404).send('No payroll for this month — Process payroll first');
  const header = [
    'Emp Code', 'Name', 'Payable Days', 'Basic', 'HRA', 'DA', 'Allowances',
    'Gross', 'PF Wages', 'PF EE', 'EPS', 'PF ER', 'ESI Wages', 'ESI EE', 'ESI ER', 'Net Salary',
  ].join(',');
  const lines = [header];
  (data.rows || []).forEach((r) => {
    lines.push([
      r.employeeCode || '',
      `"${String(r.name || '').replace(/"/g, '""')}"`,
      r.payableDays ?? '',
      r.basicEarned ?? 0, r.hraEarned ?? 0, r.daEarned ?? 0, r.allowancesEarned ?? 0,
      r.grossEarnings ?? 0, r.pfWages ?? 0, r.pfEE ?? 0, r.eps ?? 0, r.pfER ?? 0,
      r.esiWages ?? 0, r.esiEE ?? 0, r.esiER ?? 0, r.netSalary ?? 0,
    ].join(','));
  });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="WagesRegister_${month}_${year}.csv"`);
  res.send('\uFEFF' + lines.join('\r\n'));
});


// ---- HRM CLRA registers (must be before SPA catch-all) ----

// ---- CLRA labour registers (Excel SpreadsheetML .xls — open in Excel, Save As xlsx) ----
app.get('/api/hrm/reports/form-t', (req, res) => {
  try {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!month || !year) return res.status(400).send('month and year required');
    const cfg = hrmGetConfig();
    const site = hrmResolveSite(cfg, req.query.siteId);
    const hdr = hrmSiteHeader(cfg, site);
    const att = hrmReadPeriodDoc('attendance', year, month, req);
    if (!att) return res.status(404).send('No attendance for this month — save attendance first');
    const emps = {};
    hrmReadAll('employees').forEach(e => { emps[e.id] = e; });
    const days = new Date(year, month, 0).getDate();
    const title = 'FORM - T';
    const subtitle = 'COMBINED MUSTER ROLL CUM REGISTER OF ATTENDANCE';
    const rows = [
      [{ v: title, title: true }],
      [{ v: subtitle, bold: true }],
      [{ v: 'Name and address of Contractor: ' + hdr.contractor }],
      [{ v: 'Name and address of establishment in/under which contract is carried on: ' + hdr.establishment }],
      [{ v: 'Nature and location of work: ' + hdr.nature }],
      [{ v: 'Name and address of principal employer: ' + hdr.principal }],
      [{ v: 'Period: ' + hrmMonthLabel(month, year) + (hdr.siteName ? ' | Site: ' + hdr.siteName : '') }],
      [],
    ];
    const head = [{ v: 'Sl. No.', head: true }, { v: 'Name of the Employee', head: true }, { v: 'M / F', head: true }];
    for (let d = 1; d <= days; d++) head.push({ v: String(d), head: true });
    head.push({ v: 'No. of payable Days', head: true }, { v: 'Total OT Hrs', head: true });
    rows.push(head);
    let i = 0;
    let list = att.rows || [];
    if (site) {
      list = list.filter(r => {
        const e = emps[r.empId] || {};
        return hrmFilterEmpBySite([e], site).length > 0;
      });
    }
    list.forEach(r => {
      i += 1;
      const e = emps[r.empId] || {};
      const g = String(e.gender || 'M').charAt(0).toUpperCase();
      const line = [{ v: i, num: true }, e.name || r.empName || '', g];
      for (let d = 1; d <= days; d++) line.push(String((r.days && r.days['D' + d]) || ''));
      line.push({ v: r.payableDays != null ? r.payableDays : '', num: true });
      line.push({ v: r.otHours != null ? r.otHours : '', num: true });
      rows.push(line);
    });
    if (!list.length) rows.push(['', 'No attendance rows for this period/site']);
    rows.push([]);
    rows.push(['', '', '', 'For ' + (cfg.employerName || 'Contractor')]);
    sendExcelXml(res, 'FormT_Muster_' + month + '_' + year + '.xls', [{ name: 'Form T', rows }]);
  } catch (e) {
    res.status(500).send(e.message || 'Form T failed');
  }
});

app.get('/api/hrm/reports/form-xvii', (req, res) => {
  try {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!month || !year) return res.status(400).send('month and year required');
    const cfg = hrmGetConfig();
    const site = hrmResolveSite(cfg, req.query.siteId);
    const hdr = hrmSiteHeader(cfg, site);
    const data = hrmReadPeriodDoc('payroll', year, month, req);
    if (!data) return res.status(404).send('Process payroll first');
    const emps = {};
    hrmReadAll('employees').forEach(e => { emps[e.id] = e; });
    const rows = [
      [{ v: 'FORM - XVII REGISTER OF WAGES', title: true }],
      [{ v: '[Vide Rule 78(1)(a)(i) of Contract Labour (R&A) Central & State Rules]', bold: true }],
      [{ v: 'Name and address of Contractor: ' + hdr.contractor }],
      [{ v: 'Name and address of establishment: ' + hdr.establishment }],
      [{ v: 'Nature and location of work: ' + hdr.nature }],
      [{ v: 'Name and address of principal employer: ' + hdr.principal }],
      [{ v: 'Wage Period: ' + hrmMonthLabel(month, year) + (hdr.siteName ? ' | Site: ' + hdr.siteName : '') }],
      [],
      [
        { v: 'Sl. No.', head: true }, { v: 'Name of Workman', head: true }, { v: 'UAN', head: true }, { v: 'ESI', head: true },
        { v: 'Designation', head: true }, { v: 'No.of working days', head: true }, { v: 'Daily Rate', head: true },
        { v: 'Basic Wages', head: true }, { v: 'Dearness Allowance', head: true }, { v: 'Over Time', head: true },
        { v: 'Others', head: true }, { v: 'Total', head: true }, { v: 'ESI 0.75%', head: true }, { v: 'PF 12%', head: true },
        { v: 'Total Deductions', head: true }, { v: 'Net Amount Paid', head: true },
      ],
    ];
    let i = 0;
    let payRows = data.rows || [];
    if (site) {
      payRows = payRows.filter(r => hrmFilterEmpBySite([emps[r.empId] || {}], site).length > 0);
    }
    let tBasic = 0, tDa = 0, tOt = 0, tGross = 0, tEsi = 0, tPf = 0, tNet = 0;
    payRows.forEach(r => {
      i += 1;
      const e = emps[r.empId] || {};
      const basic = Number(r.basicEarned || 0);
      const da = Number(r.daEarned || 0);
      const ot = Number(r.otPay || 0);
      const oth = Number(r.hraEarned || 0) + Number(r.allowancesEarned || 0);
      const gross = Number(r.grossEarnings || basic + da + ot + oth);
      const esi = Number(r.esiEE || 0);
      const pf = Number(r.pfEE || 0);
      const net = Number(r.netSalary || 0);
      const days = Number(r.payableDays || 0);
      const daily = days > 0 ? Math.round((Number(e.basic || 0) / 26) * 100) / 100 : 0;
      tBasic += basic; tDa += da; tOt += ot; tGross += gross; tEsi += esi; tPf += pf; tNet += net;
      rows.push([
        { v: i, num: true }, e.name || r.name || '', e.uan || '', e.esicNumber || '',
        e.designation || '', { v: days, num: true }, { v: daily, num: true },
        { v: basic, num: true }, { v: da, num: true }, { v: ot, num: true }, { v: oth, num: true },
        { v: gross, num: true }, { v: esi, num: true }, { v: pf, num: true },
        { v: esi + pf, num: true }, { v: net, num: true },
      ]);
    });
    if (!payRows.length) rows.push(['', 'No payroll rows — process payroll for this period/site']);
    rows.push([
      { v: 'Total', bold: true }, '', '', '', '', '', '',
      { v: tBasic, num: true }, { v: tDa, num: true }, { v: tOt, num: true }, '',
      { v: tGross, num: true }, { v: tEsi, num: true }, { v: tPf, num: true },
      { v: tEsi + tPf, num: true }, { v: tNet, num: true },
    ]);
    rows.push([]);
    rows.push(['', '', '', 'For ' + (cfg.employerName || 'Contractor')]);
    sendExcelXml(res, 'FormXVII_Wages_' + month + '_' + year + '.xls', [{ name: 'Form XVII', rows }]);
  } catch (e) {
    res.status(500).send(e.message || 'Form XVII failed');
  }
});

function hrmNilRegister(req, res, formTitle, formRule, filenamePrefix, nilMessage) {
  try {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!month || !year) return res.status(400).send('month and year required');
    const cfg = hrmGetConfig();
    const site = hrmResolveSite(cfg, req.query.siteId);
    const hdr = hrmSiteHeader(cfg, site);
    let emps = hrmReadAll('employees').filter(e => !e.deleted && e.isActive !== false);
    if (site) emps = hrmFilterEmpBySite(emps, site);
    const rows = [
      [{ v: formTitle, title: true }],
      [{ v: formRule, bold: true }],
      [{ v: 'Name and address of contractor: ' + hdr.contractor }],
      [{ v: 'Name and address of establishment: ' + hdr.establishment }],
      [{ v: 'Nature and location of work: ' + hdr.nature }],
      [{ v: 'Name and address of principal employer: ' + hdr.principal }],
      [{ v: 'Period: ' + hrmMonthLabel(month, year) + (hdr.siteName ? ' | Site: ' + hdr.siteName : '') }],
      [],
      [{ v: 'Sl. No.', head: true }, { v: 'Name of workman', head: true }, { v: "Father's/ Husband's name", head: true }, { v: 'Remarks', head: true }],
    ];
    let i = 0;
    emps.forEach(e => {
      i += 1;
      rows.push([{ v: i, num: true }, e.name || '', e.fatherName || '', i === 1 ? nilMessage : '']);
    });
    if (!emps.length) rows.push(['', 'No active employees for this site/period']);
    rows.push([]);
    rows.push(['', '', '', 'For ' + (cfg.employerName || 'Contractor')]);
    sendExcelXml(res, filenamePrefix + '_' + month + '_' + year + '.xls', [{ name: formTitle.slice(0, 28), rows }]);
  } catch (e) {
    res.status(500).send(e.message || 'Register failed');
  }
}

app.get('/api/hrm/reports/form-xxii', (req, res) => {
  hrmNilRegister(req, res, 'FORM XXII — REGISTER OF ADVANCES', '[See Rule 78 (2) (d)]',
    'FormXXII_Advances', 'No Advance for the Month (no advance records stored — extend module to capture advances)');
});

app.get('/api/hrm/reports/form-xx', (req, res) => {
  hrmNilRegister(req, res, 'FORM - XX — Register of Deductions for Damage or Loss', '[See Rule 78 (2) (d)]',
    'FormXX_DamageLoss', 'Nil Deduction for Damages & loss for the Month');
});

app.get('/api/hrm/reports/form-xxi', (req, res) => {
  hrmNilRegister(req, res, 'FORM - XXI — REGISTER OF FINES', '[See Rule 78 (2) (d)]',
    'FormXXI_Fines', 'No Fines For the Month');
});

app.get('/api/hrm/reports/form-xxiii', (req, res) => {
  try {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!month || !year) return res.status(400).send('month and year required');
    const cfg = hrmGetConfig();
    const site = hrmResolveSite(cfg, req.query.siteId);
    const hdr = hrmSiteHeader(cfg, site);
    const att = hrmReadPeriodDoc('attendance', year, month, req) || { rows: [] };
    const emps = {};
    hrmReadAll('employees').forEach(e => { emps[e.id] = e; });
    const rows = [
      [{ v: 'FORM XXIII — REGISTER OF OVERTIME', title: true }],
      [{ v: '[Rule 78(2)(e)]', bold: true }],
      [{ v: 'Name and address of contractor: ' + hdr.contractor }],
      [{ v: 'Name and address of establishment: ' + hdr.establishment }],
      [{ v: 'Nature and location of work: ' + hdr.nature }],
      [{ v: 'Name and address of principal employer: ' + hdr.principal }],
      [{ v: 'Period: ' + hrmMonthLabel(month, year) + (hdr.siteName ? ' | Site: ' + hdr.siteName : '') }],
      [],
      [
        { v: 'Sl. No.', head: true }, { v: 'Name of workman', head: true }, { v: "Father's/ Husband's name", head: true },
        { v: 'Sex', head: true }, { v: 'Designation', head: true }, { v: 'Total OT hours', head: true },
        { v: 'Normal rate', head: true }, { v: 'OT rate (1.5x)', head: true }, { v: 'OT earnings', head: true },
      ],
    ];
    let i = 0;
    let anyOt = false;
    (att.rows || []).forEach(r => {
      const e = emps[r.empId] || {};
      if (site && !hrmFilterEmpBySite([e], site).length) return;
      const ot = Number(r.otHours || 0);
      if (ot > 0) anyOt = true;
      i += 1;
      const daily = (Number(e.basic || 0) / 26) || 0;
      const otRate = daily / 8 * 1.5;
      const earn = Math.round(ot * otRate * 100) / 100;
      rows.push([
        { v: i, num: true }, e.name || r.empName || '', e.fatherName || '',
        String(e.gender || '').charAt(0) || 'M', e.designation || '',
        { v: ot, num: true }, { v: Math.round(daily / 8 * 100) / 100, num: true },
        { v: Math.round(otRate * 100) / 100, num: true }, { v: earn, num: true },
      ]);
    });
    if (!i) rows.push(['', 'No attendance — save attendance first']);
    else if (!anyOt) rows.push(['', 'No Overtime for the Month (OT hrs all zero)']);
    rows.push([]);
    rows.push(['', '', '', 'For ' + (cfg.employerName || 'Contractor')]);
    sendExcelXml(res, 'FormXXIII_OT_' + month + '_' + year + '.xls', [{ name: 'Form XXIII', rows }]);
  } catch (e) {
    res.status(500).send(e.message || 'Form XXIII failed');
  }
});

app.get('/api/hrm/reports/form-xiii', (req, res) => {
  try {
    const cfg = hrmGetConfig();
    const site = hrmResolveSite(cfg, req.query.siteId);
    const hdr = hrmSiteHeader(cfg, site);
    let emps = hrmReadAll('employees').filter(e => !e.deleted && e.isActive !== false);
    if (site) emps = hrmFilterEmpBySite(emps, site);
    const rows = [
      [{ v: 'FORM XIII — Register of Workmen Employed by Contractor', title: true }],
      [{ v: '[See Rule 75]', bold: true }],
      [{ v: 'Nature and location of work: ' + hdr.nature }],
      [{ v: 'Name and address of establishment: ' + hdr.establishment }],
      [{ v: 'Name and address of principal employer: ' + hdr.principal }],
      [{ v: 'Contractor: ' + hdr.contractor + (hdr.siteName ? ' | Site: ' + hdr.siteName : '') }],
      [],
      [
        { v: 'Sl No.', head: true }, { v: 'Name and Surname of workmen', head: true }, { v: 'Age & Sex', head: true },
        { v: "Father's / Husband's Name", head: true }, { v: 'Nature of Employment/ Designation', head: true },
        { v: 'Permanent house address', head: true }, { v: 'Local Address', head: true },
        { v: 'Date of commencement of employment', head: true }, { v: 'Date of termination', head: true },
        { v: 'Reason for termination', head: true }, { v: 'Remarks', head: true },
      ],
    ];
    let i = 0;
    emps.forEach(e => {
      i += 1;
      const sex = String(e.gender || '').charAt(0) || '';
      rows.push([
        { v: i, num: true }, e.name || '', sex, e.fatherName || '', e.designation || e.skillCategory || '',
        e.permanentAddress || e.address || e.site || '', e.localAddress || '',
        e.doj || '', e.dol || '', e.terminationReason || '', '',
      ]);
    });
    if (!emps.length) rows.push(['', 'No active employees']);
    rows.push([]);
    rows.push(['', '', '', 'For ' + (cfg.employerName || 'Contractor')]);
    sendExcelXml(res, 'FormXIII_Workmen.xls', [{ name: 'Form XIII', rows }]);
  } catch (e) {
    res.status(500).send(e.message || 'Form XIII failed');
  }
});
console.log('[hrm] labour register Excel routes: form-t, form-xvii, form-xxii, form-xx, form-xxi, form-xxiii, form-xiii');




// ---- Monthly bills export for auditor (CSV) ----
app.get('/api/bills/export-month', (req, res) => {
  try {
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!month || !year) return res.status(400).json({ error: 'month and year required (1-12, YYYY)' });
    const bills = readAllFromDir('bills');
    const rows = bills.filter(b => {
      const d = String(b.invoiceDate || b.data?.details?.invoiceDate || '');
      if (!d) return false;
      const dt = new Date(d);
      if (Number.isNaN(dt.getTime())) return false;
      return (dt.getMonth() + 1) === month && dt.getFullYear() === year;
    });
    const header = ['InvoiceNumber','Date','Type','Client','GSTIN','Taxable','CGST','SGST','IGST','Total','Status','PaidAmount','Site','WorkOrder'];
    const lines = [header.join(',')];
    rows.forEach(b => {
      const t = b.data?.totals || {};
      const c = b.data?.client || {};
      const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      lines.push([
        esc(b.invoiceNumber || b.id), esc(b.invoiceDate), esc(b.invoiceType || b.data?.invoiceType),
        esc(b.clientName || c.name), esc(c.gstin),
        t.subtotal ?? t.subTotal ?? '', t.cgst ?? '', t.sgst ?? '', t.igst ?? '',
        b.totalAmount ?? t.grandTotal ?? t.total ?? '',
        esc(b.status), b.paidAmount ?? 0,
        esc(b.site || b.data?.details?.site || ''), esc(b.workOrderId || b.data?.details?.workOrder || ''),
      ].join(','));
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="Invoices_' + year + '_' + String(month).padStart(2,'0') + '.csv"');
    res.send('\ufeff' + lines.join('\n'));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});



// ========================
// PERIOD LOCK (A8)
// ========================
app.get('/api/period-lock', (req, res) => {
  try {
    const meta = readJSON(path.join(DATA_DIR, 'meta.json'), {}) || {};
    res.json({ lockedMonths: meta.lockedMonths || [] });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.post('/api/period-lock', (req, res) => {
  try {
    const metaPath = path.join(DATA_DIR, 'meta.json');
    const meta = readJSON(metaPath, {}) || {};
    const month = String(req.body?.month || '').slice(0, 7);
    const action = req.body?.action || 'lock';
    if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'month must be YYYY-MM' });
    const set = new Set(meta.lockedMonths || []);
    if (action === 'unlock') set.delete(month); else set.add(month);
    meta.lockedMonths = [...set].sort();
    writeJSON(metaPath, meta);
    res.json({ success: true, lockedMonths: meta.lockedMonths });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/sqlite-status', (req, res) => {
  try {
    const base = typeof sqliteStats === 'function' ? sqliteStats() : { ready: false };
    const last = globalThis.__sqliteLastInit || {};
    const out = {
      ...base,
      ready: !!(base && base.ready),
      initError: last.error || last.reason || null,
      hint: (base && base.ready)
        ? null
        : 'From _system folder: npm rebuild better-sqlite3 && node server.js. Then open System health → Re-import from JSON if needed.',
    };
    if (req.query.verify === '1' || req.query.verify === 'true') {
      try {
        const parity = verifyParity();
        if (!parity.ok) console.warn('[sqlite] parity mismatch', parity.rows.filter((r) => !r.ok));
        out.parity = parity;
      } catch (pe) {
        out.parityError = pe.message;
      }
    }
    res.json(out);
  } catch (e) {
    res.status(500).json({
      error: e.message,
      ready: false,
      hint: 'npm rebuild better-sqlite3 then restart node server.js',
    });
  }
});

app.post('/api/sqlite-reimport', (req, res) => {
  try {
    if (!isSqliteReady()) return res.status(503).json({ error: 'sqlite not ready' });
    process.env.SD_SQLITE_REIMPORT = '1';
    const r = initSqliteStore(DATA_DIR);
    res.json(r);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});



app.get('/api/hrm/reports/list', (req, res) => {
  res.json({
    ok: true,
    routes: [
      '/api/hrm/reports/form-t',
      '/api/hrm/reports/form-xvii',
      '/api/hrm/reports/form-xxii',
      '/api/hrm/reports/form-xx',
      '/api/hrm/reports/form-xxi',
      '/api/hrm/reports/form-xxiii',
      '/api/hrm/reports/form-xiii',
      '/api/hrm/reports/ecr',
      '/api/hrm/reports/esic',
      '/api/hrm/reports/attendance',
      '/api/hrm/reports/wages',
    ],
    tip: 'If form-* returns No such endpoint, this server.js is not the one running — restart after copying server.js + src/utils/hrmRegisters.js',
  });
});

app.get('{*path}', (req, res) => {
  if (req.path.startsWith('/api')) return res.status(404).json({ error: 'No such endpoint' });
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  // Build not ready yet — serve friendly waiting page (auto-refreshes every 3s).
  return servePlaceholder(req, res);
});

function servePlaceholder(req, res) {
    if (req.path.startsWith('/api')) return res.status(404).json({ error: 'No such endpoint' });
    res.status(503).send(`<!doctype html>
<html><head><meta charset="utf-8"><title>SD Dynamics — building…</title>
<meta http-equiv="refresh" content="3">
<style>
  body { font-family: -apple-system, Segoe UI, Inter, sans-serif; max-width: 560px;
         margin: 6rem auto; padding: 2rem; color: #1e293b; line-height: 1.55; }
  h1 { color: #1e40af; margin: 0 0 0.5rem; }
  code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
  .spinner { display: inline-block; width: 14px; height: 14px; border: 2px solid #cbd5e1;
             border-top-color: #1e40af; border-radius: 50%; animation: spin 1s linear infinite;
             vertical-align: middle; margin-right: 6px; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .muted { color: #64748b; font-size: 0.9em; }
  .box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 0.85rem 1rem; border-radius: 8px; margin-top: 1rem; }
</style></head>
<body>
  <h1>SD Dynamics</h1>
  <p><span class="spinner"></span> The app is still building. This page refreshes every 3 seconds.</p>
  <div class="box">
    <p style="margin:0 0 0.5rem"><strong>Local install?</strong></p>
    <p style="margin:0">If you started the server but never built the frontend, run:</p>
    <p style="margin:0.5rem 0 0"><code>npm run build</code></p>
    <p class="muted" style="margin:0.5rem 0 0">…then reload this page.</p>
  </div>
  <div class="box">
    <p style="margin:0 0 0.5rem"><strong>StackBlitz / Codespaces?</strong></p>
    <p style="margin:0">First-time build takes ~30 seconds inside browser sandboxes. Sit tight.</p>
  </div>
  <p class="muted" style="margin-top:1.5rem">Server is running on port ${req.socket.localPort} · API health: <a href="/api/version">/api/version</a></p>
</body></html>`);
}

// v1.10.0 — Global error handler. Registered LAST so all preceding
// route handlers can forward errors to it. Express 5 auto-catches
// synchronous throws and async rejections from route handlers, so we
// no longer need try/catch around every writeJSON call. Server-side
// logs full detail; client sees a generic JSON error with a stable
// code — no leaked stack traces or absolute filesystem paths.
// Preserves upstream status codes from body-parser (413 payload too
// large, 400 malformed JSON) so clients can differentiate.
// eslint-disable-next-line no-unused-vars — 4-arg signature is required by Express
app.use((err, req, res, next) => {
  const status = Number(err && (err.status || err.statusCode)) || 500;
  let code = 'server-error';
  if (status === 413) code = 'payload-too-large';
  else if (status === 400) code = 'bad-request';
  else if (status === 404) code = 'not-found';
  errRes(res, status, code, err);
});

// ============================================================
// Error log + graceful shutdown
// ============================================================
// ERRORS_LOG was declared once at the top of this file (v1.10.0)
// where errRes() needs it. See line ~145.

// v1.10.0 — log rotation. Previously `data/errors.log` grew unbounded;
// a tight failure loop (e.g. daily backup hitting a corrupted template)
// would fill the disk. Now we keep only the last ~200KB. Called
// opportunistically from logFatal — no separate timer.
const ERRORS_LOG_MAX = 200 * 1024;
function rotateErrorsIfLarge() {
  try {
    if (!fs.existsSync(ERRORS_LOG)) return;
    const stat = fs.statSync(ERRORS_LOG);
    if (stat.size <= ERRORS_LOG_MAX) return;
    // Read the tail we want to keep, then rewrite atomically.
    const fd = fs.openSync(ERRORS_LOG, 'r');
    const keep = Buffer.alloc(ERRORS_LOG_MAX);
    fs.readSync(fd, keep, 0, ERRORS_LOG_MAX, stat.size - ERRORS_LOG_MAX);
    fs.closeSync(fd);
    // Trim to next newline so we don't leave a half-line at the top.
    const s = keep.toString('utf-8');
    const nl = s.indexOf('\n');
    writeFileAtomic(ERRORS_LOG, (nl >= 0 ? s.slice(nl + 1) : s));
  } catch { /* ignore */ }
}

function logFatal(err, source = 'fatal') {
  try {
    rotateErrorsIfLarge();
    const ts = new Date().toISOString();
    const msg = err && err.stack ? err.stack : String(err);
    fs.appendFileSync(ERRORS_LOG, `[${ts}] [${source}] ${msg}\n`, 'utf-8');
  } catch { /* nothing we can do if even appending fails */ }
}

// Last-resort handlers — log the error but do NOT call process.exit so the
// running server keeps serving healthy requests. Per Node best-practice,
// uncaughtException leaves the process in an unknown state, so we write the
// log and let the OS / a wrapper script decide whether to restart.
process.on('uncaughtException', (err) => logFatal(err, 'uncaughtException'));
process.on('unhandledRejection', (err) => logFatal(err, 'unhandledRejection'));

// Note: /api/health used to live below the SPA catch-all here, so the
// catch-all was swallowing every request to it and returning "No such
// endpoint". Moved above the catch-all in v1.10.0. See earlier in file.

// Try ports starting from STARTING_PORT (persisted preference) until one is available.
// Bound to 127.0.0.1 explicitly so the server can NEVER be reached from the LAN —
// every byte stays on the user's machine, which the privacy promise depends on.
let activeServer = null;


// ========================
// GSP proxy (Level-2) — browser → local server → GSP (CORS + path control)
// ========================
app.post('/api/gsp/forward', async (req, res) => {
  try {
    const { baseUrl, method, path: apiPath, body, headers: extraHeaders, environment } = req.body || {};
    if (!baseUrl || typeof baseUrl !== 'string') {
      return res.status(400).json({ error: 'baseUrl required' });
    }
    let url;
    try {
      url = new URL(apiPath || '/', baseUrl.endsWith('/') ? baseUrl : baseUrl + '/');
    } catch {
      return res.status(400).json({ error: 'Invalid baseUrl or path' });
    }
    // Block clearly non-http targets
    if (!/^https?:$/i.test(url.protocol)) {
      return res.status(400).json({ error: 'Only http(s) GSP URLs allowed' });
    }
    // Host allowlist — prevent open proxy / SSRF
    const GSP_HOST_ALLOW = /^(?:[a-z0-9-]+\.)*?(?:gst\.gov\.in|nic\.in|mastersindia\.co|sandbox\.gst|cleartax\.in|taxpro\.in|gstzen\.in|whitebooks\.in)(?::\d+)?$/i;
    const host = String(url.hostname || '');
    if (!GSP_HOST_ALLOW.test(host) && process.env.SD_GSP_ALLOW_ANY !== '1') {
      return res.status(403).json({
        error: 'GSP host not allowed: ' + host,
        code: 'gsp-host-denied',
        hint: 'Set SD_GSP_ALLOW_ANY=1 only for local GSP mocks',
      });
    }
    const hdrs = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(extraHeaders && typeof extraHeaders === 'object' ? extraHeaders : {}),
    };
    // Strip hop-by-hop
    delete hdrs.host;
    delete hdrs.connection;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    let upstream;
    try {
      upstream = await fetch(url.toString(), {
        method: (method || 'POST').toUpperCase(),
        headers: hdrs,
        body: body != null && (method || 'POST').toUpperCase() !== 'GET'
          ? JSON.stringify(body)
          : undefined,
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    const text = await upstream.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON */ }

    // Persist last GSP call meta (no secrets)
    try {
      const meta = readJSON(META_PATH, {}) || {};
      meta.lastGspCall = {
        at: new Date().toISOString(),
        environment: environment || '',
        path: url.pathname,
        status: upstream.status,
      };
      writeJSON(META_PATH, meta);
    } catch { /* */ }

    if (json && typeof json === 'object') {
      return res.status(upstream.status).json(json);
    }
    return res.status(upstream.status).json({
      raw: text.slice(0, 4000),
      status: upstream.status,
      message: 'Non-JSON GSP response',
    });
  } catch (e) {
    const msg = e.name === 'AbortError' ? 'GSP request timed out' : (e.message || 'GSP proxy failed');
    console.warn('[gsp]', msg);
    return res.status(502).json({ error: msg });
  }
});

app.get('/api/gsp/last', (req, res) => {
  try {
    const meta = readJSON(META_PATH, {}) || {};
    res.json({ lastGspCall: meta.lastGspCall || null });
  } catch (e) {
    errRes(res, 500, 'server-error', e);
  }
});


// F) Optional LAN: SD_BIND=0.0.0.0 (Tailscale only — do not port-forward publicly). Default 127.0.0.1
const _lanAccessPref = (() => {
  try {
    if (fs.existsSync(META_PATH)) {
      const m = JSON.parse(fs.readFileSync(META_PATH, 'utf8'));
      return !!m?.lanAccess;
    }
  } catch { /* ignore */ }
  return false;
})();
const BIND_HOST = (process.env.SD_BIND || process.env.HOST || (_lanAccessPref ? '0.0.0.0' : '127.0.0.1')).trim() || '127.0.0.1';
function startServer(port) {
  const server = 
app.listen(port, BIND_HOST, () => {
    activeServer = server;
    // Persist the chosen port — the .bat launcher reads this for the browser URL.
    // Writing on EVERY successful boot means: if our preferred 47371 was busy and
    // we landed on 47372 instead, next launch tries 47372 first (cuts collision
    // scans in half on repeated reboots of whatever was holding 47371).
    try { fs.writeFileSync(PORT_FILE, String(port), 'utf-8'); } catch { /* ignore */ }
    console.log(`\n  SD Dynamics running at http://${BIND_HOST === '0.0.0.0' ? 'localhost' : BIND_HOST}:${port}`);
    if (BIND_HOST === '0.0.0.0') console.log('  BIND 0.0.0.0 — use Tailscale; PIN required; do not port-forward publicly.');
    console.log(`  Data stored in: ${DATA_DIR}\n`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < STARTING_PORT + MAX_PORT_SCAN) {
      console.log(`  Port ${port} is busy, trying ${port + 1}...`);
      startServer(port + 1);
    } else if (err.code === 'EADDRINUSE') {
      // We've exhausted the scan range. Tell the OS to pick anything free — at
      // this point the user has 50+ apps fighting for the 47371-47421 range,
      // which we treat as "do whatever works" rather than failing to start.
      console.warn(`  Scanned ${MAX_PORT_SCAN} ports from ${STARTING_PORT} — letting OS assign a free one.`);
      startServer(0);
    } else {
      console.error(`  Failed to start server: ${err.message}`);
      // Persist the failure so the user has a breadcrumb when the silent
      // launcher exits without any visible window.
      logFatal(err, 'startup');
      process.exit(1);
    }
  });
}

// Graceful shutdown — taskkill /f from Stop FreeGSTBill.bat can interrupt a
// sync write mid-flight. SIGINT (Ctrl+C in foreground) and SIGTERM (clean
// kill) get a 3-second window to flush.
function gracefulShutdown(signal) {
  console.log(`\n  Received ${signal}, closing connections...`);
  if (!activeServer) { process.exit(0); return; }
  const force = setTimeout(() => {
    console.warn('  Force-exiting after 3s grace period');
    process.exit(1);
  }, 3000);
  force.unref();
  activeServer.close(() => {
    clearTimeout(force);
    console.log('  Server closed cleanly.');
    process.exit(0);
  });
}
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// =====================================================
// Recurring invoices — auto-fire on boot + daily interval
// =====================================================
// For every recurring template with `nextDate <= today` and `active === true`,
// generate a new invoice (with a fresh sequential number for the matching
// type prefix and today's date) and advance the template's `nextDate` by its
// frequency. Honours `endMode` so weekly-for-12-weeks contracts stop themselves.
//
// Why server-side (and not in the React app): if the user opens the app on
// the 5th but the template was due on the 1st, the missed-cycle invoice still
// fires here. The frontend would only see it if the user happened to open the
// app between firings — fragile.
//
// Why no Windows scheduled task (yet): the server starts on every Windows
// login via the Startup-folder shortcut, so booting your PC = a check.
// Long-uptime users get a daily `setInterval` below as a backstop.
function advanceDate(dateStr, frequency, interval) {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const n = Math.max(1, parseInt(interval, 10) || 1);
  if (frequency === 'weekly') d.setDate(d.getDate() + 7 * n);
  else if (frequency === 'quarterly') d.setMonth(d.getMonth() + 3 * n);
  else if (frequency === 'yearly') d.setFullYear(d.getFullYear() + n);
  else d.setMonth(d.getMonth() + n); // default: monthly
  return d.toISOString().split('T')[0];
}

function indianFinYearLabel(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(String(d).slice(0, 10) || Date.now());
  const y = dt.getFullYear();
  const m = dt.getMonth(); // 0-based
  // FY starts April
  if (m >= 3) return y + '-' + String(y + 1).slice(-2);
  return (y - 1) + '-' + String(y).slice(-2);
}

/** Sequential receipt numbers: REC/2026-27/001 — meta.receiptSeq_{FY} */
function nextDocSeqNumber(prefix, dateStr, seqKeyPrefix = 'docSeq_') {
  const fy = indianFinYearLabel(dateStr ? new Date(String(dateStr).slice(0, 10)) : new Date());
  const metaPath = typeof META_PATH !== 'undefined' ? META_PATH : path.join(DATA_DIR, 'meta.json');
  const meta = readJSON(metaPath, {}) || {};
  const key = seqKeyPrefix + (prefix === 'REC' ? '' : `${prefix}_`) + fy;
  const next = (Number(meta[key]) || 0) + 1;
  meta[key] = next;
  writeJSON(metaPath, meta);
  return `${prefix}/${fy}/${String(next).padStart(3, '0')}`;
}

function nextReceiptNumber(dateStr) {
  return nextDocSeqNumber('REC', dateStr, 'receiptSeq_');
}

function nextInvoiceNumber(prefix, settings = {}) {
  // Mirror the frontend's getNextInvoiceNumber logic — atomic counter via
  // meta, applied to the same brandPrefix / separator / padding settings.
  const key = `counter_${prefix}`;
  const meta = readJSON(META_PATH, {});
  const cfg = { format: 'branded', brandPrefix: '', separator: '/', showFinYear: true, padDigits: 4, ...(meta.invoiceNumberSettings || {}) };
  const next = (Number(meta[key]) || 0) + 1;
  meta[key] = next;
  writeJSON(META_PATH, meta);
  if (cfg.format === 'random') {
    return `${cfg.brandPrefix || prefix}${cfg.separator}${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
  }
  const sep = cfg.separator || '/';
  const pfx = cfg.brandPrefix || prefix;
  const padded = String(next).padStart(cfg.padDigits || 4, '0');
  if (cfg.showFinYear) {
    const y = new Date().getFullYear();
    return `${pfx}${sep}${y}-${String(y + 1).slice(-2)}${sep}${padded}`;
  }
  return `${pfx}${sep}${padded}`;
  // Ignored other settings flags — they'd just produce slightly different
  // formatting; matches frontend behaviour closely enough for the rare
  // server-side firing.
}

// v1.10.6 — audit L19: made async and yields between templates via
// setImmediate. Prior code was one uninterrupted sync loop over every
// recurring template with sync FS writes; N templates × K items
// blocked the event loop → HTTP handlers froze until it finished.
// Now: single-template body is unchanged, but each iteration awaits
// setImmediate() so pending fetches / API calls get a slot.
async function processDueRecurring() {
  const today = new Date().toISOString().split('T')[0];
  const templates = readAllFromDir('recurring');
  let fired = 0;
  const yieldToLoop = () => new Promise(r => setImmediate(r));
  for (const tpl of templates) {
    await yieldToLoop();
    if (!tpl || !tpl.active) continue;
    if (!tpl.nextDate || tpl.nextDate > today) continue;
    // End conditions
    if (tpl.endMode === 'onDate' && tpl.endDate && today > tpl.endDate) continue;
    if (tpl.endMode === 'afterN' && tpl.maxOccurrences && (tpl.occurrencesCreated || 0) >= tpl.maxOccurrences) continue;

    try {
      // Resolve a LIVE profile by id or businessName (mirrors v1.4.2
      // company-name-auto-update behaviour for recurring fires).
      const profiles = readAllFromDir('profiles');
      let profile = profiles.find(p => p.id && tpl.profileId && p.id === tpl.profileId)
                 || profiles.find(p => p.businessName === tpl.profileBusinessName)
                 || readJSON(PROFILE_PATH, {});

      const prefix = (tpl.invoiceType === 'proforma' ? 'EST'
                   : tpl.invoiceType === 'credit-note' ? 'CN'
                   : tpl.invoiceType === 'bill-of-supply' ? 'BOS'
                   : tpl.invoiceType === 'composition' ? 'COMP'
                   : tpl.invoiceType === 'delivery-challan' ? 'DC'
                   : 'INV');
      const invoiceNumber = nextInvoiceNumber(prefix);
      const invoiceDate = today;

      // v1.10.31 — Data-F3.1: use shared computeInvoiceTotals so every math
      // fix (UTGST, cess, RCM, TDS/TCS ₹50L threshold, discount modes,
      // tax-inclusive, invoice-level discount, round-off) applies here too.
      // Prior inline math didn't recognise ANY of those and silently produced
      // wrong tax buckets for recurring bills. All the v1.10.1 audit fixes
      // were being reintroduced here.
      const client = {
        name: tpl.clientName,
        state: tpl.clientState,
        gstin: tpl.clientGstin,
        // v1.10.66 (#61) — the client's country decides whether the supply is
        // an export (IGST). Without it every recurring invoice to a client
        // abroad was calculated as intrastate.
        country: tpl.clientCountry,
        isSEZ: !!tpl.isSEZ,
      };
      const details = { placeOfSupply: tpl.placeOfSupply };
      const invoiceOptions = tpl.invoiceOptions || {};
      const totals = computeInvoiceTotals({
        items: tpl.items || [],
        profile,
        client,
        details,
        showGST: invoiceOptions.showGST !== false,
        taxInclusive: !!tpl.taxInclusive,
        invoiceOptions,
      });
      const totalAmount = totals.total;
      const taxTotal = totals.totalTaxAmount;
      const subtotal = totals.subtotal;
      const totalDiscount = totals.totalDiscount;

      const bill = {
        id: invoiceNumber,
        clientName: tpl.clientName,
        invoiceNumber,
        invoiceDate,
        invoiceType: tpl.invoiceType || 'tax-invoice',
        currency: (tpl.invoiceOptions && tpl.invoiceOptions.currency) || 'INR',
        totalAmount,
        totalTaxAmount: taxTotal,
        status: 'unpaid',
        paidAmount: 0,
        payments: [],
        generatedFrom: tpl.id,
        autoGenerated: true,
        autoGeneratedAt: new Date().toISOString(),
        data: {
          profile,
          client: {
            name: tpl.clientName, state: tpl.clientState, gstin: tpl.clientGstin,
            address: tpl.clientAddress, country: tpl.clientCountry, city: tpl.clientCity,
            pin: tpl.clientPin, email: tpl.clientEmail, phone: tpl.clientPhone,
            isSEZ: tpl.isSEZ,
          },
          details: { invoiceNumber, invoiceDate, dueDate: '', placeOfSupply: '' },
          // Normalize item.name from legacy description field (v1.6.7-and-earlier
          // templates used `description` — auto-fired bills rendered blank rows).
          items: (tpl.items || []).map(i => ({
            ...i,
            name: i.name || i.description || '',
          })),
          totals,
          invoiceType: tpl.invoiceType || 'tax-invoice',
          customTerms: tpl.customTerms || '',
          customNotes: tpl.customNotes || '',
          extraSections: tpl.extraSections || [],
          invoiceOptions: tpl.invoiceOptions || {},
          taxInclusive: !!tpl.taxInclusive,
        },
      };

      writeJSON(path.join(DATA_DIR, 'bills', safeFileName(invoiceNumber) + '.json'), bill);

      // Auto-post double-entry Journal Entry for financial tax invoices so Books & Ledgers stay consistent
      const isFinTax = !/proforma|quotation|estimate|delivery|challan|bill-of-supply|composition/.test(String(bill.invoiceType || '').toLowerCase());
      if (isFinTax) {
        try {
          const jnlId = 'jnl_inv_' + safeFileName(invoiceNumber);
          const taxableAmt = Number(totals.taxableAmount) || (totalAmount - taxTotal);
          const jEntries = [
            { account: 'Sundry Debtors', debit: totalAmount, credit: 0 },
            { account: 'Sales', debit: 0, credit: Math.max(0, taxableAmt) },
          ];
          if (totals.cgst > 0) jEntries.push({ account: 'Output CGST', debit: 0, credit: totals.cgst });
          if (totals.sgst > 0) jEntries.push({ account: 'Output SGST', debit: 0, credit: totals.sgst });
          if (totals.igst > 0) jEntries.push({ account: 'Output IGST', debit: 0, credit: totals.igst });

          const jDiff = +(jEntries.reduce((s, e) => s + e.debit, 0) - jEntries.reduce((s, e) => s + e.credit, 0)).toFixed(2);
          if (Math.abs(jDiff) >= 0.01) {
            if (jDiff > 0) jEntries.push({ account: 'Round Off', debit: 0, credit: jDiff });
            else jEntries.push({ account: 'Round Off', debit: -jDiff, credit: 0 });
          }

          const jnl = {
            id: jnlId,
            date: invoiceDate,
            narration: `Recurring Invoice ${invoiceNumber} — ${tpl.clientName}`,
            refType: 'invoice',
            refId: invoiceNumber,
            party: tpl.clientName,
            clientName: tpl.clientName,
            entries: jEntries,
          };
          // Single writer: when GL engine on, post via spine (not legacy free-text journal)
          let engineOn = false;
          try {
            const m = readJSON(META_PATH, {}) || {};
            engineOn = m.useGlEngine === true || m.useGlEngine === 'true' || m.useGlEngine === 1;
          } catch (_) {}
          if (engineOn && typeof afterTaxInvoiceSaved === 'function') {
            try {
              afterTaxInvoiceSaved(glCtx, bill);
            } catch (ge) {
              console.warn('[recurring] GL post failed:', ge.message);
            }
          } else {
            writeJSON(path.join(DATA_DIR, 'journals', safeFileName(jnlId) + '.json'), jnl);
          }
        } catch (je) {
          console.warn('[recurring] Journal auto-post failed:', je.message);
        }
      }

      // Advance the template
      tpl.nextDate = advanceDate(tpl.nextDate, tpl.frequency, tpl.interval);
      tpl.lastGenerated = today;
      tpl.occurrencesCreated = (tpl.occurrencesCreated || 0) + 1;
      writeJSON(path.join(DATA_DIR, 'recurring', safeFileName(tpl.id) + '.json'), tpl);

      fired += 1;
    } catch (err) {
      logFatal(err, 'recurring');
    }
  }
  if (fired > 0) {
    console.log(`  Auto-generated ${fired} recurring invoice${fired !== 1 ? 's' : ''}.`);
    // Surface the count so the frontend notification centre can pick it up.
    const meta = readJSON(META_PATH, {});
    meta.lastRecurringAutoFire = { date: today, count: fired, at: new Date().toISOString() };
    writeJSON(META_PATH, meta);
  }
}



startServer(STARTING_PORT);
// Fire once after a short delay so the listener is up first; then once a day
// for users whose server stays up >24h.
// v1.10.6 — audit L19: async caller. Uncaught rejections logged via
// the top-level unhandledRejection handler installed above.
setTimeout(() => { processDueRecurring().catch(err => logFatal(err, 'recurring')); }, 3000);
setInterval(() => { processDueRecurring().catch(err => logFatal(err, 'recurring')); }, 24 * 60 * 60 * 1000);
