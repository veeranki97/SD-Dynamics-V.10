import ChartSettingsPanel from './ChartSettingsPanel';
import AppearancePanel from './AppearancePanel';
import ActionProgressModal from './ActionProgressModal';
import EinvoiceSettingsPanel from './EinvoiceSettingsPanel';
import GlMappingPanel from './GlMappingPanel';
import { useState, useEffect, useRef } from 'react';
import {
  getProfile, saveProfile, exportAllData, importData, inspectBackup,
  getTermsTemplates, saveTermsTemplate, deleteTermsTemplate,
  getAllProfiles, saveBusinessProfile, deleteBusinessProfile,
  getInvoiceNumberSettings, saveInvoiceNumberSettings,
  getRegionMode, setRegionMode, getEnabledModules, setEnabledModules,
  getStockAlertSettings, saveStockAlertSettings,
  getInvoiceDisplayOptions, saveInvoiceDisplayOptions,
  getBackupsList, restoreBackup, triggerBackup, deleteBackup,
  getTrashedBills, restoreTrashedBill, purgeTrashedBill,
} from '../store';
import * as storeApi from '../store';
import { ensureToken, findOrCreateFolder, uploadJSON, uploadCompressedJSON, testDriveFolder } from '../services/googleDrive';
import {
  getCountryConfig, getStatesForCountry, validateTaxId, detectCountryFromBrowser,
  getCountriesForRegion, FEATURE_GROUPS, isModuleEnabled, getPaymentAccounts,
  createEmptyAccount, maskAccountNumber, reorderAccounts, setDefaultAccount, isValidUpiId,
} from '../utils';
import {
  Save, Upload, Download, Plus, Trash2, Edit3, Image as ImageIcon,
  PenTool, Cloud, CloudOff, Building2, Hash, RefreshCw, Save as SaveIcon,
} from 'lucide-react';
import { initGoogleDrive, isConnected, disconnect } from '../services/googleDrive';
import { toast } from './Toast';
import { confirmAction } from './ConfirmModal';
import PrintSettings from './PrintSettings';
import HelpButton from './HelpButton';
import PageHeader from './PageHeader';
import { ROLES, getLocalRole, setLocalRole } from '../utils/roles';

/* ─── Layout tokens (presentation only) ─── */
const S = {
  section: {
    padding: '1rem 1.15rem',
    marginBottom: '0.85rem',
    borderRadius: 10,
    border: '1px solid var(--border)',
    background: 'var(--card-bg, #fff)',
  },
  sectionTitle: {
    margin: '0 0 0.35rem',
    fontSize: '0.95rem',
    fontWeight: 650,
    letterSpacing: '-0.01em',
  },
  sectionDesc: {
    margin: '0 0 0.75rem',
    fontSize: '0.78rem',
    color: 'var(--text-muted)',
    lineHeight: 1.45,
  },
  formGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
    gap: '0.65rem 0.85rem',
  },
  fullWidth: { gridColumn: '1 / -1' },
  label: {
    display: 'block',
    fontSize: '0.75rem',
    fontWeight: 600,
    marginBottom: '0.2rem',
    color: 'var(--text)',
  },
  muted: { fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 },
  row: { display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' },
  between: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' },
  chipRow: { display: 'flex', gap: '0.35rem', flexWrap: 'wrap' },
  divider: { height: 1, background: 'var(--border)', margin: '0.85rem 0' },
};

const SETTINGS_TABS = [
  { id: 'company', label: 'Company profile', sections: ['section-company', 'section-profiles'] },
  { id: 'gst', label: 'GST & e-Invoice', sections: ['section-einvoice'] },
  { id: 'print', label: 'Invoice & print', sections: ['section-print', 'section-terms'] },
  { id: 'mail', label: 'Mail & templates', sections: ['section-email-tpl'] },
  { id: 'charts', label: 'Appearance & charts', sections: ['section-appearance', 'section-charts'] },
  { id: 'glmap', label: 'GL mapping', sections: ['section-gl-map'] },
  { id: 'backup', label: 'Backup & trash', sections: ['section-backups', 'section-cloud', 'section-data'] },
  { id: 'security', label: 'Security', sections: ['section-applock', 'section-updates'] },
  { id: 'modules', label: 'Modules & region', sections: ['section-modules', 'section-region'] },
];
const JUMP_NAV_SECTIONS = SETTINGS_TABS.flatMap((t) => t.sections.map((id) => [id, t.label]));

/* ─── Small panels ─── */

function LocalRolePanel() {
  const [role, setRole] = useState(getLocalRole());
  useEffect(() => {
    const on = () => setRole(getLocalRole());
    window.addEventListener('sd-role-changed', on);
    return () => window.removeEventListener('sd-role-changed', on);
  }, []);
  return (
    <div style={{ ...S.section, marginBottom: '0.65rem' }}>
      <h4 style={S.sectionTitle}>Local role (this PC)</h4>
      <p style={S.sectionDesc}>
        ERPNext-style access level for a shared office PC. Not multi-user login — switch role intentionally. Viewer is read-oriented; Owner has full control.
      </p>
      <div style={S.chipRow}>
        {ROLES.map((r) => (
          <button
            key={r.id}
            type="button"
            className={'btn btn-sm ' + (role === r.id ? 'btn-primary' : 'btn-secondary')}
            onClick={() => { setLocalRole(r.id); setRole(r.id); try { toast('Role: ' + r.label, 'success'); } catch (_) {} }}
            title={r.desc}
          >
            {r.label}
          </button>
        ))}
      </div>
      <p style={{ ...S.muted, marginTop: 8, marginBottom: 0 }}>
        Current: <strong>{(ROLES.find((x) => x.id === role) || {}).label || role}</strong>
      </p>
    </div>
  );
}

function GlEngineToggle() {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    storeApi.apiFetch('/api/meta/useGlEngine').then(d => setOn(!!d.value)).catch(() => {});
  }, []);
  const save = async (v) => {
    setBusy(true);
    try {
      await storeApi.apiFetch('/api/meta/useGlEngine', {
        method: 'POST',
        body: JSON.stringify({ value: !!v }),
      });
      setOn(!!v);
      try { toast(v ? 'GL engine ON' : 'GL engine OFF', 'success'); } catch (_) {}
    } catch {
      try { toast('Could not save GL engine setting', 'error'); } catch (_) {}
    }
    setBusy(false);
  };
  return (
    <div style={{ ...S.section, marginBottom: '0.65rem' }}>
      <h4 style={S.sectionTitle}>General Ledger engine</h4>
      <p style={S.sectionDesc}>
        When ON, documents post once to Chart of Accounts. Moved from Financial Books → GL Engine.
      </p>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
        <input type="checkbox" checked={on} disabled={busy} onChange={e => save(e.target.checked)} />
        Enable GL engine (recommended)
      </label>
    </div>
  );
}

function SmtpSettingsPanel() {
  const [form, setForm] = useState({ host: 'smtp.gmail.com', port: 465, user: '', pass: '', from: '', secure: true });
  const [configured, setConfigured] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        let j = null;
        try {
          j = await storeApi.apiFetch('/api/mail/settings');
        } catch (_) { /* fall through */ }
        if (!j) {
          const meta = await storeApi.apiFetch('/api/meta/smtp');
          const s = meta?.value || {};
          j = {
            host: s.host || 'smtp.gmail.com',
            port: s.port || 465,
            user: s.user || '',
            from: s.from || '',
            configured: !!(s.user && s.pass),
          };
        }
        setForm(f => ({
          ...f,
          host: j.host || f.host,
          port: j.port || 465,
          user: j.user || '',
          from: j.from || '',
          pass: '',
          secure: j.secure !== false,
        }));
        setConfigured(!!j.configured);
      } catch (e) {
        console.warn('[smtp] load', e.message);
      }
    })();
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        host: String(form.host || 'smtp.gmail.com').trim(),
        port: Number(form.port) || 465,
        secure: form.secure !== false,
        user: String(form.user || '').trim(),
        pass: form.pass,
        from: String(form.from || form.user || '').trim(),
      };

      let saved = false;
      try {
        const j = await storeApi.apiFetch('/api/mail/settings', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setConfigured(!!j?.configured);
        saved = true;
      } catch (e) {
        if (e.status && e.status !== 404) throw e;
      }

      let prevPass = '';
      try {
        const pj = await storeApi.apiFetch('/api/meta/smtp');
        prevPass = pj?.value?.pass || '';
      } catch (_) {}

      const value = {
        host: payload.host,
        port: payload.port,
        secure: payload.secure,
        user: payload.user,
        pass: payload.pass && String(payload.pass).length ? payload.pass : prevPass,
        from: payload.from,
      };
      await storeApi.apiFetch('/api/meta/smtp', {
        method: 'POST',
        body: JSON.stringify({ value }),
      });
      setConfigured(!!(value.user && value.pass));
      toast('SMTP settings saved locally (meta). PIN is a screen lock only — not encryption.', 'success');
      saved = true;
      if (!saved) throw new Error('Could not save SMTP');
    } catch (e) {
      toast(e.message || 'Failed to save SMTP', 'error');
    }
    setBusy(false);
  };

  return (
    <div style={{ ...S.section, marginTop: 8 }}>
      <h4 style={S.sectionTitle}>Email (SMTP) — payment reminders</h4>
      <p style={S.sectionDesc}>
        Gmail: enable 2FA → create an App password. Host <code>smtp.gmail.com</code>, port <code>465</code>.
        Stored on this PC only under meta (not cloud). Screen PIN does not encrypt these values.
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
        <label className="form-label" style={S.label}>Host
          <input className="form-input" value={form.host} onChange={e => setForm(f => ({ ...f, host: e.target.value }))} />
        </label>
        <label className="form-label" style={S.label}>Port
          <input className="form-input" type="number" value={form.port} onChange={e => setForm(f => ({ ...f, port: e.target.value }))} />
        </label>
        <label className="form-label" style={S.label}>User (email)
          <input className="form-input" value={form.user} onChange={e => setForm(f => ({ ...f, user: e.target.value }))} autoComplete="off" />
        </label>
        <label className="form-label" style={S.label}>App password
          <input className="form-input" type="password" value={form.pass} placeholder={configured ? '(unchanged if blank)' : ''} onChange={e => setForm(f => ({ ...f, pass: e.target.value }))} autoComplete="new-password" />
        </label>
        <label className="form-label" style={S.label}>From
          <input className="form-input" value={form.from} onChange={e => setForm(f => ({ ...f, from: e.target.value }))} />
        </label>
      </div>
      <div style={{ ...S.row, marginTop: 10 }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={save}>
          {busy ? 'Saving…' : 'Save SMTP'}
        </button>
        {configured && <span style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 600 }}>Configured</span>}
      </div>
    </div>
  );
}

function AppLockSettingsPanel() {
  const [status, setStatus] = useState({ enabled: false, configured: false, autoLockEnabled: true, autoLockMinutes: 15 });
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    try {
      const j = await storeApi.apiFetch('/api/app-lock/status');
      setStatus(j);
    } catch { /* ignore */ }
  };
  useEffect(() => { refresh(); }, []);

  const setPinLock = async () => {
    if (!/^\d{6}$|^\d{8}$/.test(pin)) {
      toast('PIN must be 6 or 8 digits', 'warning');
      return;
    }
    if (pin !== pin2) {
      toast('PINs do not match', 'warning');
      return;
    }
    setBusy(true);
    try {
      const j = await storeApi.apiFetch('/api/app-lock/set', {
        method: 'POST',
        body: JSON.stringify({ pin, currentPin: status.configured ? currentPin : undefined, autoLockEnabled: status.autoLockEnabled !== false, autoLockMinutes: status.autoLockMinutes || 15 }),
      });
      toast('App lock enabled', 'success');
      setPin(''); setPin2(''); setCurrentPin('');
      window.dispatchEvent(new CustomEvent('sd-app-lock-prefs', { detail: { enabled: true, autoLockEnabled: j.autoLockEnabled, autoLockMinutes: j.autoLockMinutes } }));
      await refresh();
    } catch (e) { toast(e.message || 'Could not set PIN', 'error'); }
    setBusy(false);
  };

  const disable = async () => {
    if (!pin) { toast('Enter current PIN to disable', 'warning'); return; }
    setBusy(true);
    try {
      await storeApi.apiFetch('/api/app-lock/disable', {
        method: 'POST',
        body: JSON.stringify({ pin }),
      });
      toast('App lock turned off', 'success');
      setPin(''); setPin2('');
      window.dispatchEvent(new CustomEvent('sd-app-lock-prefs', { detail: { enabled: false } }));
      await refresh();
    } catch (e) { toast(e.message || 'Incorrect PIN', 'error'); }
    setBusy(false);
  };

  const savePrefs = async (patch) => {
    const next = { ...status, ...patch };
    setStatus(next);
    try {
      await storeApi.apiFetch('/api/app-lock/prefs', {
        method: 'POST',
        body: JSON.stringify({ autoLockEnabled: next.autoLockEnabled, autoLockMinutes: next.autoLockMinutes }),
      });
      window.dispatchEvent(new CustomEvent('sd-app-lock-prefs', { detail: { autoLockEnabled: next.autoLockEnabled, autoLockMinutes: next.autoLockMinutes } }));
    } catch { /* ignore */ }
  };

  return (
    <div style={{ display: 'grid', gap: '0.6rem', maxWidth: 480 }}>
      <p style={{ ...S.muted, margin: 0 }}>
        Status: {status.enabled ? <strong style={{ color: 'var(--success, #15803d)' }}>On</strong> : <strong>Off</strong>}
        {status.configured ? ' · PIN saved in meta' : ''}
      </p>
      {status.configured && (
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={S.label}>Current PIN (required to change)</label>
          <input type="password" inputMode="numeric" className="form-input" maxLength={8} value={currentPin}
            onChange={e => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 8))} autoComplete="current-password" />
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={S.label}>New PIN (6 or 8 digits)</label>
          <input type="password" inputMode="numeric" className="form-input" maxLength={8} value={pin}
            onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} autoComplete="new-password" />
        </div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <label className="form-label" style={S.label}>Confirm PIN</label>
          <input type="password" inputMode="numeric" className="form-input" maxLength={8} value={pin2}
            onChange={e => setPin2(e.target.value.replace(/\D/g, '').slice(0, 8))} autoComplete="new-password" />
        </div>
      </div>
      <div style={S.chipRow}>
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={setPinLock}>
          {status.enabled ? 'Change PIN' : 'Enable lock'}
        </button>
        {status.enabled && (
          <>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={disable}>Turn off</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.dispatchEvent(new Event('sd-app-lock-now'))}>
              Lock now
            </button>
          </>
        )}
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', cursor: 'pointer' }}>
        <input type="checkbox" checked={status.autoLockEnabled !== false}
          onChange={e => savePrefs({ autoLockEnabled: e.target.checked })} />
        Auto-lock after idle
      </label>
      {status.autoLockEnabled !== false && (
        <div className="form-group" style={{ marginBottom: 0, maxWidth: 140 }}>
          <label className="form-label" style={S.label}>Idle minutes</label>
          <input type="number" className="form-input" min={1} max={120} value={status.autoLockMinutes || 15}
            onChange={e => savePrefs({ autoLockMinutes: Number(e.target.value) || 15 })} />
        </div>
      )}
      <div className="notice notice-info" style={{ marginTop: 2, padding: '0.55rem 0.75rem' }}>
        <span className="notice-icon">ℹ</span>
        <div style={{ fontSize: '0.75rem' }}>
          <p style={{ margin: '0 0 0.25rem' }}>
            <strong>Forgot PIN?</strong> Create an empty file named <code>RESET-PIN</code> next to the app (or <code>_system</code>), then open once. PIN clears; file is removed.
          </p>
          <p style={{ margin: 0 }}>PIN hash lives in <code>meta</code> only — never in backup/export JSON.</p>
        </div>
      </div>
    </div>
  );
}

