// Automatic full sync of browser localStorage preferences <-> server meta.clientPrefs
// Ensures every daily, manual, and encrypted backup (and moving to a new PC)
// preserves appearance, custom units/SAC, bank match rules, thresholds, ITR inputs & GSP config.
// Never syncs session/auth/PIN tokens.

const SYNC_EXACT_KEYS = [
  'freegstbill_theme',
  'sd_ui_font_size',
  'sd_ui_density',
  'sd_ui_glass',
  'sd_ui_high_contrast',
  'sd_ui_reduce_motion',
  'sd_ui_big_targets',
  'sd_ui_focus_ring',
  'sd_ui_progress_bar',
  'sd_brand_title',
  'sd_brand_subtitle',
  'gst_dashboardColumns',
  'freegstbill_sidebar_collapsed',
  'fgsb_nav_groups',
  'fgsb_previewCollapsed',
  'freegstbill_custom_units',
  'fgsb_custom_sac',
  'freegstbill_eway_threshold',
  'sd_po_approval_threshold',
  'freegstbill_invoiceOptions',
  'gst_printSettings',
  'gst_enabledModules',
  'gst_regionMode',
  'fgsb_freeze_days',
  'fgsb_locked_months',
  'sd_locked_months',
  'sd_gsp_settings',
  'gst_itrCalcInputs',
  'gst_itrAdvanceTax',
  'gst_itrPresumptive',
];

const SYNC_PREFIXES = ['sd_bank_match_rules_'];
const EXCLUDED_KEYS = new Set([
  'sd_session_token',
  'sd_app_unlocked',
  'sd_local_role',
  'freegstbill_dismissedUpdate',
  'freegstbill_pwa_dismissed_at',
  'freegstbill_onboarded',
]);

function isSyncableKey(key) {
  if (!key || EXCLUDED_KEYS.has(key)) return false;
  if (SYNC_EXACT_KEYS.includes(key)) return true;
  return SYNC_PREFIXES.some((p) => key.startsWith(p));
}

function collectLocalPrefs() {
  const out = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!isSyncableKey(k)) continue;
      const v = localStorage.getItem(k);
      if (v !== null && v !== undefined) out[k] = v;
    }
  } catch { /* storage blocked */ }
  return out;
}

function buildHeaders() {
  const h = { 'Content-Type': 'application/json' };
  try {
    const tok = sessionStorage.getItem('sd_session_token') || '';
    if (tok) {
      h['Authorization'] = `Bearer ${tok}`;
      h['X-SD-Session'] = tok;
    }
  } catch { /* ignore */ }
  return h;
}

let _pushTimer = null;
let _lastPushedJson = '';
let _installed = false;

async function pushPrefsNow() {
  try {
    const data = collectLocalPrefs();
    const json = JSON.stringify(data);
    if (!json || json === '{}' || json === _lastPushedJson) return;
    const res = await fetch('/api/meta/clientPrefs', {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(),
      body: JSON.stringify({ value: data }),
    });
    if (res.ok) _lastPushedJson = json;
  } catch { /* offline / locked */ }
}

function schedulePush() {
  if (_pushTimer) clearTimeout(_pushTimer);
  _pushTimer = setTimeout(() => { pushPrefsNow(); }, 1800);
}

/**
 * Hydrate missing localStorage keys from server backup (fresh PC / post-restore),
 * then silently watch localStorage changes so every preference stays backed up.
 */
export function initClientPrefsSync(onHydrated) {
  if (_installed || typeof window === 'undefined' || !window.localStorage) return;
  _installed = true;

  // 1) Wrap localStorage.setItem & removeItem for automatic debounced backup
  try {
    const origSet = Storage.prototype.setItem;
    const origRemove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function patchedSet(key, value) {
      origSet.call(this, key, value);
      if (this === window.localStorage && isSyncableKey(key)) schedulePush();
    };
    Storage.prototype.removeItem = function patchedRemove(key) {
      origRemove.call(this, key);
      if (this === window.localStorage && isSyncableKey(key)) schedulePush();
    };
    window.addEventListener('beforeunload', () => {
      if (_pushTimer) {
        clearTimeout(_pushTimer);
        _pushTimer = null;
        pushPrefsNow();
      }
    });
  } catch { /* ignore patch failures */ }

  // 2) Pull server snapshot & hydrate any missing keys (new PC / after backup restore)
  (async () => {
    try {
      const res = await fetch('/api/meta/clientPrefs', {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: buildHeaders(),
      });
      if (!res.ok) return;
      const body = await res.json();
      const serverPrefs = body?.value && typeof body.value === 'object' ? body.value : {};
      let hydratedCount = 0;
      const origSet = Storage.prototype.setItem;
      for (const [k, v] of Object.entries(serverPrefs)) {
        if (!isSyncableKey(k) || typeof v !== 'string') continue;
        if (localStorage.getItem(k) === null) {
          origSet.call(localStorage, k, v);
          hydratedCount++;
        }
      }
      if (hydratedCount > 0 && typeof onHydrated === 'function') {
        try { onHydrated(hydratedCount); } catch { /* ignore */ }
      }
      // 3) Push merged snapshot so server always has the latest browser settings
      const merged = collectLocalPrefs();
      const mergedJson = JSON.stringify(merged);
      const serverJson = JSON.stringify(serverPrefs);
      _lastPushedJson = serverJson;
      if (mergedJson !== serverJson && Object.keys(merged).length > 0) {
        await pushPrefsNow();
      }
    } catch { /* server unavailable or locked at boot */ }
  })();
}