/* ─── Main Settings View ─── */

export default function SettingsView({ onSaved }) {
  const [settingsSearch, setSettingsSearch] = useState('');
  const [profile, setProfile] = useState({
    businessName: '', address: '', state: '', gstin: '', pan: '',
    email: '', phone: '', bankName: '', accountNumber: '', ifsc: '',
    logo: '', logoHeight: 48, signature: '', stamp: '', stampHeight: 70, upiId: '', googleClientId: '', googleDriveFolder: 'GST Billing Invoices',
  });
  const [activeSection, setActiveSection] = useState(JUMP_NAV_SECTIONS[0]?.[0] || 'section-company');
  const [settingsTab, setSettingsTab] = useState('company');

  useEffect(() => {
    const q = settingsSearch.trim().toLowerCase();
    const tab = SETTINGS_TABS.find((t) => t.id === settingsTab);
    const allow = new Set(tab?.sections || []);
    document.querySelectorAll('[data-settings-section]').forEach((el) => {
      const id = el.getAttribute('data-settings-section') || el.id || '';
      const title = (el.querySelector('h3,h4,.section-title')?.textContent || '').toLowerCase();
      const text = (el.textContent || '').toLowerCase();
      const matchesSearch = !q || title.includes(q) || text.includes(q) || id.toLowerCase().includes(q);
      const matchesTab = allow.has(id) || allow.has(el.id);
      el.style.display = q ? (matchesSearch ? '' : 'none') : (matchesTab ? '' : 'none');
    });
  }, [settingsSearch, settingsTab]);

  const savedProfileRef = useRef(null);
  const [profileDirty, setProfileDirty] = useState(false);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [invNumSaved, setInvNumSaved] = useState(null);
  const [stockSaved, setStockSaved] = useState(null);
  const saveBarRef = useRef(null);
  const [saveBarH, setSaveBarH] = useState(48);
  const [updatingNow, setUpdatingNow] = useState(false);
  const [actProg, setActProg] = useState({ open: false, title: '', message: '', subNote: '', progress: 0, indeterminate: false, state: 'running' });

  useEffect(() => {
    const el = saveBarRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => setSaveBarH(el.offsetHeight || 48));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const markProfileSaved = (p) => {
    savedProfileRef.current = JSON.stringify(p);
    setProfileDirty(false);
  };

  useEffect(() => {
    if (savedProfileRef.current === null) return;
    setProfileDirty(JSON.stringify(profile) !== savedProfileRef.current);
  }, [profile]);

  useEffect(() => {
    const els = JUMP_NAV_SECTIONS
      .map(([id]) => document.getElementById(id))
      .filter(Boolean);
    if (!els.length) return;
    const io = new IntersectionObserver((entries) => {
      const visible = entries
        .filter(e => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (visible?.target?.id) setActiveSection(visible.target.id);
    }, {
      rootMargin: '-10% 0px -50% 0px',
      threshold: 0.01,
    });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, []);

  const [saving, setSaving] = useState(false);
  const [termsTemplates, setTermsTemplates] = useState([]);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [driveConnected, setDriveConnected] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [businessProfiles, setBusinessProfiles] = useState([]);
  const [invNumSettings, setInvNumSettings] = useState({
    format: 'branded', brandPrefix: '', separator: '/', showFinYear: true, startNumber: 1, padDigits: 4,
  });
  const [invNumSaving, setInvNumSaving] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [regionMode, setRegionModeState] = useState(getRegionMode());
  const [enabledModules, setEnabledModulesState] = useState(getEnabledModules());
  const [stockAlerts, setStockAlerts] = useState({ enabled: true, threshold: 5 });
  const [stockAlertsSaving, setStockAlertsSaving] = useState(false);

  const toggleModule = (moduleId) => {
    const next = { ...enabledModules, [moduleId]: !isModuleEnabled(moduleId, enabledModules) };
    setEnabledModulesState(next);
    setEnabledModules(next);
  };

  const resetModules = () => {
    setEnabledModulesState({});
    setEnabledModules({});
    toast('Reset to default — all features visible', 'success');
  };

  const fileInputRef = useRef(null);
  const logoInputRef = useRef(null);
  const sigInputRef = useRef(null);
  const companyFormRef = useRef(null);
  const visibleCountries = getCountriesForRegion(regionMode);

  const handleRegionChange = (mode) => {
    setRegionModeState(mode);
    setRegionMode(mode);
    toast(`Region preference: ${mode === 'india' ? 'India only' : mode === 'international' ? 'International only' : 'Both'}`, 'success');
  };

  useEffect(() => {
    import('../utils/printSettings').then(m => m.hydratePrintSettingsFromServer?.()).catch(() => {});
    import('../utils/chartPrefs').then(m => m.hydrateChartPrefsFromServer?.()).catch(() => {});
    getProfile().then((p) => {
      setProfile(p);
      savedProfileRef.current = JSON.stringify(p);
    }).catch(() => {}).finally(() => setProfileLoaded(true));
    loadTemplates();
    loadBusinessProfiles();
    setDriveConnected(isConnected());
    getInvoiceNumberSettings().then((v) => {
      setInvNumSettings(v);
      setInvNumSaved(JSON.stringify(v));
    });
    getStockAlertSettings().then((v) => {
      setStockAlerts(v);
      setStockSaved(JSON.stringify(v));
    }).catch(() => {});
  }, []);

  const loadTemplates = async () => setTermsTemplates(await getTermsTemplates());
  const loadBusinessProfiles = async () => setBusinessProfiles(await getAllProfiles());

  const handleChange = (e) => {
    const { name, value } = e.target;
    setProfile(prev => ({ ...prev, [name]: value }));
  };

  const [editingAccount, setEditingAccount] = useState(null);
  const [accountUpiWarning, setAccountUpiWarning] = useState('');

  const updateAccounts = (nextAccounts) => {
    const def = nextAccounts.find(a => a.isDefault) || nextAccounts[0];
    const next = {
      ...profile,
      paymentAccounts: nextAccounts,
      ...(def ? {
        bankName: def.bankName || '',
        accountNumber: def.accountNumber || '',
        ifsc: def.ifsc || '',
        swift: def.swift || '',
        upiId: def.upiId || '',
      } : {
        bankName: '',
        accountNumber: '',
        ifsc: '',
        swift: '',
        upiId: '',
      }),
    };
    setProfile(next);
    const bizId = next.id && next.id !== 'active_profile' ? next.id : (next.profileId || '');
    Promise.all([
      saveProfile(next),
      bizId ? saveBusinessProfile({ ...next, id: bizId }) : Promise.resolve(),
    ])
      .then(() => {
        markProfileSaved(next);
        if (onSaved) onSaved(next);
      })
      .catch((e) => {
        toast('Failed to save payment account: ' + (e?.message || 'error'), 'error');
      });
  };

  const openAddAccount = () => {
    const fresh = createEmptyAccount();
    const existing = getPaymentAccounts(profile);
    if (existing.length === 0) fresh.isDefault = true;
    setEditingAccount(fresh);
    setAccountUpiWarning('');
  };

  const openEditAccount = (acc) => {
    setEditingAccount({ ...acc });
    setAccountUpiWarning('');
  };

  const cancelAccount = () => { setEditingAccount(null); setAccountUpiWarning(''); };

  const saveAccountForm = () => {
    if (!editingAccount) return;
    const existing = getPaymentAccounts(profile).filter(a => a.id !== 'legacy');
    const idx = existing.findIndex(a => a.id === editingAccount.id);
    const next = idx >= 0 ? existing.map((a, i) => i === idx ? editingAccount : a) : [...existing, editingAccount];
    if (editingAccount.isDefault) {
      next.forEach(a => { if (a.id !== editingAccount.id) a.isDefault = false; });
    } else if (!next.some(a => a.isDefault) && next.length > 0) {
      next[0].isDefault = true;
    }
    updateAccounts(next);
    setEditingAccount(null);
    setAccountUpiWarning('');
    toast(idx >= 0 ? 'Account updated' : 'Account added', 'success');
  };

  const removeAccount = async (acc) => {
    if (!await confirmAction({
      title: `Delete payment account "${acc.label || acc.bankName || 'this account'}"?`,
      message: 'Existing invoices that used this account keep their frozen bank-detail snapshots (v1.10.19 invariant) — the PDFs stay exactly as printed.',
      confirmLabel: 'Delete account',
      tone: 'danger',
    })) return;
    const next = getPaymentAccounts(profile).filter(a => a.id !== 'legacy' && a.id !== acc.id);
    if (next.length > 0 && !next.some(a => a.isDefault)) next[0].isDefault = true;
    updateAccounts(next);
    toast('Account removed', 'success');
  };

  const markDefault = (acc) => {
    const next = setDefaultAccount(getPaymentAccounts(profile).filter(a => a.id !== 'legacy'), acc.id);
    updateAccounts(next);
    toast(`Default → ${acc.label || acc.bankName || 'account'}`, 'success');
  };

  const toggleAccountActive = (acc) => {
    const next = getPaymentAccounts(profile)
      .filter(a => a.id !== 'legacy')
      .map(a => a.id === acc.id ? { ...a, isActive: !(a.isActive !== false) } : a);
    updateAccounts(next);
  };

  const moveAccountIdx = (idx, delta) => {
    const list = getPaymentAccounts(profile).filter(a => a.id !== 'legacy');
    const next = reorderAccounts(list, idx, idx + delta);
    updateAccounts(next);
  };

  const importLegacyAsAccount = () => {
    const fresh = createEmptyAccount(profile.bankName || 'Default account');
    fresh.bankName = profile.bankName || '';
    fresh.accountNumber = profile.accountNumber || '';
    fresh.ifsc = profile.ifsc || '';
    fresh.swift = profile.swift || '';
    fresh.upiId = profile.upiId || '';
    fresh.isDefault = true;
    updateAccounts([fresh]);
    toast('Imported existing bank details as your first account', 'success');
  };

  const handleImageUpload = (field, e) => {
    const file = e.target.files?.[0];
    try { e.target.value = ''; } catch { /* ignore */ }
    if (!file) return;

    if (!file.type.startsWith('image/') && file.type !== '') {
      toast(`This doesn't look like an image (type: ${file.type || 'unknown'}). Try a PNG or JPEG.`, 'warning', 6000);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast(`Image is ${(file.size / 1024 / 1024).toFixed(1)}MB — over the 5MB cap. Try compressing at tinypng.com.`, 'warning', 6000);
      return;
    }

    if (file.type === 'image/svg+xml' || /\.svg$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setProfile(prev => ({ ...prev, [field]: ev.target.result }));
        toast(`${field === 'logo' ? 'Logo' : 'Signature'} uploaded — click Save Profile to keep it.`, 'success', 4000);
      };
      reader.onerror = () => toast('Could not read the SVG file.', 'error');
      reader.readAsDataURL(file);
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX = 1024;
      let { width, height } = img;
      if (!width || !height) {
        toast(`Image has zero dimensions — cannot use as logo.`, 'error');
        return;
      }
      if (width > MAX || height > MAX) {
        const ratio = MAX / Math.max(width, height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const preservesAlpha = /png|webp|svg/i.test(file.type) && field !== 'logo';
      const dataUrl = canvas.toDataURL(preservesAlpha ? 'image/png' : 'image/jpeg', 0.92);
      setProfile(prev => ({ ...prev, [field]: dataUrl }));
      toast(`${field === 'logo' ? 'Logo' : 'Signature'} uploaded — click Save Profile to keep it.`, 'success', 4000);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      toast(`Could not decode this image (type: ${file.type || 'unknown'}). If it's a HEIC from iPhone, share it as JPEG — in Photos: Share → Copy Photo → Files → paste, or set Camera Format = "Most Compatible".`, 'error', 10000);
    };
    img.src = url;
  };

  const removeImage = (field) => setProfile(prev => ({ ...prev, [field]: '' }));

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await saveProfile(profile);
      if (profile.logo || profile.signature) {
        try {
          const raw = localStorage.getItem('freegstbill_invoiceOptions');
          const opts = raw ? JSON.parse(raw) : {};
          if (profile.logo) opts.showLogo = true;
          if (profile.signature) opts.showSignature = true;
          localStorage.setItem('freegstbill_invoiceOptions', JSON.stringify(opts));
          try {
            const serverOpts = await getInvoiceDisplayOptions().catch(() => null);
            const merged = { ...(serverOpts || {}), ...opts };
            saveInvoiceDisplayOptions(merged).catch(() => {});
          } catch { /* server unreachable */ }
        } catch { /* localStorage blocked */ }
      }
      if (onSaved) onSaved(profile);
      markProfileSaved(profile);
      toast('Profile saved!', 'success');
    } catch { toast('Failed to save profile', 'error'); }
    finally { setSaving(false); }
  };

  const handleInvNumChange = (field, value) => {
    setInvNumSettings(prev => ({ ...prev, [field]: value }));
  };

  const handleSaveInvNumSettings = async () => {
    setInvNumSaving(true);
    try {
      await saveInvoiceNumberSettings(invNumSettings);
      setInvNumSaved(JSON.stringify(invNumSettings));
      toast('Invoice number settings saved!', 'success');
    } catch { toast('Failed to save settings', 'error'); }
    finally { setInvNumSaving(false); }
  };

  const invNumDirty = invNumSaved != null && JSON.stringify(invNumSettings) !== invNumSaved;
  const stockDirty = stockSaved != null && JSON.stringify(stockAlerts) !== stockSaved;
  const termsDirty = !!(editingTemplate && (editingTemplate.name || editingTemplate.content));
  const unsaved = [];
  if (profileDirty) unsaved.push('Company Details');
  if (invNumDirty) unsaved.push('Invoice Number Format');
  if (stockDirty) unsaved.push('Low-stock alerts');
  if (termsDirty) unsaved.push('Terms template');

  const discardAll = () => {
    if (savedProfileRef.current) setProfile(JSON.parse(savedProfileRef.current));
    if (invNumSaved) setInvNumSettings(JSON.parse(invNumSaved));
    if (stockSaved) setStockAlerts(JSON.parse(stockSaved));
    setEditingTemplate(null);
  };

  const saveAll = async () => {
    try {
      if (profileDirty) {
        setSaving(true);
        await saveProfile(profile);
        markProfileSaved(profile);
        if (onSaved) onSaved(profile);
      }
      if (invNumDirty) {
        setInvNumSaving(true);
        await saveInvoiceNumberSettings(invNumSettings);
        setInvNumSaved(JSON.stringify(invNumSettings));
      }
      if (stockDirty) {
        setStockAlertsSaving(true);
        await saveStockAlertSettings(stockAlerts);
        setStockSaved(JSON.stringify(stockAlerts));
      }
      if (termsDirty && editingTemplate) {
        await saveTermsTemplate(editingTemplate);
        setEditingTemplate(null);
        loadTemplates();
      }
      toast('All changes saved', 'success');
    } catch (e) {
      toast('Save failed: ' + (e.message || 'error'), 'error');
    } finally {
      setSaving(false);
      setInvNumSaving(false);
      setStockAlertsSaving(false);
    }
  };

  const handleSettingsUpdateNow = async () => {
    setUpdatingNow(true);
    setActProg({
      open: true,
      title: 'Updating SD Dynamics…',
      message: 'Installing the new version. The app closes and opens again by itself in about a minute.',
      subNote: 'Please do not close this window. Your books are kept as they are.',
      progress: 50,
      indeterminate: true,
      state: 'running',
    });
    try {
      const fn = storeApi.runUpdateNow;
      if (typeof fn === 'function') {
        const result = await fn();
        if (!result?.ok) {
          setActProg({ open: true, title: 'Update Failed', message: result?.error || 'Could not start updater.', progress: 100, indeterminate: false, state: 'error' });
          toast(`Update failed — ${result?.error || 'unknown'}`, 'error', 10000);
          setUpdatingNow(false);
          return;
        }
        // Keep the silent sliding blue bar visible while the updater swaps files and restarts the app automatically
        return;
      }
      setActProg(p => ({ ...p, open: false }));
      const data = await storeApi.apiFetch('/api/check-update');
      if (data.updateAvailable) {
        toast(`v${data.latest} available — open Control Panel → Update Now.`, 'info', 10000);
      } else {
        toast(data.error || 'No auto-updater in this build. Use Control Panel → Update Now.', 'warning', 8000);
      }
    } catch (e) {
      setActProg({ open: true, title: 'Update Failed', message: e.message || 'error', progress: 100, indeterminate: false, state: 'error' });
      toast('Update failed: ' + (e.message || 'error'), 'error');
    }
    setUpdatingNow(false);
  };

  const getInvNumPreview = () => {
    const s = invNumSettings;
    const pfx = s.brandPrefix || 'INV';
    const sep = s.separator || '/';
    const padded = String(s.startNumber || 1).padStart(s.padDigits || 4, '0');
    if (s.format === 'random') return `${pfx}${sep}A3X9K2`;
    if (s.showFinYear) {
      const yr = new Date().getFullYear();
      const ny = (yr + 1).toString().slice(-2);
      return `${pfx}${sep}${yr}-${ny}${sep}${padded}`;
    }
    return `${pfx}${sep}${padded}`;
  };

  const handleConnectDrive = async () => {
    if (!profile.googleClientId.trim()) {
      toast('Enter your Google OAuth Client ID first', 'warning');
      return;
    }
    setConnecting(true);
    try {
      const result = await initGoogleDrive(profile.googleClientId);
      if (result.success) {
        setDriveConnected(true);
        toast('Connected to Google Drive!', 'success');
      } else {
        toast('Failed: ' + (result.error || 'Unknown error'), 'error');
      }
    } catch (err) {
      toast('Connection failed: ' + err.message, 'error');
    }
    setConnecting(false);
  };

  const handleDisconnectDrive = () => {
    disconnect();
    setDriveConnected(false);
    toast('Disconnected from Google Drive', 'info');
  };

  const ALL_BACKUP_PARTS = [
    { id: 'profile', label: 'Active business profile', hint: 'Name, address, GSTIN, bank, logo, signature' },
    { id: 'profiles', label: 'All business profiles', hint: 'Multi-business switcher entries' },
    { id: 'bills', label: 'Invoices / bills', hint: 'Tax invoices, proforma, credit notes, etc.' },
    { id: 'clients', label: 'Clients', hint: 'Saved client directory' },
    { id: 'products', label: 'Products / Inventory', hint: 'Product catalog with HSN, rate, stock' },
    { id: 'expenses', label: 'Expenses', hint: 'Expense tracker entries' },
    { id: 'purchases', label: 'Purchase bills', hint: 'Vendor bills used for ITC' },
    { id: 'recurring', label: 'Recurring invoices', hint: 'Auto-billing schedule entries' },
    { id: 'receipts', label: 'Receipts', hint: 'Payment receipts' },
    { id: 'termsTemplates', label: 'Terms templates', hint: 'Reusable T&C library' },
    { id: 'meta', label: 'App settings', hint: 'Region, modules, invoice number format, display options' },
    { id: 'localStorage', label: 'Local preferences', hint: 'Custom units, theme, last region preference' },
  ];

  const [showExportModal, setShowExportModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [exportSel, setExportSel] = useState(() => Object.fromEntries(ALL_BACKUP_PARTS.map(p => [p.id, true])));
  const [importSel, setImportSel] = useState(() => Object.fromEntries(ALL_BACKUP_PARTS.map(p => [p.id, true])));
  const [importInspection, setImportInspection] = useState(null);
  const [importJsonText, setImportJsonText] = useState('');
  const [exportToDrive, setExportToDrive] = useState(false);
  const [drivePending, setDrivePending] = useState(false);

  const toggleExport = (id) => setExportSel(prev => ({ ...prev, [id]: !prev[id] }));
  const toggleImport = (id) => setImportSel(prev => ({ ...prev, [id]: !prev[id] }));
  const exportToggleAll = (val) => setExportSel(Object.fromEntries(ALL_BACKUP_PARTS.map(p => [p.id, val])));
  const importToggleAll = (val) => setImportSel(Object.fromEntries(ALL_BACKUP_PARTS.map(p => [p.id, val])));

  const runExport = async () => {
    try {
      const json = await exportAllData(exportSel);
      const fileName = `freegstbill-backup-${new Date().toISOString().split('T')[0]}.json`;
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileName; a.click();
      URL.revokeObjectURL(url);

      if (exportToDrive) {
        if (!profile?.googleClientId) {
          toast('Google Drive not configured. Set Google Client ID in Settings to enable Drive backups.', 'warning');
        } else {
          setDrivePending(true);
          const ok = await ensureToken(profile.googleClientId);
          if (!ok) { toast('Drive auth failed — backup downloaded locally only', 'warning'); }
          else {
            const folderName = (profile.googleDriveFolder || 'GST Billing Invoices') + ' - Backups';
            const folderId = await findOrCreateFolder(folderName);
            const result = await uploadCompressedJSON(fileName, json, folderId);
            const savedPct = result.origBytes > 0 && result.compressedBytes
              ? Math.round((1 - result.compressedBytes / result.origBytes) * 100)
              : 0;
            toast(`Saved to Drive — ${result.name}${savedPct > 0 ? ` (${savedPct}% compressed)` : ''}`, 'success');
          }
          setDrivePending(false);
        }
      }

      try { markBackupDone(); } catch {} toast('Backup downloaded', 'success');
      setShowExportModal(false);
    } catch (err) {
      console.error(err);
      toast('Export failed: ' + (err.message || 'unknown error'), 'error');
      setDrivePending(false);
    }
  };

  const handleImportPick = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const inspection = inspectBackup(text);
      if (!inspection.valid) { toast("This file doesn't look like a Free GST Billing backup.", 'error'); return; }
      setImportInspection(inspection);
      setImportJsonText(text);
      const auto = {};
      ALL_BACKUP_PARTS.forEach(p => { auto[p.id] = (inspection.counts[p.id] || 0) > 0; });
      setImportSel(auto);
      setShowImportModal(true);
    } catch { toast('Could not read the file', 'error'); }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const runImport = async () => {
    try {
      const result = await importData(importJsonText, importSel);
      const parts = [];
      if (result.billCount) parts.push(`${result.billCount} invoice(s)`);
      if (result.hasProfile) parts.push('profile');
      if (result.templateCount) parts.push(`${result.templateCount} template(s)`);
      if (result.clientCount) parts.push(`${result.clientCount} client(s)`);
      if (result.productCount) parts.push(`${result.productCount} product(s)`);
      toast(parts.length ? `Restored: ${parts.join(', ')}` : 'Restore complete', 'success');
      if (importSel.profile) { const p = await getProfile(); setProfile(p); if (onSaved) onSaved(p); }
      if (importSel.termsTemplates) loadTemplates();
      if (importSel.profiles) loadBusinessProfiles();
      setShowImportModal(false);
      setImportInspection(null);
      setImportJsonText('');
    } catch (err) {
      console.error(err);
      toast('Import failed: ' + (err.message || 'unknown error'), 'error');
    }
  };

  const handleSaveTemplate = async () => {
    if (!editingTemplate.name.trim()) { toast('Name required', 'warning'); return; }
    await saveTermsTemplate({ ...editingTemplate });
    toast('Template saved!', 'success');
    setEditingTemplate(null);
    loadTemplates();
  };

  const handleDeleteTemplate = async (id) => {
    if (await confirmAction({
      title: 'Delete this template?',
      message: 'Existing invoices that used this Terms preset keep their text — this only removes the reusable template.',
      confirmLabel: 'Delete',
      tone: 'danger',
    })) { await deleteTermsTemplate(id); toast('Deleted', 'success'); loadTemplates(); }
  };

  const findMatchingProfile = (target) => {
    const tGstin = String(target?.gstin || '').trim().toUpperCase();
    const tName = String(target?.businessName || '').trim().toLowerCase();
    if (tGstin) {
      const byGstin = businessProfiles.find(bp => String(bp.gstin || '').trim().toUpperCase() === tGstin);
      if (byGstin) return byGstin;
    }
    return businessProfiles.find(bp => String(bp.businessName || '').trim().toLowerCase() === tName);
  };

  const handleSaveAsProfile = async () => {
    if (!profile.businessName.trim()) { toast('Business name required', 'warning'); return; }
    const existing = findMatchingProfile(profile);
    const saved = await saveBusinessProfile({ ...profile, id: existing?.id || ('biz_' + Date.now()) });
    if (saved?.id) {
      const next = { ...profile, id: saved.id };
      setProfile(next);
      await saveProfile(next);
      if (onSaved) onSaved(next);
    }
    toast(existing ? 'Profile updated!' : 'Profile saved!', 'success');
    loadBusinessProfiles();
  };

  const handleLoadProfile = async (bp) => {
    if (profile.businessName?.trim()) {
      const existing = findMatchingProfile(profile);
      await saveBusinessProfile({ ...profile, id: existing?.id || ('biz_' + Date.now()) });
    }
    const loaded = { ...bp };
    setProfile(loaded);
    await saveProfile(loaded);
    markProfileSaved(loaded);
    if (onSaved) onSaved(loaded);
    loadBusinessProfiles();
    toast(`Switched to ${bp.businessName}`, 'success');
  };

  const handleDeleteProfile = async (id) => {
    if (await confirmAction({
      title: 'Delete this saved business profile?',
      message: 'Invoices already saved under this profile stay untouched. Only removes the profile from your saved list.',
      confirmLabel: 'Delete profile',
      tone: 'danger',
    })) {
      await deleteBusinessProfile(id);
      toast('Profile deleted', 'success');
      loadBusinessProfiles();
    }
  };

  const handleAddNewProfile = () => {
    setProfile({
      businessName: '', address: '', city: '', state: '', pin: '', country: detectCountryFromBrowser(),
      gstin: '', pan: '', email: '', phone: '', bankName: '', accountNumber: '', ifsc: '', swift: '',
      logo: '', logoHeight: 48, signature: '', upiId: '', googleClientId: '', googleDriveFolder: 'GST Billing Invoices',
    });
    setTaxIdWarning('');
    companyFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const [taxIdWarning, setTaxIdWarning] = useState('');
  const handleTaxIdBlur = () => {
    const result = validateTaxId(profile.country, profile.gstin);
    setTaxIdWarning(result.ok ? '' : result.message);
  };

  return (
    <div className="settings-container" style={{ maxWidth: 920, margin: '0 auto' }}>
      {/* Sticky save bar */}
      <div
        ref={saveBarRef}
        className="settings-savebar"
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 40,
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          flexWrap: 'wrap',
          padding: '0.5rem 0.85rem',
          borderBottom: unsaved.length ? '2px solid #f59e0b' : '1px solid var(--border)',
          background: unsaved.length ? 'rgba(245, 158, 11, 0.1)' : 'var(--card-bg, #fff)',
          boxShadow: '0 2px 10px rgba(15, 23, 42, 0.06)',
          borderRadius: '0 0 8px 8px',
          marginBottom: 8,
        }}
      >
        <span
          style={{
            flex: '1 1 180px',
            fontSize: '0.8rem',
            fontWeight: 600,
            color: unsaved.length ? '#b45309' : '#059669',
          }}
          title="Features, Region, Print & bank accounts still save as you change them."
        >
          {unsaved.length ? <>● Unsaved: {unsaved.join(', ')}</> : '✓ All changes saved'}
        </span>
        {unsaved.length > 0 && (
          <button type="button" className="btn btn-sm" onClick={discardAll}>Discard</button>
        )}
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={saving || invNumSaving || stockAlertsSaving || !unsaved.length}
          onClick={saveAll}
        >
          <Save size={14} /> {saving || invNumSaving || stockAlertsSaving ? 'Saving…' : 'Save all'}
        </button>
      </div>

      {/* Search + header */}
      <div style={{ marginBottom: 10 }}>
        <input
          type="search"
          className="form-input"
          placeholder="Search settings…"
          value={settingsSearch}
          onChange={(e) => setSettingsSearch(e.target.value)}
          aria-label="Search settings"
          style={{ maxWidth: 360 }}
        />
      </div>

      <PageHeader
        icon="⚙"
        title="Settings"
        subtitle="Business profile, branding, integrations and data"
        meta={`${JUMP_NAV_SECTIONS.length} sections`}
      >
        <HelpButton title="Settings — how to use">
          <ul style={{ paddingLeft: '1.1rem', margin: 0, fontSize: '0.85rem' }}>
            <li><strong>Company Details</strong> — header block on every invoice. GSTIN drives place-of-supply.</li>
            <li><strong>Multi-business profiles</strong> — Save as Profile; switch from the invoice generator.</li>
            <li><strong>Payment Accounts</strong> — multiple bank / UPI; ⭐ is default. Inline changes auto-save.</li>
            <li><strong>Invoice Number</strong> — brand prefix, FY suffix, padding. Live preview.</li>
            <li><strong>Print Settings</strong> — templates, colors, watermark, thermal size.</li>
            <li><strong>Backup</strong> — daily snapshots 30 days; trash keeps deleted invoices 30 days.</li>
            <li><strong>Google Drive</strong> — optional auto-upload of backups.</li>
            <li><strong>Import / Export</strong> — full JSON backup portability.</li>
          </ul>
        </HelpButton>
      </PageHeader>

      {/* Jump nav */}
      <nav
        className="settings-jumpnav"
        aria-label="Settings sections"
        style={{
          position: 'sticky',
          top: saveBarH + 4,
          zIndex: 30,
          background: 'rgba(var(--card-bg-rgb, 255, 255, 255), 0.9)',
          backdropFilter: 'saturate(1.4) blur(10px)',
          WebkitBackdropFilter: 'saturate(1.4) blur(10px)',
          border: '1px solid var(--border)',
          borderRadius: 10,
          padding: '0.4rem 0.55rem',
          marginBottom: '0.85rem',
          display: 'flex',
          gap: '0.3rem',
          flexWrap: 'nowrap',
          alignItems: 'center',
          overflowX: 'auto',
          scrollbarWidth: 'thin',
        }}
      >
        <span style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginRight: 4, flexShrink: 0 }}>
          Jump
        </span>
        {SETTINGS_TABS.map((tab) => {
          const active = settingsTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSettingsTab(tab.id);
                const first = tab.sections[0];
                if (first) {
                  setActiveSection(first);
                  const el = document.getElementById(first);
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }}
              style={{
                fontSize: '0.74rem',
                padding: '0.32rem 0.65rem',
                borderRadius: 999,
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
                background: active ? 'var(--primary)' : 'var(--bg-secondary)',
                color: active ? '#fff' : 'var(--text)',
                border: active ? '1px solid transparent' : '1px solid var(--border)',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>

        {/* ── Company Details ── */}
        <form
          id="section-company"
          data-settings-section="section-company"
          data-setup-anchor="1"
          onSubmit={handleSave}
          ref={companyFormRef}
          style={{
            ...S.section,
            order: 1,
            opacity: profileLoaded ? 1 : 0.65,
            pointerEvents: profileLoaded ? 'auto' : 'none',
          }}
        >
          {!profileLoaded && (
            <p style={{ ...S.muted, marginBottom: 8 }}>Loading company details…</p>
          )}
          <h3 style={S.sectionTitle}>Company Details</h3>
          {(() => {
            const cc = getCountryConfig(profile.country);
            return (
              <div style={S.formGrid}>
                <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Business Name *</label>
                  <input required type="text" name="businessName" className="form-input" value={profile.businessName} onChange={handleChange} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Country</label>
                  <select name="country" className="form-input" value={profile.country || 'India'} onChange={handleChange}>
                    {profile.country && !visibleCountries.some(c => c.name === profile.country) && (
                      <option value={profile.country}>{profile.country}</option>
                    )}
                    {visibleCountries.map(c => <option key={c.code} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
                <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Address</label>
                  <textarea rows="2" name="address" className="form-input" value={profile.address} onChange={handleChange} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>City</label>
                  <input type="text" name="city" className="form-input" value={profile.city || ''} onChange={handleChange} placeholder="e.g. Mumbai" />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>{cc.postalLabel}</label>
                  <input type="text" name="pin" className="form-input" value={profile.pin || ''} onChange={handleChange} placeholder={cc.postalLabel} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>{cc.stateLabel}</label>
                  {(() => {
                    const stateOpts = getStatesForCountry(profile.country || 'India');
                    return stateOpts.length > 0 ? (
                      <select name="state" className="form-input" value={profile.state} onChange={handleChange}>
                        <option value="">Select {cc.stateLabel}</option>
                        {stateOpts.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : (
                      <input type="text" name="state" className="form-input" value={profile.state || ''} onChange={handleChange} placeholder={cc.stateLabel} />
                    );
                  })()}
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>{cc.taxIdLabel}</label>
                  <input
                    type="text"
                    name="gstin"
                    className="form-input"
                    style={taxIdWarning ? { borderColor: '#f59e0b' } : undefined}
                    value={profile.gstin}
                    onChange={(e) => { handleChange(e); if (taxIdWarning) setTaxIdWarning(''); }}
                    onBlur={handleTaxIdBlur}
                    placeholder={cc.taxIdPlaceholder}
                    maxLength={20}
                  />
                  {taxIdWarning && <small style={{ color: '#d97706', fontSize: '0.68rem', display: 'block', marginTop: 2 }}>⚠ {taxIdWarning}</small>}
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Email</label>
                  <input type="email" name="email" className="form-input" value={profile.email} onChange={handleChange} />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Phone</label>
                  <input type="text" name="phone" className="form-input" value={profile.phone} onChange={handleChange} />
                </div>

                {(profile.country || 'India') === 'India' && (
                  <div style={{
                    ...S.fullWidth,
                    background: 'var(--bg-secondary)',
                    padding: '0.7rem 0.85rem',
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                  }}>
                    <label className="form-label" style={{ ...S.label, marginBottom: 6 }}>GSTR filing details (GSTR-1 / GSTR-3B JSON export)</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <input type="checkbox" id="aato-above-5cr" name="aatoAbove5Cr"
                        checked={!!profile.aatoAbove5Cr}
                        onChange={(e) => setProfile(p => ({ ...p, aatoAbove5Cr: e.target.checked }))} />
                      <label htmlFor="aato-above-5cr" style={{ fontSize: '0.78rem', margin: 0 }}>
                        Aggregate turnover (AATO) is <strong>above ₹5 crore</strong>
                      </label>
                    </div>
                    <p style={{ ...S.muted, margin: '0 0 0.5rem' }}>
                      HSN rule — <strong>{profile.aatoAbove5Cr ? '6-digit' : '4-digit'}</strong> minimum. Portal blocks short HSN since Jan 2025.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <div>
                        <label className="form-label" style={{ ...S.label, fontSize: '0.7rem' }}>Prev FY turnover (₹) — JSON <code>gt</code></label>
                        <input type="number" min="0" step="1" name="prevFYTurnover" className="form-input"
                          value={profile.prevFYTurnover ?? ''} onChange={handleChange} placeholder="e.g. 5000000" />
                      </div>
                      <div>
                        <label className="form-label" style={{ ...S.label, fontSize: '0.7rem' }}>Current FY so far (₹) — JSON <code>cur_gt</code></label>
                        <input type="number" min="0" step="1" name="currentFYTurnover" className="form-input"
                          value={profile.currentFYTurnover ?? ''} onChange={handleChange} placeholder="e.g. 1200000" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Payment Accounts */}
          {(() => {
            const bankCC = getCountryConfig(profile.country);
            const isIndia = (profile.country || 'India') === 'India';
            const accounts = (profile.paymentAccounts || []).filter(a => a && a.id !== 'legacy');
            const hasLegacyFlat = !accounts.length && (profile.bankName || profile.accountNumber || profile.ifsc || profile.swift || profile.upiId);
            return (
              <>
                <div style={{ ...S.between, marginTop: '1.15rem', marginBottom: 6 }}>
                  <div>
                    <h3 style={{ ...S.sectionTitle, marginBottom: 2 }}>Payment Accounts</h3>
                    <p style={{ ...S.muted, margin: 0 }}>Multiple bank / UPI. ⭐ default is preselected on new invoices. Changes auto-save.</p>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={openAddAccount}>
                    <Plus size={14} /> Add account
                  </button>
                </div>

                {hasLegacyFlat && (
                  <div className="notice notice-warn" style={{ marginTop: 6, marginBottom: 6, padding: '0.55rem 0.75rem' }}>
                    <span className="notice-icon">📋</span>
                    <div style={{ flex: 1, fontSize: '0.78rem' }}>
                      <strong>Existing bank details found.</strong> Import them as the first Payment Account.
                      <div style={{ marginTop: 6 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={importLegacyAsAccount}>
                          Import & continue →
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {accounts.length === 0 && !hasLegacyFlat && (
                  <div className="surface-card" style={{ marginTop: 6, textAlign: 'center', padding: '1rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    No payment accounts yet. Add the first — it is auto-marked ⭐ Primary.
                  </div>
                )}

                {accounts.length > 0 && (
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {accounts.map((a, idx) => (
                      <div
                        key={a.id}
                        className="surface-card"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          flexWrap: 'wrap',
                          padding: '0.55rem 0.75rem',
                          opacity: a.isActive === false ? 0.55 : 1,
                        }}
                      >
                        <div style={{ flex: 1, minWidth: 200 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            {a.isDefault && <span title="Default" style={{ fontSize: '0.9rem' }}>⭐</span>}
                            <strong style={{ fontSize: '0.85rem' }}>{a.label || a.bankName || 'Untitled account'}</strong>
                            {a.isActive === false && <span className="status-pill" style={{ '--pill-color': 'var(--text-muted)', fontSize: '0.65rem' }}>Inactive</span>}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2, lineHeight: 1.45 }}>
                            {a.bankName && <span>{a.bankName} · </span>}
                            {a.accountNumber && <span>A/C {maskAccountNumber(a.accountNumber)} · </span>}
                            {a.ifsc && <span>{bankCC.bankLabel || 'IFSC'} {a.ifsc}</span>}
                            {a.swift && <span> · SWIFT {a.swift}</span>}
                            {a.upiId && <span> · 📱 {a.upiId}</span>}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                          {!a.isDefault && (
                            <button type="button" className="icon-btn" onClick={() => markDefault(a)} title="Set as default">⭐</button>
                          )}
                          <button type="button" className="icon-btn" onClick={() => moveAccountIdx(idx, -1)} disabled={idx === 0} title="Move up">↑</button>
                          <button type="button" className="icon-btn" onClick={() => moveAccountIdx(idx, 1)} disabled={idx === accounts.length - 1} title="Move down">↓</button>
                          <button type="button" className="icon-btn" onClick={() => toggleAccountActive(a)} title={a.isActive === false ? 'Activate' : 'Deactivate'}>
                            {a.isActive === false ? '✓' : '∅'}
                          </button>
                          <button type="button" className="icon-btn icon-btn-blue" onClick={() => openEditAccount(a)} title="Edit"><Edit3 size={14} /></button>
                          <button type="button" className="icon-btn icon-btn-red" onClick={() => removeAccount(a)} title="Delete"><Trash2 size={14} /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {isIndia && (
                  <div className="form-group" style={{ marginTop: 10, maxWidth: 280, marginBottom: 0 }}>
                    <label className="form-label" style={S.label}>PAN Number (business-level)</label>
                    <input type="text" name="pan" className="form-input" value={profile.pan || ''} onChange={handleChange} placeholder="e.g. AAAAA1234A" maxLength={10} />
                  </div>
                )}

                {editingAccount && (
                  <div className="modal-overlay" onClick={cancelAccount}>
                    <div className="modal-content" style={{ maxWidth: 540 }} onClick={e => e.stopPropagation()}>
                      <h3 style={{ ...S.sectionTitle, marginTop: 0 }}>
                        {getPaymentAccounts(profile).some(a => a.id === editingAccount.id) ? 'Edit account' : 'Add account'}
                      </h3>
                      <div style={S.formGrid}>
                        <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>Label</label>
                          <input type="text" className="form-input" value={editingAccount.label}
                            onChange={e => setEditingAccount(a => ({ ...a, label: e.target.value }))}
                            placeholder="e.g. HDFC Current — 1234" />
                        </div>
                        <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>Account Holder Name <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '0.7rem' }}>(printed on cheque)</span></label>
                          <input type="text" className="form-input" value={editingAccount.accountHolderName || ''}
                            onChange={e => setEditingAccount(a => ({ ...a, accountHolderName: e.target.value }))}
                            placeholder={`Leave blank to use "${profile.businessName || 'Business Name'}"`} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>Bank Name</label>
                          <input type="text" className="form-input" value={editingAccount.bankName}
                            onChange={e => setEditingAccount(a => ({ ...a, bankName: e.target.value }))} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>Account Type</label>
                          <select className="form-input" value={editingAccount.accountType || ''}
                            onChange={e => setEditingAccount(a => ({ ...a, accountType: e.target.value }))}>
                            <option value="">— Not specified —</option>
                            <option value="savings">Savings Account</option>
                            <option value="current">Current Account</option>
                            <option value="cc">Cash Credit (CC)</option>
                            <option value="od">Overdraft (OD)</option>
                            <option value="nre">NRE Account</option>
                            <option value="nro">NRO Account</option>
                          </select>
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>Account Number {!isIndia && '/ IBAN'}</label>
                          <input type="text" className="form-input" value={editingAccount.accountNumber}
                            onChange={e => setEditingAccount(a => ({ ...a, accountNumber: e.target.value }))} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>{bankCC.bankLabel || 'IFSC Code'}</label>
                          <input type="text" className="form-input" value={editingAccount.ifsc}
                            onChange={e => setEditingAccount(a => ({ ...a, ifsc: e.target.value }))}
                            placeholder={bankCC.bankLabel} />
                        </div>
                        <div className="form-group" style={{ marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>SWIFT / BIC</label>
                          <input type="text" className="form-input" value={editingAccount.swift}
                            onChange={e => setEditingAccount(a => ({ ...a, swift: e.target.value }))}
                            placeholder="e.g. HDFCINBB" />
                        </div>
                        <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>UPI ID</label>
                          <input type="text" className="form-input"
                            style={accountUpiWarning ? { borderColor: '#f59e0b' } : undefined}
                            value={editingAccount.upiId}
                            onChange={e => { setEditingAccount(a => ({ ...a, upiId: e.target.value })); if (accountUpiWarning) setAccountUpiWarning(''); }}
                            onBlur={() => {
                              const v = (editingAccount.upiId || '').trim();
                              setAccountUpiWarning(v && !isValidUpiId(v) ? "Doesn't look like a UPI ID. Expected like merchant@hdfcbank or 9876543210@paytm." : '');
                            }}
                            placeholder="e.g. yourbusiness@hdfcbank" />
                          {accountUpiWarning && <small style={{ color: '#d97706', fontSize: '0.68rem', display: 'block', marginTop: 2 }}>⚠ {accountUpiWarning}</small>}
                        </div>
                        <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                          <label className="form-label" style={S.label}>Internal notes (not printed)</label>
                          <textarea rows="2" className="form-input" value={editingAccount.notes}
                            onChange={e => setEditingAccount(a => ({ ...a, notes: e.target.value }))}
                            placeholder="e.g. Use for export clients only" />
                        </div>
                        <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', cursor: 'pointer' }}>
                            <input type="checkbox" checked={!!editingAccount.isDefault}
                              onChange={e => setEditingAccount(a => ({ ...a, isDefault: e.target.checked }))}
                              style={{ width: 15, height: 15, accentColor: 'var(--primary)' }} />
                            <span><strong>⭐ Set as default</strong> — preselected on every new invoice</span>
                          </label>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={cancelAccount}>Cancel</button>
                        <button type="button" className="btn btn-primary btn-sm" onClick={saveAccountForm}>
                          <Save size={14} /> Save account
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </>
            );
          })()}

          {/* Invoice Number Format */}
          <h3 style={{ ...S.sectionTitle, marginTop: '1.15rem' }}>
            <Hash size={16} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 5 }} />
            Invoice Number Format
          </h3>
          <div style={{
            background: 'var(--bg-card, var(--bg-secondary))',
            border: '1px solid var(--border)',
            borderRadius: 8,
            padding: '0.55rem 0.85rem',
            marginBottom: 8,
          }}>
            <p style={{ ...S.muted, margin: '0 0 2px' }}>Preview</p>
            <p style={{ fontSize: '1rem', fontWeight: 700, fontFamily: 'monospace', color: 'var(--accent, var(--primary))', margin: 0 }}>
              {getInvNumPreview()}
            </p>
          </div>
          <div style={{ marginBottom: 8 }}>
            <label className="form-label" style={S.label}>Format Style</label>
            <div style={S.chipRow}>
              {[
                { id: 'branded', label: 'Branded Sequential', desc: 'PREFIX/2026-27/0001' },
                { id: 'sequential', label: 'Simple Sequential', desc: 'PREFIX/0001' },
                { id: 'random', label: 'Random', desc: 'PREFIX/A3X9K2' },
              ].map(f => (
                <button
                  key={f.id}
                  type="button"
                  className={`type-chip ${invNumSettings.format === f.id ? 'type-chip-active' : ''}`}
                  onClick={() => {
                    const updates = { format: f.id };
                    if (f.id === 'sequential') updates.showFinYear = false;
                    if (f.id === 'branded') updates.showFinYear = true;
                    setInvNumSettings(prev => ({ ...prev, ...updates }));
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <details style={{ border: '1px solid var(--border)', borderRadius: 8, background: 'var(--bg-secondary)', marginBottom: 8 }}>
            <summary style={{ padding: '0.5rem 0.75rem', cursor: 'pointer', fontSize: '0.78rem', fontWeight: 600 }}>
              Customize prefix, separator & padding
              <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: 6 }}>(defaults fine for most)</span>
            </summary>
            <div style={{ ...S.formGrid, padding: '0.6rem 0.75rem 0.75rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={S.label}>Brand Prefix</label>
                <input type="text" className="form-input" value={invNumSettings.brandPrefix}
                  onChange={e => handleInvNumChange('brandPrefix', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                  placeholder="e.g. ACME (empty → INV/EST/CN)" maxLength={10} />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={S.label}>Separator</label>
                <div style={S.chipRow}>
                  {['/', '-', '#'].map(sep => (
                    <button key={sep} type="button"
                      className={`type-chip ${invNumSettings.separator === sep ? 'type-chip-active' : ''}`}
                      style={{ minWidth: 40, fontFamily: 'monospace', fontWeight: 700 }}
                      onClick={() => handleInvNumChange('separator', sep)}>
                      {sep}
                    </button>
                  ))}
                </div>
              </div>
              {invNumSettings.format !== 'random' && (
                <>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={S.label}>Include Financial Year</label>
                    <div style={{ ...S.chipRow, marginTop: 2 }}>
                      <button type="button" className={`type-chip ${invNumSettings.showFinYear ? 'type-chip-active' : ''}`}
                        onClick={() => handleInvNumChange('showFinYear', true)}>Yes</button>
                      <button type="button" className={`type-chip ${!invNumSettings.showFinYear ? 'type-chip-active' : ''}`}
                        onClick={() => handleInvNumChange('showFinYear', false)}>No</button>
                    </div>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={S.label}>Number Padding</label>
                    <select className="form-input" value={invNumSettings.padDigits}
                      onChange={e => handleInvNumChange('padDigits', Number(e.target.value))}>
                      <option value={3}>3 digits (001)</option>
                      <option value={4}>4 digits (0001)</option>
                      <option value={5}>5 digits (00001)</option>
                      <option value={6}>6 digits (000001)</option>
                    </select>
                  </div>
                </>
              )}
            </div>
          </details>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveInvNumSettings} disabled={invNumSaving}>
              <Save size={14} /> {invNumSaving ? 'Saving…' : 'Save Number Format'}
            </button>
          </div>

          {/* Branding */}
          <h3 style={{ ...S.sectionTitle, marginTop: '1.15rem' }}>Branding</h3>
          <div style={S.formGrid}>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={S.label}>Business Logo</label>
              <div className="upload-area">
                {profile.logo ? (
                  <div className="logo-upload-section">
                    <div className="logo-preview-box">
                      <img src={profile.logo} alt="Logo" style={{ height: `${profile.logoHeight || 48}px`, maxWidth: 160, objectFit: 'contain', display: 'block' }} />
                      <button type="button" className="icon-btn icon-btn-red upload-remove" onClick={() => removeImage('logo')}><Trash2 size={13} /></button>
                    </div>
                    <div className="logo-size-control" style={{ marginTop: 6 }}>
                      <label className="form-label" style={{ ...S.label, marginBottom: 2 }}>Size on invoice</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ fontSize: '0.65rem', color: '#94a3b8' }}>S</span>
                        <input type="range" min="24" max="80" value={profile.logoHeight || 48}
                          onChange={(e) => setProfile(prev => ({ ...prev, logoHeight: Number(e.target.value) }))}
                          className="logo-slider" />
                        <span style={{ fontSize: '0.65rem', color: '#94a3b8' }}>L</span>
                      </div>
                      <span style={{ fontSize: '0.62rem', color: '#94a3b8' }}>{profile.logoHeight || 48}px</span>
                    </div>
                    <button type="button" className="upload-change-btn" onClick={() => logoInputRef.current?.click()}>Change Logo</button>
                  </div>
                ) : (
                  <button type="button" className="upload-btn" onClick={() => logoInputRef.current?.click()}>
                    <ImageIcon size={18} /><span>Upload Logo</span><span className="upload-hint">PNG / JPG (max 5MB)</span>
                  </button>
                )}
                <input ref={logoInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleImageUpload('logo', e)} />
              </div>
            </div>
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label" style={S.label}>Signature / Stamp</label>
              <div className="upload-area">
                {profile.signature ? (
                  <div className="upload-preview">
                    <img src={profile.signature} alt="Signature" className="upload-img" />
                    <button type="button" className="icon-btn icon-btn-red upload-remove" onClick={() => removeImage('signature')}><Trash2 size={13} /></button>
                  </div>
                ) : (
                  <button type="button" className="upload-btn" onClick={() => sigInputRef.current?.click()}>
                    <PenTool size={18} /><span>Upload Signature</span><span className="upload-hint">PNG / JPG</span>
                  </button>
                )}
                <input ref={sigInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={(e) => handleImageUpload('signature', e)} />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={16} /> {saving ? 'Saving…' : 'Save Profile'}
            </button>
          </div>
        </form>

        {/* ── Business Profiles ── */}
        <div id="section-profiles" data-settings-section="section-profiles" style={{ ...S.section, order: 2 }}>
          <div style={S.between}>
            <h3 style={{ ...S.sectionTitle, margin: 0 }}>Business Profiles</h3>
            <div style={S.chipRow}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddNewProfile}>
                <Plus size={14} /> Add New
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveAsProfile}>
                <Building2 size={14} /> Save as Profile
              </button>
            </div>
          </div>
          <p style={S.sectionDesc}>Save multiple businesses and switch instantly. Switching auto-saves the current profile first.</p>
          {businessProfiles.length === 0 ? (
            <p style={S.muted}>No saved profiles yet. Fill company details above and click “Save as Profile”.</p>
          ) : (
            <div className="template-list" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {businessProfiles.map(bp => {
                const isActive = bp.businessName?.trim().toLowerCase() === profile.businessName?.trim().toLowerCase();
                return (
                  <div key={bp.id} className="template-card" style={{
                    padding: '0.55rem 0.75rem',
                    border: isActive ? '2px solid var(--primary)' : '1px solid var(--border)',
                    borderRadius: 8,
                  }}>
                    <div style={S.between}>
                      <div>
                        <strong style={{ fontSize: '0.85rem' }}>{bp.businessName}</strong>
                        {isActive && (
                          <span style={{ fontSize: '0.65rem', background: 'var(--primary)', color: '#fff', borderRadius: 4, padding: '0.08rem 0.35rem', marginLeft: 6 }}>
                            Active
                          </span>
                        )}
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginLeft: 6 }}>
                          {bp.state}{bp.gstin ? ` · ${bp.gstin}` : ''}
                        </span>
                      </div>
                      <div style={S.chipRow}>
                        <button className="btn btn-secondary btn-sm" style={{ fontSize: '0.72rem' }}
                          onClick={() => handleLoadProfile(bp)} disabled={isActive}>
                          {isActive ? 'Current' : 'Switch'}
                        </button>
                        <button className="icon-btn icon-btn-red" onClick={() => handleDeleteProfile(bp.id)} title="Delete">
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                    {bp.address && <p style={{ ...S.muted, margin: '4px 0 0' }}>{bp.address}</p>}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ── GST & e-Invoice ── */}
        <div id="section-einvoice" data-settings-section="section-einvoice" style={{ ...S.section, order: 2.5 }}>
          <h3 style={S.sectionTitle}>GST &amp; e-Invoice</h3>
          <p style={S.sectionDesc}>
            Manual IRN paste is always available on the invoice. GSP API stays disabled until partner credentials + IP whitelist work. Secrets are not returned on export.
          </p>
          <EinvoiceSettingsPanel />
        </div>

        {/* ── GL mapping ── */}
        <div id="section-gl-map" data-settings-section="section-gl-map" style={{ order: 2.6, marginBottom: '0.85rem' }}>
          <GlEngineToggle />
          <LocalRolePanel />
          <GlMappingPanel />
        </div>

        {/* ── Terms ── */}
        <div id="section-terms" data-settings-section="section-terms" style={{ ...S.section, order: 3 }}>
          <div style={S.between}>
            <h3 style={{ ...S.sectionTitle, margin: 0 }}>Terms & Conditions Templates</h3>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingTemplate({ id: '', name: '', content: '' })}>
              <Plus size={14} /> New Template
            </button>
          </div>
          <p style={S.sectionDesc}>Create reusable templates or pick a ready-made one below.</p>

          {!editingTemplate && (
            <div style={{ marginBottom: 10 }}>
              <p style={{ ...S.label, marginBottom: 6 }}>Quick start</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {[
                  { name: 'Services (IT, Consulting, Freelance)', content: '1. Payment is due within 15 days of invoice date via NEFT/RTGS/UPI unless otherwise agreed.\n2. Late payment interest of 18% per annum will apply on overdue amounts as per MSME Act, 2006.\n3. All amounts are exclusive of GST (CGST/SGST/IGST) as applicable under the GST Act, 2017.\n4. Services rendered are non-refundable once delivered and accepted by the client.\n5. TDS (if applicable) must be deducted as per Income Tax Act. Please share TDS certificate (Form 16A) within 15 days.\n6. All deliverables remain the intellectual property of the service provider until full payment is received.\n7. Any disputes shall be subject to the exclusive jurisdiction of courts in the service provider\'s city.\n8. This is a computer-generated invoice and does not require a physical signature.' },
                  { name: 'Goods & Products (Retail, Wholesale)', content: '1. Goods once sold will not be taken back or exchanged unless defective as per Consumer Protection Act, 2019.\n2. Payment is due on delivery via Cash/UPI/NEFT unless credit terms are agreed in advance.\n3. Warranty (if applicable) covers manufacturing defects only as per terms mentioned on the product.\n4. All prices are inclusive of GST (CGST + SGST / IGST) as shown on this invoice.\n5. Claims for damaged or missing items must be reported within 48 hours of delivery with photos.\n6. E-way bill is generated for consignments exceeding Rs. 50,000 as per GST rules.\n7. Risk of loss passes to the buyer upon dispatch from our godown/warehouse.\n8. Subject to jurisdiction of courts at the seller\'s place of business.\n9. This is a computer-generated invoice and does not require a physical signature.' },
                  { name: 'Manufacturing & Trading', content: '1. All prices are ex-factory/ex-godown unless otherwise specified.\n2. Payment terms: 50% advance via NEFT/RTGS, balance before dispatch (or as per agreed credit terms).\n3. Goods dispatched only after full payment or confirmed credit arrangement.\n4. Quality complaints must be raised within 7 days of receipt with photographic evidence.\n5. Returns accepted only for manufacturing defects, subject to inspection at our premises.\n6. GST, freight, insurance, loading/unloading charges are as per agreement or additional to quoted price.\n7. E-way bill will be generated as per Section 68 of CGST Act for applicable consignments.\n8. Force majeure: Delays due to natural calamities, strikes, or government orders shall not be held against us.\n9. Interest @ 18% p.a. on overdue payments as per MSME Development Act, 2006.\n10. Subject to exclusive jurisdiction of courts at the seller\'s registered office.\n11. This is a computer-generated invoice and does not require a physical signature.' },
                  { name: 'Export / International', content: '1. All prices are in the agreed currency (USD/EUR/GBP) and exclusive of local taxes/duties in buyer\'s country.\n2. Payment via wire transfer (SWIFT/TT) within 30 days of invoice date as per RBI guidelines.\n3. Supply is zero-rated under GST — exported under Letter of Undertaking (LUT) / Bond.\n4. Title and risk pass to buyer upon delivery to carrier (FOB/CIF as per Incoterms 2020).\n5. Buyer is responsible for import duties, customs clearance, and local compliance in destination country.\n6. Claims for shortage or damage must be filed within 14 days of receipt with supporting documents.\n7. All payments to be received in INR equivalent or foreign currency as per FEMA regulations.\n8. Disputes shall be resolved through arbitration in India under the Arbitration & Conciliation Act, 1996.\n9. This is a computer-generated invoice and does not require a physical signature.' },
                  { name: 'Freelancer (Simple)', content: '1. Payment due within 7 days of invoice via UPI/NEFT/IMPS.\n2. Late payments attract interest @ 2% per month.\n3. 50% advance required before project commencement.\n4. Scope changes after agreement will be quoted and billed separately.\n5. All work remains property of the freelancer until full payment is received.\n6. Cancellation after work begins: completed portion will be billed proportionally.\n7. TDS (if applicable) to be deducted at source. Share Form 16A within 15 days of deduction.\n8. Subject to jurisdiction of courts in the freelancer\'s city.\n9. This is a computer-generated invoice.' },
                ].map((qt, i) => (
                  <button
                    key={i}
                    type="button"
                    className="btn btn-secondary btn-sm"
                    style={{ fontSize: '0.72rem' }}
                    onClick={async () => {
                      await saveTermsTemplate({ name: qt.name, content: qt.content });
                      toast(`Added: ${qt.name}`, 'success');
                      loadTemplates();
                    }}
                  >
                    <Plus size={12} /> {qt.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {editingTemplate && (
            <div style={{ marginBottom: 10 }}>
              <div className="form-group" style={{ marginBottom: 8 }}>
                <label className="form-label" style={S.label}>Template Name</label>
                <input type="text" className="form-input" value={editingTemplate.name}
                  onChange={e => setEditingTemplate({ ...editingTemplate, name: e.target.value })}
                  placeholder="e.g. Standard Terms, Export Terms" />
              </div>
              <div className="form-group" style={{ marginBottom: 8 }}>
                <label className="form-label" style={S.label}>Content</label>
                <textarea rows="7" className="form-input" value={editingTemplate.content}
                  onChange={e => setEditingTemplate({ ...editingTemplate, content: e.target.value })}
                  placeholder="Paste or type your terms & conditions…" />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditingTemplate(null)}>Cancel</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleSaveTemplate}><Save size={14} /> Save Template</button>
              </div>
            </div>
          )}

          {termsTemplates.length === 0 && !editingTemplate ? (
            <p style={S.muted}>No templates yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {termsTemplates.map(tpl => (
                <div key={tpl.id} className="template-card" style={{ padding: '0.55rem 0.75rem', border: '1px solid var(--border)', borderRadius: 8 }}>
                  <div style={S.between}>
                    <strong style={{ fontSize: '0.85rem' }}>{tpl.name}</strong>
                    <div style={S.chipRow}>
                      <button className="icon-btn icon-btn-blue" onClick={() => setEditingTemplate({ ...tpl })} title="Edit"><EditIcon size={13} /></button>
                      <button className="icon-btn icon-btn-red" onClick={() => handleDeleteTemplate(tpl.id)} title="Delete"><Trash2 size={13} /></button>
                    </div>
                  </div>
                  <p style={{ ...S.muted, margin: '4px 0 0', whiteSpace: 'pre-wrap', maxHeight: 60, overflow: 'hidden' }}>{tpl.content}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Email templates ── */}
        <EmailTemplatesPanel />

        {/* ── Print ── */}
        <div id="section-print" data-settings-section="section-print" style={{ order: 4, marginBottom: '0.85rem' }}>
          <PrintSettings />
        </div>

        {/* ── Charts ── */}
        <div id="section-appearance" data-settings-section="section-appearance" style={{ order: 4.4, marginBottom: '0.85rem' }}>
          <div className="sd-appearance-grid">
            <AppearancePanel />
            <div id="section-charts" data-settings-section="section-charts">
              <ChartSettingsPanel />
            </div>
          </div>
        </div>

        {/* ── Modules ── */}
        <div id="section-modules" data-settings-section="section-modules" style={{ ...S.section, order: 5 }}>
          <div style={S.between}>
            <div>
              <h3 style={{ ...S.sectionTitle, marginBottom: 2 }}>Modules</h3>
              <p style={{ ...S.muted, margin: 0 }}>Turn off features you don’t need. Sidebar hides them; data stays.</p>
        <div style={{ marginTop: '0.5rem', marginBottom: '0.35rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
            try {
              sessionStorage.setItem('gst_currentView', 'workflows');
              window.dispatchEvent(new CustomEvent('sd-navigate', { detail: 'workflows' }));
            } catch (_) {}
          }}>Open Workflow rules</button>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Approval / automation rules (moved out of side nav to free space)</span>
        </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetModules}>Reset to default</button>
          </div>
          <div style={{ marginTop: 10, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            {FEATURE_GROUPS.map(group => (
              <div key={group.id} className="surface-card" style={{ padding: '0.5rem 0.65rem' }}>
                <div style={{ fontWeight: 600, fontSize: '0.78rem', marginBottom: 2 }}>{group.label}</div>
                <p style={{ ...S.muted, margin: '0 0 6px' }}>{group.description}</p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {group.modules.map(mod => {
                    const enabled = isModuleEnabled(mod.id, enabledModules);
                    if (mod.indiaOnly && regionMode === 'international') return null;
                    return (
                      <label key={mod.id} style={{
                        display: 'flex', alignItems: 'flex-start', gap: 6,
                        fontSize: '0.75rem', cursor: mod.core ? 'not-allowed' : 'pointer',
                        opacity: mod.core ? 0.55 : 1,
                      }}>
                        <input type="checkbox" checked={enabled} disabled={mod.core}
                          onChange={() => !mod.core && toggleModule(mod.id)}
                          style={{ width: 14, height: 14, accentColor: 'var(--primary)', marginTop: 2 }} />
                        <span style={{ lineHeight: 1.35 }}>
                          {mod.label}
                          {mod.core && <span style={{ fontSize: '0.62rem', color: '#94a3b8', marginLeft: 4 }}>(always on)</span>}
                          {mod.indiaOnly && <span style={{ fontSize: '0.62rem', color: '#94a3b8', marginLeft: 4 }} title="India-only">🇮🇳</span>}
                        </span>
                      </label>
                    );
                  })}
                  {group.id === 'directory' && (
                    <div style={{ marginTop: 4, paddingTop: 6, borderTop: '1px dashed var(--border)' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={!!stockAlerts.enabled}
                          onChange={async (e) => {
                            const next = { ...stockAlerts, enabled: e.target.checked };
                            setStockAlerts(next);
                            try {
                              await saveStockAlertSettings(next);
                              setStockSaved(JSON.stringify(next));
                              toast(next.enabled ? 'Low-stock alerts enabled' : 'Low-stock alerts turned off', 'success', 2000);
                            } catch { toast('Failed to save low-stock preference', 'error'); }
                          }}
                          style={{ width: 14, height: 14, accentColor: 'var(--primary)' }}
                        />
                        <span>Low-stock alerts</span>
                      </label>
                      {stockAlerts.enabled && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, paddingLeft: 20, fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          <span>Threshold ≤</span>
                          <input
                            type="number"
                            min="0"
                            max="9999"
                            className="form-input"
                            style={{ width: 58, height: 24, padding: '2px 6px', fontSize: '0.72rem' }}
                            value={stockAlerts.threshold}
                            onChange={e => setStockAlerts(prev => ({ ...prev, threshold: Math.max(0, parseInt(e.target.value, 10) || 0) }))}
                            onBlur={async () => {
                              try {
                                await saveStockAlertSettings(stockAlerts);
                                setStockSaved(JSON.stringify(stockAlerts));
                              } catch { /* ignore */ }
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ── Region ── */}
        <div id="section-region" data-settings-section="section-region" style={{ ...S.section, order: 7 }}>
          <h3 style={S.sectionTitle}>Region Preference</h3>
          <p style={S.sectionDesc}>Choose how the app behaves. Change any time without losing data.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              { id: 'india', label: '🇮🇳 India only', desc: 'GST flows, INR-first, GSTR-1/3B, E-Way Bill, UPI QR' },
              { id: 'international', label: '🌍 International', desc: 'VAT/SST labels, multi-currency, no India-only flows' },
              { id: 'both', label: '🌐 Both / Auto', desc: 'Show all countries — pick per invoice (default)' },
            ].map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleRegionChange(opt.id)}
                className={`type-chip ${regionMode === opt.id ? 'type-chip-active' : ''}`}
                title={opt.desc}
                style={{
                  flex: '1 1 180px', minWidth: 160, textAlign: 'left',
                  padding: '0.5rem 0.75rem', display: 'flex', flexDirection: 'column',
                  alignItems: 'flex-start', gap: 2,
                }}
              >
                <span style={{ fontWeight: 600, fontSize: '0.82rem' }}>{opt.label}</span>
                <span style={{ fontSize: '0.68rem', color: regionMode === opt.id ? 'inherit' : '#94a3b8', fontWeight: 400 }}>{opt.desc}</span>
              </button>
            ))}
          </div>
        </div>

        {/* ── Backups ── */}
        <div id="section-backups" data-settings-section="section-backups" style={{ order: 8, marginBottom: '0.85rem' }}>
          <BackupAndTrashPanel />
        </div>

        {/* ── Cloud ── */}
        <div id="section-cloud" data-settings-section="section-cloud" style={{ ...S.section, order: 9 }}>
          <h3 style={S.sectionTitle}>Cloud Backup (Google Drive)</h3>
          <p style={S.sectionDesc}>Auto-sync invoices to Google Drive — no coding required.</p>

          <div style={{
            background: 'var(--bg-secondary)',
            borderRadius: 8,
            padding: '0.85rem 1rem',
            marginBottom: 10,
            border: '1px solid var(--border)',
          }}>
            <h4 style={{ fontSize: '0.85rem', margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Cloud size={16} color="var(--primary)" /> Google Drive for Desktop (recommended)
            </h4>
            <ol style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.65, paddingLeft: '1.15rem', margin: 0 }}>
              <li>
                <a href="https://www.google.com/drive/download/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)', fontWeight: 600 }}>
                  Download Google Drive for Desktop
                </a> and install
              </li>
              <li>Sign in — a <strong>Google Drive</strong> folder appears on your PC</li>
              <li>Move <strong>Saved Invoices</strong> into Drive, or set Windows to sync it</li>
              <li>Done — PDFs sync automatically</li>
            </ol>
          </div>

          <details style={{ fontSize: '0.8rem' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--text-muted)', fontSize: '0.78rem', padding: '4px 0' }}>
              Advanced: Direct API Upload
            </summary>
            <div style={{ paddingTop: 8 }}>
              <div style={S.formGrid}>
                <div className="form-group" style={{ ...S.fullWidth, marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Google OAuth Client ID</label>
                  <input type="text" name="googleClientId" className="form-input" value={profile.googleClientId} onChange={handleChange}
                    placeholder="xxxx.apps.googleusercontent.com" />
                  <p style={{ ...S.muted, marginTop: 4 }}>
                    <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)' }}>
                      Google Cloud Console
                    </a> → Create Project → Enable Drive API → OAuth Client ID (Web) → add <code>{typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:47375'}</code>.
                    <br />
                    <span style={{ fontSize: '0.7rem' }}>Tip: Lock this port permanently in <strong>Control Panel → Server Port &amp; Mobile QR</strong>. Backups upload gzip-compressed (saves 80–90% Drive space); use <strong>Encrypted Export (.sdbak.enc)</strong> for sensitive archives.</span>
                  </p>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Drive Folder Name</label>
                  <input type="text" name="googleDriveFolder" className="form-input" value={profile.googleDriveFolder} onChange={handleChange}
                    placeholder="GST Billing Invoices" />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={S.label}>Status</label>
                  <div style={{ ...S.row, marginTop: 4 }}>
                    {driveConnected ? (
                      <>
                        <span className="status-badge" style={{ background: 'var(--info-bg)', color: 'var(--info-text)', fontSize: '0.75rem' }}>
                          <Cloud size={12} /> Connected
                        </span>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={async () => {
                          if (!profile?.googleClientId) { toast('Enter Google OAuth Client ID first', 'warning'); return; }
                          try {
                            toast('Testing Google Drive folder…', 'info', 2000);
                            const r = await testDriveFolder(profile.googleClientId, profile.googleDriveFolder || 'GST Billing Invoices');
                            toast(`Verified Drive folder "${r.folderName}" — opening in browser`, 'success', 4500);
                            window.open(r.url, '_blank', 'noopener,noreferrer');
                          } catch (e) {
                            toast(e?.message || 'Drive test failed', 'error', 6000);
                          }
                        }}>
                          Test &amp; Open Folder
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={handleDisconnectDrive}>
                          <CloudOff size={13} /> Disconnect
                        </button>
                      </>
                    ) : (
                      <button type="button" className="btn btn-primary btn-sm" onClick={handleConnectDrive} disabled={connecting}>
                        <Cloud size={14} /> {connecting ? 'Connecting…' : 'Connect Google Drive'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </details>
        </div>

        {/* ── Data Management ── */}
        <div id="section-data" data-settings-section="section-data" style={{ ...S.section, order: 10 }}>
          <h3 style={S.sectionTitle}>Data Management</h3>
          <div className="notice notice-info" style={{ marginBottom: 10, padding: '0.55rem 0.75rem' }}>
            <span className="notice-icon">🔒</span>
            <div style={{ fontSize: '0.75rem' }}>
              <strong>Your data stays on this computer.</strong> Nothing is uploaded unless you explicitly use Drive.
              Files live under <code>data/</code> and <code>Saved Invoices/</code>.
            </div>
          </div>
          <p style={S.sectionDesc}>
            Choose what to back up or restore. Backup files are plain JSON — keep them on USB, OneDrive, or your own Drive.
          </p>
          <div style={S.chipRow}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setShowExportModal(true)}>
              <Download size={14} /> Export Backup…
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileInputRef.current?.click()}>
              <Upload size={14} /> Import Backup…
            </button>
            <input ref={fileInputRef} type="file" accept=".json" onChange={handleImportPick} style={{ display: 'none' }} />
          </div>
        </div>

        {/* ── App lock ── */}
        <div id="section-applock" data-settings-section="section-applock" style={{ ...S.section, order: 10.5 }}>
          <h3 style={S.sectionTitle}>App lock</h3>
          <p style={S.sectionDesc}>
            Optional screen PIN when the app opens or after idle.
            <strong> Screen lock only — the database is not encrypted.</strong>
          </p>
          <AppLockSettingsPanel />
          <SetupChecklistPanel profile={profile} />
          <SmtpSettingsPanel />
        </div>

        {/* ── Updates ── */}
        <div id="section-updates" data-settings-section="section-updates" style={{ ...S.section, order: 11 }}>
          <h3 style={S.sectionTitle}>App Updates</h3>
          <p style={S.sectionDesc}>Check if a newer version is available.</p>
          <div style={S.row}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={checkingUpdate} onClick={async () => {
              setCheckingUpdate(true);
              try {
                const data = await storeApi.apiFetch('/api/check-update');
                setUpdateInfo(data);
                if (data.updateAvailable) toast(`Update available: v${data.latest}`, 'info');
                else if (data.error) toast('Could not check for updates. Check internet connection.', 'warning');
                else toast('You are on the latest version!', 'success');
              } catch {
                toast('Could not check for updates.', 'error');
              }
              setCheckingUpdate(false);
            }}>
              <RefreshCw size={14} className={checkingUpdate ? 'spin' : ''} /> {checkingUpdate ? 'Checking…' : 'Check for Updates'}
            </button>
            {updateInfo && (
              <span style={S.muted}>
                Current: v{updateInfo.current}{updateInfo.latest ? ` · Latest: v${updateInfo.latest}` : ''}
              </span>
            )}
          </div>
          {updateInfo?.updateAvailable && (
            <div className="update-available-box" style={{ marginTop: 10, padding: '0.65rem 0.85rem' }}>
              <p style={{ margin: '0 0 4px', fontWeight: 600 }}>New version v{updateInfo.latest} is available</p>
              <p style={{ ...S.muted, margin: '0 0 8px' }}>Your data will not be affected.</p>
              <button type="button" className="btn btn-primary btn-sm" disabled={updatingNow} onClick={handleSettingsUpdateNow}>
                <Download size={14} /> {updatingNow ? 'Updating…' : 'Update Now'}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Export modal */}
      {showExportModal && (
        <div className="modal-overlay" onClick={() => !drivePending && setShowExportModal(false)}>
          <div className="modal-content" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <h3 style={{ ...S.sectionTitle, marginTop: 0 }}>Export Backup</h3>
            <p style={{ ...S.muted, marginBottom: 8 }}>Choose what to include. Everything is on by default.</p>
            <div style={{ ...S.chipRow, marginBottom: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportToggleAll(true)}>Select all</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportToggleAll(false)}>Clear all</button>
            </div>
            <div className="cbx-list">
              {ALL_BACKUP_PARTS.map(p => (
                <label key={p.id} className="cbx-row">
                  <input type="checkbox" checked={!!exportSel[p.id]} onChange={() => toggleExport(p.id)} />
                  <span>
                    <span className="cbx-label">{p.label}</span>
                    <span className="cbx-hint">{p.hint}</span>
                  </span>
                </label>
              ))}
            </div>
            <label className="cbx-row" style={{ marginTop: 6 }}>
              <input type="checkbox" checked={exportToDrive} onChange={e => setExportToDrive(e.target.checked)} />
              <span>
                <span className="cbx-label">Also save a copy to my Google Drive</span>
                <span className="cbx-hint">
                  Uploads to <em>{(profile.googleDriveFolder || 'GST Billing Invoices')} - Backups</em>. File always downloads locally too.
                </span>
              </span>
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowExportModal(false)} disabled={drivePending}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={runExport} disabled={drivePending || !Object.values(exportSel).some(Boolean)}>
                {drivePending ? 'Uploading…' : <><Download size={14} /> Download Backup</>}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Import modal */}
      {showImportModal && importInspection && (
        <div className="modal-overlay" onClick={() => setShowImportModal(false)}>
          <div className="modal-content" style={{ maxWidth: 560 }} onClick={e => e.stopPropagation()}>
            <h3 style={{ ...S.sectionTitle, marginTop: 0 }}>Restore from Backup</h3>
            <div style={{ ...S.muted, marginBottom: 8 }}>
              File contents
              {importInspection.exportedAt && <span> — exported {new Date(importInspection.exportedAt).toLocaleString()}</span>}
              {importInspection.version && <span> · v{importInspection.version}</span>}
            </div>
            <div style={{
              padding: '0.5rem 0.75rem', borderRadius: 6,
              background: 'var(--warn-bg)', border: '1px solid var(--warn-border)',
              fontSize: '0.75rem', color: 'var(--warn-text)', marginBottom: 8,
            }}>
              ⚠ Restoring <strong>overwrites matching records by ID</strong> in selected categories. Export a fresh backup first if unsure.
            </div>
            <div style={{ ...S.chipRow, marginBottom: 8 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => importToggleAll(true)}>Select all (with data)</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => importToggleAll(false)}>Clear all</button>
            </div>
            <div className="cbx-list">
              {ALL_BACKUP_PARTS.map(p => {
                const count = importInspection.counts[p.id] || 0;
                return (
                  <label key={p.id} className={`cbx-row${count === 0 ? ' is-disabled' : ''}`}>
                    <input type="checkbox" checked={!!importSel[p.id]} disabled={count === 0} onChange={() => toggleImport(p.id)} />
                    <span style={{ flex: 1 }}>
                      <span className="cbx-label">{p.label}</span>
                      <span className="cbx-hint">{p.hint}</span>
                    </span>
                    <span className="cbx-meta" style={count > 0 ? { color: 'var(--success)', fontWeight: 600 } : undefined}>
                      {count > 0 ? `${count} item${count !== 1 ? 's' : ''}` : 'empty'}
                    </span>
                  </label>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowImportModal(false)}>Cancel</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={runImport} disabled={!Object.values(importSel).some(Boolean)}>
                <Upload size={14} /> Restore selected
              </button>
            </div>
          </div>
        </div>
      )}
      <ActionProgressModal {...actProg} onClose={() => setActProg(p => ({ ...p, open: false }))} />
    </div>
  );
}

function EditIcon({ size }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" />
    </svg>
  );
}

function EmailTemplatesPanel() {
  const DEFAULT_EMAIL_TEMPLATES = {
    invoice: {
      subject: 'Tax Invoice {{invoiceNumber}} from {{companyName}}',
      body: 'Dear {{clientName}},\n\nPlease find attached the tax invoice {{invoiceNumber}} issued by {{companyName}}.\n\nInvoice Details:\n• Invoice Number: {{invoiceNumber}}\n• Amount Due: {{amount}}\n• Due Date: {{dueDate}}\n\nKindly review the invoice and arrange payment on or before the due date.\n\nBest regards,\nAccounts Team\n{{companyName}}',
    },
    reminder: {
      subject: 'Payment Reminder – Invoice {{invoiceNumber}} | {{companyName}}',
      body: 'Dear {{clientName}},\n\nThis is a courteous reminder regarding the outstanding payment for invoice {{invoiceNumber}}, issued by {{companyName}}.\n\nOutstanding Details:\n• Invoice Number: {{invoiceNumber}}\n• Outstanding Amount: {{amount}}\n• Payment Due Date: {{dueDate}}\n\nBest regards,\nAccounts Receivable Team\n{{companyName}}',
    },
    statement: {
      subject: 'Account Statement – {{clientName}} | {{companyName}}',
      body: 'Dear {{clientName}},\n\nPlease find attached your account statement from {{companyName}} for your review and reconciliation.\n\nBest regards,\nFinance & Accounts Team\n{{companyName}}',
    },
    po: {
      subject: 'Purchase Order {{poNumber}} – {{companyName}}',
      body: 'Dear Sir/Madam,\n\nPlease find attached Purchase Order {{poNumber}} issued by {{companyName}}.\n\nBest regards,\nProcurement Team\n{{companyName}}',
    },
    wo: {
      subject: 'Work Order {{woNumber}} – {{companyName}}',
      body: 'Dear {{clientName}},\n\nPlease find attached Work Order {{woNumber}} issued by {{companyName}}.\n\nThe work order outlines the scope of work, applicable specifications, deliverables, schedule, and agreed commercial terms.\n\nBest regards,\nProjects & Operations Team\n{{companyName}}',
    },
  };
  const normalizeTpl = (raw) => {
    const base = { ...DEFAULT_EMAIL_TEMPLATES };
    if (!raw || typeof raw !== 'object') return base;
    for (const k of Object.keys(DEFAULT_EMAIL_TEMPLATES)) {
      if (raw[k] && typeof raw[k] === 'object') {
        base[k] = {
          subject: raw[k].subject != null ? String(raw[k].subject) : base[k].subject,
          body: raw[k].body != null ? String(raw[k].body) : base[k].body,
        };
      }
    }
    return base;
  };
  const [tpl, setTpl] = useState(() => normalizeTpl(null));
  const [key, setKey] = useState('invoice');
  const [loadState, setLoadState] = useState('loading');
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const j = await storeApi.apiFetch('/api/meta/email-templates');
        let raw = null;
        if (j && j.value != null && typeof j.value === 'object' && !Array.isArray(j.value)) raw = j.value;
        else if (j && (j.invoice || j.wo || j.po)) raw = j;
        if (!cancelled) {
          setTpl(normalizeTpl(raw));
          setLoadState(raw ? 'loaded' : 'empty');
        }
      } catch {
        if (!cancelled) {
          setTpl(normalizeTpl(null));
          setLoadState('error');
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);
  const cur = tpl[key] || { subject: '', body: '' };
  const save = async () => {
    try {
      const payload = normalizeTpl(tpl);
      const j = await storeApi.apiFetch('/api/meta/email-templates', {
        method: 'POST',
        body: JSON.stringify({ value: payload }),
      });
      const saved = j.value != null ? j.value : payload;
      setTpl(normalizeTpl(saved));
      setLoadState('loaded');
      toast('Email templates saved', 'success');
    } catch (e) { toast(e.message || 'Save failed', 'error'); }
  };
  return (
    <div id="section-email-tpl" data-settings-section="section-email-tpl" style={{ ...S.section, order: 3.5 }}>
      <h3 style={S.sectionTitle}>Email templates</h3>
      <p style={S.sectionDesc}>
        Placeholders: {'{{clientName}} {{invoiceNumber}} {{amount}} {{dueDate}} {{companyName}} {{woNumber}} {{poNumber}}'}.
        SMTP from Mail settings; otherwise mailto fallback.
        {loadState === 'empty' && ' — No saved templates yet; defaults shown.'}
        {loadState === 'error' && ' — Could not load; defaults shown.'}
      </p>
      <div style={{ ...S.chipRow, marginBottom: 8 }}>
        {['invoice', 'reminder', 'statement', 'po', 'wo'].map((k) => (
          <button key={k} type="button" className={key === k ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'} onClick={() => setKey(k)}>{k}</button>
        ))}
      </div>
      <div className="form-group" style={{ marginBottom: 8 }}>
        <label className="form-label" style={S.label}>Subject</label>
        <input className="form-input" value={cur.subject || ''} onChange={(e) => setTpl((t) => ({ ...t, [key]: { ...cur, subject: e.target.value } }))} />
      </div>
      <div className="form-group" style={{ marginBottom: 8 }}>
        <label className="form-label" style={S.label}>Body</label>
        <textarea className="form-input" rows={5} value={cur.body || ''} onChange={(e) => setTpl((t) => ({ ...t, [key]: { ...cur, body: e.target.value } }))} />
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={save}>Save templates</button>
    </div>
  );
}

function AutoBackupPanel() {
  const [cfg, setCfg] = useState({ enabled: false, intervalHours: 24, keepCount: 14, googleDrive: false, lastRunAt: null, lastError: null });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    storeApi.apiFetch('/api/auto-backup/status')
      .then(setCfg)
      .catch(() => {});
  }, []);
  const save = async (patch) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    try {
      const j = await storeApi.apiFetch('/api/auto-backup/config', {
        method: 'POST',
        body: JSON.stringify(next),
      });
      if (j.autoBackup) setCfg(j.autoBackup);
      toast('Auto-backup settings saved', 'success');
    } catch (e) {
      toast(e.message || 'Save failed', 'error');
    }
  };
  const runNow = async () => {
    setBusy(true);
    try {
      const j = await storeApi.apiFetch('/api/auto-backup/run', { method: 'POST' });
      if (j.ok) toast('Auto backup completed', 'success');
      else toast(j.error || j.reason || 'Backup skipped', 'warning');
      const st = await storeApi.apiFetch('/api/auto-backup/status');
      setCfg(st);
    } catch (e) {
      toast(e.message || 'Run failed', 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div style={{ padding: '0 0 0.75rem', marginBottom: '0.75rem', borderBottom: '1px solid var(--border)' }}>
      <h4 style={{ margin: '0 0 4px', fontSize: '0.88rem' }}>Automatic backup</h4>
      <p style={{ ...S.muted, margin: '0 0 8px' }}>
        Copies data (and SQLite if present) to <code>data/backups/auto/</code> (or a custom folder if set below on the server). Put that folder inside OneDrive/Google Drive Desktop for off-machine sync.
        PIN hashes and SMTP passwords are scrubbed from backup meta.
      </p>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: '0.8rem' }}>
        <input type="checkbox" checked={!!cfg.enabled} onChange={(e) => save({ enabled: e.target.checked })} />
        Enable scheduled local backup
      </label>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 6, alignItems: 'center' }}>
        <label style={{ fontSize: '0.78rem' }}>
          Interval{' '}
          <select className="form-input" style={{ width: 'auto', display: 'inline-block' }} value={cfg.intervalHours || 24}
            onChange={(e) => save({ intervalHours: Number(e.target.value) })}>
            <option value={6}>Every 6 hours</option>
            <option value={12}>Every 12 hours</option>
            <option value={24}>Daily</option>
            <option value={168}>Weekly</option>
          </select>
        </label>
        <label style={{ fontSize: '0.78rem' }}>
          Keep last{' '}
          <input type="number" className="form-input" style={{ width: 64, display: 'inline-block' }} min={1} max={90}
            value={cfg.keepCount || 14}
            onChange={(e) => save({ keepCount: Number(e.target.value) || 14 })} />
        </label>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={runNow}>
          {busy ? 'Running…' : 'Run now'}
        </button>
      </div>
      <p style={{ ...S.muted, margin: 0 }}>
        Last run: {cfg.lastRunAt ? new Date(cfg.lastRunAt).toLocaleString('en-IN') : '—'}
        {cfg.lastError ? ` · Error: ${cfg.lastError}` : ''}
      </p>
    </div>
  );
}

function SetupChecklistPanel({ profile }) {
  const [liveClientsCount, setLiveClientsCount] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch('/api/clients', { credentials: 'same-origin' })
      .then(r => (r.ok ? r.json() : []))
      .then(list => {
        if (!alive) return;
        const arr = Array.isArray(list) ? list : (Array.isArray(list?.items) ? list.items : []);
        const onlyClients = arr.filter(c => !c?.isVendor && c?.type !== 'vendor' && !c?.deleted && !c?.isDeleted);
        setLiveClientsCount(onlyClients.length);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [profile?.id, profile?.gstin]);

  const accts = Array.isArray(profile?.paymentAccounts) ? profile.paymentAccounts : [];
  const hasBankOrUpi = !!(
    profile?.bankName || profile?.bankAccount || profile?.accountNumber || profile?.upiId ||
    accts.some(a => a && (a.bankName || a.accountNumber || a.upiId))
  );
  const items = [
    { ok: !!(profile?.businessName), label: 'Company name' },
    { ok: !!(profile?.gstin && String(profile.gstin).length >= 15), label: 'GSTIN (15 chars)' },
    { ok: hasBankOrUpi, label: 'Bank / UPI on invoices' },
    { ok: liveClientsCount > 0, label: `At least one client (${liveClientsCount} added)` },
    { ok: true, label: 'Backup folder (Settings → Backups)' },
  ];
  return (
    <div style={{ ...S.section, marginTop: 8, marginBottom: 8, padding: '0.65rem 0.85rem' }}>
      <h4 style={{ ...S.sectionTitle, fontSize: '0.88rem' }}>Setup checklist</h4>
      <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.78rem' }}>
        {items.map((it) => (
          <li key={it.label} style={{ color: it.ok ? '#15803d' : '#b45309', marginBottom: 3 }}>
            {it.ok ? '✓' : '○'} {it.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function BackupAndTrashPanel() {
  const [backups, setBackups] = useState([]);
  const [trash, setTrash] = useState([]);
  const [loading, setLoading] = useState(false);
  const [backupFolder, setBackupFolder] = useState('');
  const [defaultFolder, setDefaultFolder] = useState('');
  const [isCustomFolder, setIsCustomFolder] = useState(false);
  const [folderBusy, setFolderBusy] = useState(false);
  const [prog, setProg] = useState({ open: false, title: '', message: '', progress: 0, state: 'running' });

  const openActiveBackupFolder = async () => {
    try {
      const r = await storeApi.apiFetch('/api/control-panel/open-backups-folder', { method: 'POST', body: '{}' });
      if (r?.ok) toast.success(`Opened ${r.path || 'backup folder'}`);
      else toast.error(r?.error || 'Could not open backup folder');
    } catch (e) {
      toast.error(e?.message || 'Could not open backup folder');
    }
  };

  const loadFolder = async () => {
    try {
      const f = await storeApi.apiFetch('/api/backup-folder');
      setBackupFolder(f.path || '');
      setDefaultFolder(f.defaultPath || '');
      setIsCustomFolder(!!f.isCustom);
    } catch { /* ignore */ }
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [b, t] = await Promise.all([
        getBackupsList().catch(() => []),
        getTrashedBills().catch(() => []),
      ]);
      setBackups(b);
      setTrash(t);
    } catch { /* ignore */ }
    loadFolder();
    setLoading(false);
  };

  const browseFolder = async () => {
    setFolderBusy(true);
    try {
      const r = await storeApi.apiFetch('/api/backup-folder/browse', { method: 'POST', body: '{}' });
      if (r.cancelled) { setFolderBusy(false); return; }
      setBackupFolder(r.path || '');
      setIsCustomFolder(!!r.isCustom);
      toast.success(`Backup folder set to ${r.path}`);
      loadAll();
    } catch (e) {
      toast.error(e?.message || 'Could not open folder picker');
    }
    setFolderBusy(false);
  };

  const saveFolder = async (nextPath) => {
    setFolderBusy(true);
    try {
      const r = await storeApi.apiFetch('/api/backup-folder', {
        method: 'POST',
        body: JSON.stringify({ path: nextPath }),
      });
      setBackupFolder(r.path || '');
      setIsCustomFolder(!!r.isCustom);
      toast.success(nextPath ? 'Backup folder updated' : 'Reset to default backup folder');
      loadAll();
    } catch (e) {
      toast.error(e?.message || 'Invalid backup folder');
    }
    setFolderBusy(false);
  };

  useEffect(() => { loadAll(); }, []);

  const handleVerifyBackup = async (date) => {
    try {
      setProg({ open: true, title: `Verifying backup ${date}…`, message: 'Checking SQLite header & JSON integrity…', progress: 45, state: 'running' });
      const r = await storeApi.apiFetch(`/api/backups/${encodeURIComponent(date)}/verify`);
      if (r?.healthy) {
        const sqText = r.sqlitePresent ? `SQLite OK (${Math.round((r.sqliteSizeBytes || 0) / 1024)} KB)` : 'JSON-only backup';
        setProg({ open: true, title: `Backup ${date} Verified`, message: `${sqText} · ${r.jsonValid}/${r.jsonFilesChecked} JSON files valid · ${r.billCount || 0} bill files.`, progress: 100, state: 'done' });
        toast(`Backup ${date} is healthy and restorable.`, 'success');
      } else {
        setProg({ open: true, title: `Backup ${date} Has Issues`, message: `SQLite valid: ${r?.sqliteValid ? 'yes' : 'no'} · Corrupt JSON: ${r?.jsonCorrupt || 0}`, progress: 100, state: 'error' });
        toast(`Backup ${date} failed verification (${r?.jsonCorrupt || 0} corrupt files).`, 'error');
      }
    } catch (err) {
      setProg({ open: true, title: 'Verify failed', message: err.message || 'Could not verify backup', progress: 100, state: 'error' });
      toast('Verify failed: ' + err.message, 'error');
    }
  };

  const handleRestoreBackup = async (date) => {
    if (!await confirmAction({
      title: `Restore all data from backup ${date}?`,
      message: 'This OVERWRITES your current data. A snapshot of the current state will be taken first — if the restore looks wrong, you can roll back.',
      confirmLabel: 'Restore backup',
      tone: 'warning',
    })) return;
    try {
      setProg({ open: true, title: `Restoring backup ${date}…`, message: 'Creating safety snapshot before restoring…', progress: 28, state: 'running' });
      await triggerBackup();
      setProg({ open: true, title: `Restoring backup ${date}…`, message: 'Applying selected backup snapshot…', progress: 72, state: 'running' });
      await restoreBackup(date);
      setProg({ open: true, title: 'Backup restored', message: 'Please reload the page to load the restored books.', progress: 100, state: 'done' });
      toast('Backup restored — please reload the page to see the data', 'success');
    } catch (err) {
      setProg({ open: true, title: 'Restore failed', message: err.message || 'Could not restore backup', progress: 100, state: 'error' });
      toast('Restore failed: ' + err.message, 'error');
    }
  };

  const handleRestoreTrash = async (id) => {
    try {
      await restoreTrashedBill(id);
      toast('Invoice restored', 'success');
      loadAll();
    } catch (err) {
      toast('Restore failed: ' + err.message, 'error');
    }
  };

  const handlePurgeTrash = async (id) => {
    if (!await confirmAction({
      title: 'Permanently delete this invoice?',
      message: 'This bypasses the 30-day Trash grace period. The invoice and its PDF are gone for good.',
      confirmLabel: 'Delete permanently',
      tone: 'danger',
    })) return;
    try {
      await purgeTrashedBill(id);
      toast('Invoice permanently deleted', 'info');
      loadAll();
    } catch (err) {
      toast('Purge failed: ' + err.message, 'error');
    }
  };

  const handleDeleteBackup = async (date) => {
    if (!await confirmAction({
      title: `Delete backup ${date}?`,
      message: 'Auto-backups still run daily, so future data will be safe. This just removes the archived snapshot.',
      confirmLabel: 'Delete backup',
      tone: 'danger',
    })) return;
    try {
      await deleteBackup(date);
      toast(`Backup ${date} deleted`, 'info');
      loadAll();
    } catch (err) {
      toast('Delete failed: ' + err.message, 'error');
    }
  };

  return (
    <div style={S.section}>
      <AutoBackupPanel />

      <div style={{ padding: '0.75rem 0.85rem', background: 'var(--bg-secondary)', borderRadius: 10, border: '1px solid var(--border)', marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
          <strong style={{ fontSize: '0.84rem' }}>📁 Backup Folder Location</strong>
          {isCustomFolder && (
            <button type="button" className="btn btn-secondary btn-sm" disabled={folderBusy}
              style={{ fontSize: '0.72rem', padding: '0.2rem 0.55rem' }}
              onClick={() => saveFolder('')}>
              Reset Default
            </button>
          )}
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="form-input"
            style={{ flex: 1, minWidth: 220, fontSize: '0.78rem', fontFamily: 'monospace' }}
            value={backupFolder}
            onChange={(e) => setBackupFolder(e.target.value)}
            placeholder={defaultFolder || 'D:\\SD Dynamics Backups'}
          />
          <button type="button" className="btn btn-secondary btn-sm" disabled={folderBusy} onClick={browseFolder}>
            {folderBusy ? 'Opening…' : 'Browse Folder…'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={folderBusy} onClick={() => saveFolder(backupFolder)}>
            Save Path
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={folderBusy} onClick={openActiveBackupFolder}>
            Open Folder
          </button>
        </div>
        <p style={{ ...S.muted, margin: '6px 0 0' }}>
          Pick any local or cloud-synced folder (e.g. <code>D:\SD Backups</code> or OneDrive/Google Drive folder). Daily auto-backups save here.
        </p>
      </div>

      <div style={{ ...S.between, marginBottom: 8 }}>
        <div>
          <h3 style={{ ...S.sectionTitle, marginBottom: 2 }}>Backup Management + Trash Bin</h3>
          <p style={{ ...S.muted, margin: 0 }}>
            Daily snapshots kept 30 days · Deleted invoices soft-trash 30 days.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-secondary btn-sm"
            onClick={async () => {
              const pw = window.prompt('Set an encryption password (min 6 characters) for this AES-256-GCM backup.\nKeep this password safe — it cannot be recovered:');
              if (!pw) return;
              if (pw.length < 6) { toast('Password must be at least 6 characters.', 'warning'); return; }
              try {
                setProg({ open: true, title: 'Encrypting backup…', message: 'Encrypting snapshot with AES-256-GCM…', progress: 50, state: 'running' });
                const r = await fetch('/api/backups/export-encrypted', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    ...(sessionStorage.getItem('sd_session_token') ? { 'X-SD-Session': sessionStorage.getItem('sd_session_token') } : {}),
                  },
                  body: JSON.stringify({ password: pw }),
                });
                if (!r.ok) {
                  const err = await r.json().catch(() => ({}));
                  throw new Error(err.error || 'Encrypted export failed');
                }
                const blob = await r.blob();
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `SD-Dynamics-Backup-${new Date().toISOString().slice(0, 10)}.sdbak.enc`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                setProg({ open: true, title: 'Encrypted Backup Saved', message: 'AES-256-GCM backup downloaded safely.', progress: 100, state: 'done' });
                toast('Encrypted backup downloaded.', 'success');
              } catch (e) {
                setProg({ open: true, title: 'Encryption Failed', message: e?.message || 'Could not export encrypted backup', progress: 100, state: 'error' });
                toast('Encrypted backup failed: ' + (e?.message || 'error'), 'error');
              }
            }}>
            Encrypted Export
          </button>
          <button className="btn btn-secondary btn-sm"
            onClick={async () => {
            try {
              setProg({ open: true, title: 'Creating backup…', message: 'Snapshotting SQLite & data files to your backup folder…', progress: 45, state: 'running' });
              await triggerBackup();
              setProg({ open: true, title: 'Backup complete', message: `Snapshot saved to ${backupFolder || 'default backups folder'}.`, progress: 100, state: 'done' });
              toast('Manual backup triggered', 'success');
              loadAll();
            } catch (e) {
              setProg({ open: true, title: 'Backup failed', message: e?.message || 'Could not create backup', progress: 100, state: 'error' });
            }
          }}>
          <SaveIcon size={13} /> Backup now
        </button>
        </div>
      </div>
      <ActionProgressModal {...prog} onClose={() => setProg(p => ({ ...p, open: false }))} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10, marginTop: 8 }}>
        <div style={{ padding: '0.65rem', background: 'var(--bg-secondary)', borderRadius: 8 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: '0.82rem' }}>📅 Daily backups ({backups.length})</h4>
          {loading && backups.length === 0 && <p style={S.muted}>Loading…</p>}
          {!loading && backups.length === 0 && <p style={S.muted}>No backups yet — first at midnight or click “Backup now”.</p>}
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>
            {backups.map(b => (
              <div key={b.date} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '0.35rem 0.5rem', marginBottom: 4,
                background: 'var(--card)', borderRadius: 4, fontSize: '0.78rem',
              }}>
                <div>
                  <strong>{b.date}</strong>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                    {b.createdAt ? new Date(b.createdAt).toLocaleTimeString('en-IN') : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="btn btn-secondary btn-sm" style={{ fontSize: '0.68rem', padding: '0.15rem 0.4rem' }}
                    onClick={() => handleVerifyBackup(b.date)} title="Verify backup integrity without modifying live data">Verify</button>
                  <button className="btn btn-secondary btn-sm" style={{ fontSize: '0.68rem', padding: '0.15rem 0.4rem' }}
                    onClick={() => handleRestoreBackup(b.date)}>Restore</button>
                  <button className="btn btn-secondary btn-sm" style={{ fontSize: '0.68rem', padding: '0.15rem 0.4rem', color: '#dc2626', borderColor: '#fca5a5' }}
                    onClick={() => handleDeleteBackup(b.date)} title="Delete this backup">Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ padding: '0.65rem', background: 'var(--bg-secondary)', borderRadius: 8 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: '0.82rem' }}>🗑 Trash bin ({trash.length})</h4>
          {loading && trash.length === 0 && <p style={S.muted}>Loading…</p>}
          {!loading && trash.length === 0 && <p style={S.muted}>No deleted invoices. Anything you delete lands here for 30 days.</p>}
          <div style={{ maxHeight: 220, overflowY: 'auto' }}>
            {trash.map(bill => (
              <div key={bill.id} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '0.35rem 0.5rem', marginBottom: 4,
                background: 'var(--card)', borderRadius: 4, fontSize: '0.78rem',
              }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <strong>{bill.invoiceNumber}</strong>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {bill.clientName} · deleted {bill._trashedAt ? new Date(bill._trashedAt).toLocaleDateString('en-IN') : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button className="btn btn-secondary btn-sm" style={{ fontSize: '0.65rem', padding: '0.15rem 0.35rem' }}
                    onClick={() => handleRestoreTrash(bill.id)}>Restore</button>
                  <button className="btn btn-secondary btn-sm" style={{ fontSize: '0.65rem', padding: '0.15rem 0.35rem', color: '#dc2626', borderColor: '#fca5a5' }}
                    onClick={() => handlePurgeTrash(bill.id)}>Delete forever</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
