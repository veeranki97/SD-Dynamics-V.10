import { loadMasterDataFromServer } from './utils/masterData';
import { hydratePrintSettingsFromServer } from './utils/printSettings';
import { hydrateChartPrefsFromServer } from './utils/chartPrefs';
import TopProgressBar from './components/TopProgressBar';
const HrmView = lazy(() => import('./components/HrmView'));
const DataExportView = lazy(() => import('./components/DataExportView'));
const ActivityLogView = lazy(() => import('./components/ActivityLogView'));
const DashboardChartSettings = lazy(() => import('./components/DashboardChartSettings'));
import { useState, useEffect, useRef, useMemo, lazy, Suspense } from 'react';
import { Home, FileText, Settings, Plus, Users, UserCheck, Package, BarChart3, Wallet, RefreshCw, Receipt, BookOpen, Moon, Sun, Download, X, ShoppingCart, ChevronDown, Building2, Pencil, HelpCircle, Search, Command, Bell, Clock, Calculator, HardDrive, SlidersHorizontal, Menu, Pin, PinOff, ClipboardList, ShoppingBag, Banknote, Activity, History, HeartPulse, Database, ShieldCheck, Target, CheckSquare, Scale, Landmark, ScrollText, Truck, Layers } from 'lucide-react';
import { getAllProfiles, getProfile, saveProfile, getEnabledModules, getAllBills, getBillById, getAllProducts, getStockAlertSettings, getAllClients } from './store';
import { isModuleEnabled, getUpcomingFilings } from './utils';

import Dashboard from './components/Dashboard';
import TopCreateMenu from './components/TopCreateMenu';
const InvoiceGenerator = lazy(() => import('./components/InvoiceGenerator'));
import SetupWizard from './components/SetupWizard';
import ToastContainer, { toast } from './components/Toast';
import { shouldNagBackup, backupNagMessage } from './utils/backupNag';
import { getSesReminderBuckets, consumeDailySesNag } from './utils/sesTasks';
import ConfirmModalContainer from './components/ConfirmModal';
import WelcomeGuide from './components/WelcomeGuide';
import OnlineStatusDot from './components/OnlineStatusDot';
import { requestNavWithGuard } from './components/UnsavedGuardModal';

const SettingsView = lazy(() => import('./components/SettingsView'));
const ClientsView = lazy(() => import('./components/ClientsView'));
const InventoryView = lazy(() => import('./components/InventoryView'));
const TasksView = lazy(() => import('./components/TasksView'));
const ReportsView = lazy(() => import('./components/ReportsView'));
const EinvoiceSettingsPanel = lazy(() => import('./components/EinvoiceSettingsPanel'));
const ExpenseTracker = lazy(() => import('./components/ExpenseTracker'));
const RecurringInvoices = lazy(() => import('./components/RecurringInvoices'));
const ReceiptVoucher = lazy(() => import('./components/ReceiptVoucher'));
const GSTReturns = lazy(() => import('./components/GSTReturns'));
const IncomeTax = lazy(() => import('./components/IncomeTax'));
const PurchaseBills = lazy(() => import('./components/PurchaseBills'));
const UserGuideView = lazy(() => import('./components/UserGuideView'));
const ControlPanel = lazy(() => import('./components/ControlPanel'));
const WorkOrdersView = lazy(() => import('./components/WorkOrdersView'));
const DocumentsView = lazy(() => import('./components/DocumentsView'));
const PurchaseOrdersView = lazy(() => import('./components/PurchaseOrdersView'));
const CashBookView = lazy(() => import('./components/CashBookView'));
const VendorsView = lazy(() => import('./components/VendorsView'));
const CostCentersView = lazy(() => import('./components/CostCentersView'));
const ChartOfAccountsView = lazy(() => import('./components/ChartOfAccountsView'));
const GeneralLedgerView = lazy(() => import('./components/GeneralLedgerView'));
const PaymentReconView = lazy(() => import('./components/PaymentReconView'));
const FinancialBooksView = lazy(() => import('./components/FinancialBooksView'));
const BankFeedView = lazy(() => import('./components/BankFeedView'));
const AnalyticsView = lazy(() => import('./components/AnalyticsView'));
const VoucherEntryView = lazy(() => import('./components/VoucherEntryView'));
const ServiceRevenueReport = lazy(() => import('./components/ServiceRevenueReport'));
const WorkflowRulesView = lazy(() => import('./components/WorkflowRulesView'));
const SystemHealthView = lazy(() => import('./components/SystemHealthView'));
const PaymentRemindersView = lazy(() => import('./components/PaymentRemindersView'));
const BudgetSettingsView = lazy(() => import('./components/BudgetSettingsView'));
import { getPrintSettings } from './utils/printSettings';

function ViewLoading() {
  return (
    <div style={{ padding: '3rem', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
        <span style={{
          display: 'inline-block', width: 14, height: 14, border: '2px solid var(--border)',
          borderTopColor: 'var(--primary)', borderRadius: '50%',
          animation: 'spin 0.8s linear infinite',
        }} />
        Loading...
      </div>
    </div>
  );
}

function ServerDownPanel({ onRetry }) {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      background: 'linear-gradient(160deg, #0f172a 0%, #1e293b 50%, #0f172a 100%)',
      color: '#e2e8f0', padding: 24, fontFamily: 'system-ui, sans-serif',
    }}>
      <div style={{
        maxWidth: 440, width: '100%', padding: '1.75rem 1.5rem', borderRadius: 16,
        background: 'rgba(30,41,59,0.95)', border: '1px solid #334155',
        boxShadow: '0 20px 50px rgba(0,0,0,0.35)', textAlign: 'center',
      }}>
        <div style={{ fontSize: '2rem', marginBottom: 8 }}>⚠</div>
        <h1 style={{ margin: '0 0 8px', fontSize: '1.25rem', fontWeight: 700, color: '#f8fafc' }}>Server not running</h1>
        <p style={{ margin: '0 0 1.25rem', fontSize: '0.9rem', color: '#94a3b8', lineHeight: 1.5 }}>
          The browser cannot start Node by itself. Data is safe on disk. Start with <strong>SD Dynamics - WINDOWS.hta</strong> or <strong>Start-SD-Dynamics.bat</strong>, wait until the server is up, then click Retry.
        </p>
        <button
          type="button"
          onClick={onRetry}
          style={{
            padding: '0.6rem 1.25rem', borderRadius: 8, border: 'none', cursor: 'pointer',
            background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#fff', fontWeight: 600, fontSize: '0.9rem',
          }}
        >
          Retry connection
        </button>
      </div>
    </div>
  );
}

function PinLockGate({ onUnlock, autoLockMinutes, autoLockEnabled }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (value) => {
    const p = (value != null ? value : pin).replace(/\D/g, '');
    if (p.length < 6) { setErr('Enter your 6 or 8 digit PIN'); return; }
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/app-lock/verify', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: p }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) {
        setErr('Incorrect PIN');
        setPin('');
        setBusy(false);
        return;
      }
      try {
        if (j.sessionToken) sessionStorage.setItem('sd_session_token', j.sessionToken);
      } catch (_) {}
      onUnlock();
    } catch {
      setErr('Could not verify PIN — is the server running?');
    }
    setBusy(false);
  };

  const dots = Math.min(8, Math.max(0, pin.length));

  return (
    <div
      className="sd-pin-gate"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(12px, 3vw, 28px)',
        boxSizing: 'border-box',
        background: 'linear-gradient(135deg, #0f172a 0%, #1e1b4b 45%, #312e81 100%)',
        fontFamily: 'system-ui, sans-serif',
      }}
    >
      <div
        style={{
          width: 'min(400px, 100%)',
          borderRadius: 20,
          padding: '2rem',
          background: 'rgba(255,255,255,0.92)',
          textAlign: 'center',
          color: '#0f172a',
        }}
      >
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.65rem', fontWeight: 800, color: '#1d4ed8' }}>
          SD Dynamics
        </h1>
        <p style={{ margin: '0 0 1.35rem', fontSize: 13, color: '#64748b' }}>
          Enterprise Resource Platform
        </p>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 14 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <span
              key={i}
              style={{
                width: 10, height: 10, borderRadius: '50%',
                background: i < dots ? '#2563eb' : '#e2e8f0',
                boxShadow: i < dots ? '0 0 0 3px #dbeafe' : 'none',
              }}
            />
          ))}
        </div>

        <input
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={8}
          value={pin}
          onChange={(e) => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setErr(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
          placeholder="Enter PIN"
          style={{
            width: '100%',
            padding: '0.85rem 1rem',
            fontSize: '1.15rem',
            letterSpacing: '0.35em',
            textAlign: 'center',
            borderRadius: 12,
            border: err ? '1.5px solid #f87171' : '1.5px solid #e2e8f0',
            background: '#f8fafc',
            outline: 'none',
          }}
          autoFocus
        />
        {err && <p style={{ color: '#dc2626', fontSize: 13, margin: '0.65rem 0 0', fontWeight: 500 }}>{err}</p>}

        <button
          type="button"
          disabled={busy || pin.length < 6}
          onClick={() => submit()}
          style={{
            width: '100%',
            marginTop: 16,
            padding: '0.85rem 1rem',
            border: 'none',
            borderRadius: 12,
            fontSize: 15,
            fontWeight: 700,
            cursor: busy || pin.length < 6 ? 'not-allowed' : 'pointer',
            color: '#fff',
            background: busy || pin.length < 6 ? '#cbd5e1' : '#2563eb',
          }}
        >
          {busy ? 'Verifying...' : 'Verify PIN'}
        </button>
        <p style={{ margin: '0.85rem 0 0', fontSize: 12, color: '#64748b', lineHeight: 1.4 }}>
          Screen lock only — data files on disk are not encrypted.
          {autoLockEnabled ? ` Auto-locks after ${autoLockMinutes || 15} min idle.` : ''}
        </p>
        <p style={{ margin: '0.65rem 0 0', fontSize: 11.5, color: '#94a3b8' }}>
          App developed by <strong style={{ color: '#475569' }}>Bharat</strong>
        </p>
      </div>
    </div>
  );
}

function App() {
  const LOCK_FLAG_KEY = 'sd_app_lock_enabled';
  const PIN_SESSION_KEY = 'sd_app_unlocked';
  const DISMISS_KEY = 'fgsb_dismissedNotifs';

  // 1. Wizard & Core Settings State
  const [showWizard, setShowWizard] = useState(() => {
    try { return !getPrintSettings().onboardingComplete; } catch { return false; }
  });
  const [darkMode, setDarkMode] = useState(() => {
    return localStorage.getItem('freegstbill_theme') === 'dark';
  });

  // 2. App Lock State
  const [appLockEnabled, setAppLockEnabled] = useState(false);
  const [appUnlocked, setAppUnlocked] = useState(() => {
    try { return sessionStorage.getItem(PIN_SESSION_KEY) === '1'; } catch { return false; }
  });
  const [appLockPrefs, setAppLockPrefs] = useState({ autoLockEnabled: true, autoLockMinutes: 15 });

  // 3. Server Status State
  const [serverDown, setServerDown] = useState(false);
  const [serverStatus, setServerStatus] = useState('checking'); 
  const [lockBootDone, setLockBootDone] = useState(false);
  
  // 4. Refs
  const profileLoaded = useRef(false);
  const lastActivityRef = useRef(Date.now());
  const deferredPrompt = useRef(null);
  const retryTimer = useRef(null);
  const profileMenuRef = useRef(null);

  // 5. Views, Modals & Data State
  const [currentView, setCurrentView] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const v = params.get('view');
      const valid = ['dashboard', 'new', 'clients', 'inventory', 'expenses', 'purchases', 'recurring', 'receipts', 'reports', 'filing', 'incometax', 'guide', 'settings'];
      if (v && valid.includes(v)) {
        window.history.replaceState({}, '', window.location.pathname);
        return v;
      }
    } catch {}
    const saved = sessionStorage.getItem('gst_currentView') || 'dashboard';
    const known = new Set(['dashboard','invoices','new','recurring','clients','vendors','inventory','expenses','purchases','workorders','documents','purchaseorders','cashbook','costcenters','coa','generalledger','servicerev','finbooks','payrecon','bankfeed','vouchers','workflows','receipts','reports','filing','incometax','guide','settings','controlpanel','activity-log','system-health','payment-reminders','einvoice','budgets','dataexport','tasks','hrm','chart-settings','analytics']);
    return known.has(saved) ? saved : 'dashboard';
  });
  const [profile, setProfile] = useState(null);
  const [editingBill, setEditingBill] = useState(() => {
    try {
      const saved = sessionStorage.getItem('gst_editingBill');
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });
  const [showWelcome, setShowWelcome] = useState(false);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [allProfiles, setAllProfiles] = useState([]);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  
  // 6. Notifications State
  const [notifications, setNotifications] = useState({ overdue: [], dueSoon: [], lowStock: [], filings: [], autoFire: null, sesOverdue: [], sesDueToday: [] });
  const [showNotifs, setShowNotifs] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return JSON.parse(localStorage.getItem(DISMISS_KEY) || '{}'); } catch { return {}; }
  });

  // 7. Command Palette State
  const [showPalette, setShowPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [paletteIdx, setPaletteIdx] = useState(0);
  const [searchCorpus, setSearchCorpus] = useState({ bills: [], clients: [], products: [] });
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);

  // 8. Sidebar & Navigation State
  const [navOpen, setNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      const v = localStorage.getItem('freegstbill_sidebar_collapsed');
      // Default to FALSE (pinned open & stable) unless user explicitly enables auto-hide
      return v === null ? false : v === '1';
    } catch { return false; }
  });
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [expandedGroups, setExpandedGroups] = useState(() => {
    try {
      const raw = localStorage.getItem('fgsb_nav_groups');
      if (raw) return JSON.parse(raw);
    } catch {}
    return { Sales: true, Orders: true, Parties: true, Money: true, Purchases: true, Books: true, Compliance: true, System: true, Home: true };
  });

  // --- Computed Values & Memos ---
  const updateBannerVisible = updateInfo?.updateAvailable && localStorage.getItem('freegstbill_dismissedUpdate') !== updateInfo.latest;
  const businessKey = String(profile?.id || profile?.profileId || profile?.gstin || profile?.businessName || 'default').trim().toUpperCase();
  const sidebarExpanded = !sidebarCollapsed || sidebarHovered || navOpen;

  const notifSignatures = useMemo(() => ({
    overdue: notifications.overdue.map(b => b.invoiceNumber || b.id).sort().join('|'),
    dueSoon: notifications.dueSoon.map(b => b.invoiceNumber || b.id).sort().join('|'),
    lowStock: notifications.lowStock.map(p => p.id + ':' + (p.stock ?? '')).sort().join('|'),
    filings: notifications.filings.map(f => f.label || f.id || String(f)).sort().join('|'),
    autoFire: notifications.autoFire?.count > 0 ? 'autofire:' + notifications.autoFire.count : '',
    sesOverdue: (notifications.sesOverdue || []).map(t => t.id || t.invoiceNo).sort().join('|'),
    sesDueToday: (notifications.sesDueToday || []).map(t => t.id || t.invoiceNo).sort().join('|'),
  }), [notifications]);

  const isLive = (key) => !!notifSignatures[key] && dismissed[key] !== notifSignatures[key];

  const notifTotal = (isLive('overdue') ? notifications.overdue.length : 0)
    + (isLive('dueSoon') ? notifications.dueSoon.length : 0)
    + (isLive('lowStock') ? notifications.lowStock.length : 0)
    + (isLive('filings') ? notifications.filings.length : 0)
    + (isLive('autoFire') ? 1 : 0)
    + (isLive('sesOverdue') ? (notifications.sesOverdue || []).length : 0)
    + (isLive('sesDueToday') ? (notifications.sesDueToday || []).length : 0);

  const dismissableCount = ['overdue', 'dueSoon', 'lowStock', 'filings', 'autoFire', 'sesOverdue', 'sesDueToday'].filter(isLive).length;

  // --- Functions ---
  const setUnlocked = (v) => {
    setAppUnlocked(!!v);
    try {
      if (v) {
        sessionStorage.setItem(PIN_SESSION_KEY, '1');
        // After unlock (or new port + PIN), pull settings from disk meta into this origin's localStorage
        setTimeout(() => {
          hydratePrintSettingsFromServer().catch(() => {});
          hydrateChartPrefsFromServer().catch(() => {});
        }, 50);
      } else {
        sessionStorage.removeItem(PIN_SESSION_KEY);
        sessionStorage.removeItem('sd_session_token');
        fetch('/api/app-lock/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
      }
    } catch { }
  };

  const markAllNotifsRead = () => {
    const next = { ...dismissed, ...notifSignatures };
    setDismissed(next);
    try { localStorage.setItem(DISMISS_KEY, JSON.stringify(next)); } catch { }
  };

  const dismissUpdate = () => {
    if (updateInfo?.latest) {
      localStorage.setItem('freegstbill_dismissedUpdate', updateInfo.latest);
    }
    setShowUpdateModal(false);
  };

  const refreshProfiles = () => getAllProfiles().then(setAllProfiles).catch(() => {});

  const handleSwitchProfile = async (bp) => {
    setShowProfileMenu(false);
    const loaded = { ...bp };
    const nextId = String(loaded.profileId || (loaded.id && loaded.id !== 'active_profile' ? loaded.id : '') || '').trim();
    const nextGstin = String(loaded.gstin || '').trim().toUpperCase().replace(/\s+/g, '');
    try {
      if (nextId) sessionStorage.setItem('sd_active_profile_id', nextId);
      else sessionStorage.removeItem('sd_active_profile_id');
      if (nextGstin) sessionStorage.setItem('sd_active_profile_gstin', nextGstin);
      else sessionStorage.removeItem('sd_active_profile_gstin');
    } catch { /* ignore */ }
    // Purge Workbox API cache so stale data from previous company is never served
    try {
      if (typeof caches !== 'undefined') await caches.delete('api-cache');
    } catch { /* ignore */ }
    await saveProfile(loaded);
    const nextProf = await getProfile().catch(() => loaded);
    setProfile(nextProf || loaded);
    refreshProfiles();
    toast.success(`Switched to ${loaded.businessName || 'company'}`);
  };

  const toggleNavGroup = (g) => {
    setExpandedGroups(prev => {
      const next = { ...prev, [g]: !prev[g] };
      try { localStorage.setItem('fgsb_nav_groups', JSON.stringify(next)); } catch {}
      return next;
    });
  };

  const toggleSidebarPin = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem('freegstbill_sidebar_collapsed', next ? '1' : '0'); } catch {}
      return next;
    });
  };

  const closeNavAfterPick = (e) => {
    const picked = e.target.closest('button');
    if (picked && !picked.classList.contains('profile-switcher-btn')) setNavOpen(false);
  };

  const handleWoConvertToInvoice = (wo, targetType = 'tax-invoice') => {
    if (!wo || !wo.id) return;
    const payload = {
      workOrderId: wo.id,
      woNumber: wo.woNumber || wo.number || '',
      clientName: wo.clientName || wo.client || '',
      site: wo.site || '',
      title: wo.title || wo.workDetails || wo.workDescription || wo.notes || '',
      costCenterId: wo.costCenterId || '',
      targetType: targetType || 'tax-invoice',
      periodStart: wo.periodStart || '',
      periodEnd: wo.periodEnd || '',
    };
    try { sessionStorage.setItem('sd_convert_wo', JSON.stringify(payload)); } catch {}
    sessionStorage.removeItem('gst_invoiceDraft');
    setEditingBill(null);
    setCurrentView('new');
  };

  const handleNewInvoice = () => {
    sessionStorage.removeItem('gst_invoiceDraft');
    setEditingBill(null);
    setCurrentView('new');
  };

  const handleEditInvoice = async (bill) => {
    sessionStorage.removeItem('gst_invoiceDraft');
    let target = bill;
    if (bill?._slim && bill?.id) {
      try {
        const full = await getBillById(bill.id);
        if (full?.id) target = full;
      } catch { /* fallback to slim bill */ }
    }
    setEditingBill(target);
    setCurrentView('new');
  };

  const handleDuplicateInvoice = async (bill) => {
    sessionStorage.removeItem('gst_invoiceDraft');
    let srcBill = bill;
    if (bill?._slim && bill?.id) {
      try {
        const full = await getBillById(bill.id);
        if (full?.id) srcBill = full;
      } catch { /* fallback */ }
    }
    const clone = JSON.parse(JSON.stringify(srcBill));
    clone._isDuplicate = true;
    delete clone.id;
    clone.invoiceNumber = '';
    clone.docstatus = 0;
    // Keep source currency (upstream ERR-088 / v1.10.86) — do not fall back to INR on open
    const srcCur = bill.currency || bill.data?.invoiceOptions?.currency || 'INR';
    clone.currency = srcCur;
    if (clone.data) {
      clone.data = { ...clone.data };
      if (clone.data.details) {
        clone.data.details = {
          ...clone.data.details,
          invoiceNumber: '',
          invoiceDate: new Date().toISOString().split('T')[0],
        };
      }
      const opts = { ...(clone.data.invoiceOptions || {}), currency: srcCur };
      clone.data.invoiceOptions = opts;
    }
    clone.status = 'unpaid';
    clone.paidAmount = 0;
    clone.payments = [];
    setEditingBill(clone);
    setCurrentView('new');
  };

  const handleInstallPWA = async () => {
    if (!deferredPrompt.current) return;
    deferredPrompt.current.prompt();
    const result = await deferredPrompt.current.userChoice;
    if (result.outcome === 'accepted') {
      setShowInstallBanner(false);
    }
    deferredPrompt.current = null;
  };

  const dismissInstallBanner = () => {
    setShowInstallBanner(false);
    localStorage.setItem('freegstbill_pwa_dismissed_at', String(Date.now()));
  };

  const handleConvertToInvoice = async (bill, targetType = 'tax-invoice') => {
    const st = String(bill.status || '').toLowerCase();
    if (
      st === 'converted'
      || st === 'cancelled'
      || bill.convertedToInvoiceId
      || bill.data?.convertedToInvoiceId
      || bill.data?.convertedLocked
    ) {
      alert('This document was already converted and is locked. Open the Tax Invoice to record any further payment.');
      return;
    }
    const dest = String(targetType || 'tax-invoice').toLowerCase();
    const allowed = ['tax-invoice', 'proforma', 'delivery-challan'];
    const toType = allowed.includes(dest) ? dest : 'tax-invoice';
    sessionStorage.removeItem('gst_invoiceDraft');
    const clone = JSON.parse(JSON.stringify(bill));
    const srcType = (bill.invoiceType || bill.data?.invoiceType || '').toLowerCase();
    clone._isDuplicate = true;
    clone.docstatus = 0;
    clone._convertToType = toType;
    clone._sourceDocId = bill.id;
    clone._sourceDocNumber = bill.invoiceNumber || bill.id;
    clone._sourceDocType = srcType;
    clone._sourceProformaId = bill.id;
    clone._sourceProformaNumber = bill.invoiceNumber || bill.id;
    clone.id = undefined;
    clone.invoiceNumber = '';
    clone.invoiceType = toType;
    if (clone.data) {
      clone.data = { ...clone.data, invoiceType: toType };
      if (clone.data.details) {
        clone.data.details = {
          ...clone.data.details,
          invoiceNumber: '',
          invoiceDate: new Date().toISOString().slice(0, 10),
          convertedFrom: bill.invoiceNumber || bill.id,
          convertedFromType: srcType,
        };
      }
    }
    const paid = Number(clone.paidAmount) || (clone.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0) || 0;
    const total = Number(clone.totalAmount) || 0;
    const isDc = toType === 'delivery-challan' || String(toType).includes('challan');

    // DC is not a receivable invoice — never carry PI/tax payments
    // (PI ₹55,460 with GST vs DC ₹47,000 without GST failed server ceiling).
    if (isDc) {
      clone.payments = [];
      clone.paidAmount = 0;
      clone.status = 'unpaid';
      clone.advanceApplied = 0;
      if (clone.data) clone.data = { ...clone.data, advanceApplied: 0 };
    } else if (Array.isArray(clone.payments) && clone.payments.length) {
      // PI cash already in Bank as advance — transfer as advance-apply (no second bank).
      clone.payments = clone.payments.map(p => ({
        ...p,
        mode: 'advance-apply',
        noBank: true,
        settlement: 'advance-apply',
        note: [p.note, 'Advance transferred from ' + (srcType || 'source') + ' ' + (bill.invoiceNumber || bill.id)].filter(Boolean).join(' | '),
        againstSourceDoc: bill.invoiceNumber || bill.id,
      }));
      clone.advanceApplied = paid;
      if (clone.data) clone.data.advanceApplied = paid;
      if (paid <= 0.009) clone.status = 'unpaid';
      else if (paid + 0.009 >= total) clone.status = 'paid';
      else clone.status = 'partial';
    } else {
      if (paid <= 0.009) clone.status = 'unpaid';
      else if (paid + 0.009 >= total) clone.status = 'paid';
      else clone.status = 'partial';
    }
    setEditingBill(clone);
    setCurrentView('new');
  };

  const enabledModules = getEnabledModules();
  const showIfModule = (moduleId) => isModuleEnabled(moduleId, enabledModules);

  // --- Nav Items & Command Palette ---
  const navItems = [
    { id: 'dashboard', icon: Home, label: 'Dashboard', module: 'dashboard', group: 'Overview' },
    { id: 'invoices', icon: FileText, label: 'Invoices', module: 'invoicing', group: 'Sales & Receivables' },
    { id: 'recurring', icon: RefreshCw, label: 'Recurring Invoices', module: 'recurring', group: 'Sales & Receivables' },
    { id: 'payment-reminders', icon: Clock, label: 'Payment Reminders', module: 'dashboard', group: 'Sales & Receivables' },
    { id: 'clients', icon: Users, label: 'Clients', module: 'clients', group: 'Sales & Receivables' },
    { id: 'vendors', icon: Truck, label: 'Vendors', module: 'clients', group: 'Purchases & Expenses' },
    { id: 'purchaseorders', icon: ShoppingBag, label: 'Purchase Orders', module: 'purchaseorders', group: 'Purchases & Expenses' },
    { id: 'purchases', icon: ShoppingCart, label: 'Purchase Bills', module: 'purchases', group: 'Purchases & Expenses' },
    { id: 'expenses', icon: Wallet, label: 'Expenses', module: 'expenses', group: 'Purchases & Expenses' },
    { id: 'workorders', icon: ClipboardList, label: 'Work Orders', module: 'workorders', group: 'Operations' },
    { id: 'documents', icon: ScrollText, label: 'Letters & BDV', module: 'lettersBdv', group: 'Operations' },
    { id: 'costcenters', icon: Database, label: 'Master data', module: 'settings', group: 'Operations' },
    // Services catalog lives inside Master data → Services tab (single source of truth; 'inventory' route kept as alias)
    { id: 'receipts', icon: Receipt, label: 'Receipts', module: 'receipts', group: 'Cash & Banking' },
    { id: 'payrecon', icon: Scale, label: 'Payment Reconciliation', module: 'reports', group: 'Cash & Banking' },
    // Bank Feed moved under Cash Book; Cash Book, General Ledger & Vouchers consolidated under Financial Books tabs (routes remain active).
    { id: 'finbooks', icon: Landmark, label: 'Financial Books', module: 'reports', group: 'Accounting' },
    { id: 'coa', icon: Layers, label: 'Chart of Accounts', module: 'reports', group: 'Accounting' },
    { id: 'budgets', icon: Target, label: 'Budgets', module: 'reports', group: 'Accounting' },
    // Service Revenue, Analytics, Audit Report & Data Export consolidated inside Reports tabs (routes remain active).
    { id: 'reports', icon: BarChart3, label: 'Reports', module: 'reports', group: 'Reports' },
    { id: 'filing', icon: ShieldCheck, label: 'GST Returns', module: 'gstReturns', group: 'Tax & Compliance' },
    { id: 'incometax', icon: Calculator, label: 'Income Tax', module: 'incomeTax', group: 'Tax & Compliance' },
    { id: 'hrm', icon: UserCheck, label: 'HRMS', module: 'hrm', group: 'HR & Payroll' },
    { id: 'tasks', icon: CheckSquare, label: 'Tasks', module: 'tasks', group: 'Administration' },
    // Workflow rules: keep route, open from Settings → Modules (reduces Administration clutter)
    // { id: 'workflows', icon: CheckSquare, label: 'Workflow rules', module: 'dashboard', group: 'Administration' },
    { id: 'activity-log', icon: History, label: 'Activity & Audit', module: 'dashboard', group: 'Administration' },
    { id: 'system-health', icon: HeartPulse, label: 'System Health', module: 'systemHealth', group: 'Administration' },
    { id: 'guide', icon: HelpCircle, label: 'User Guide', module: 'dashboard', group: 'Administration' },
    { id: 'notifications', icon: Bell, label: 'Notifications', module: 'dashboard', group: 'Administration', onClick: () => setShowNotifs(true) },
    { id: 'controlpanel', icon: SlidersHorizontal, label: 'Control Panel', module: 'settings', group: 'Administration' },
    { id: 'settings', icon: Settings, label: 'Settings', module: 'settings', group: 'Administration' },
  ].filter(item => showIfModule(item.module));

  const paletteActions = useMemo(() => {
    const acts = [
      { label: 'New Invoice', hint: 'Ctrl+N', category: 'action', run: () => { handleNewInvoice(); } },
    ];
    navItems.forEach(item => {
      acts.push({ label: 'Go to ' + item.label, hint: '', category: 'nav', run: item.onClick || (() => setCurrentView(item.id)) });
    });
    acts.push({ label: 'Go to Settings', hint: '', category: 'nav', run: () => setCurrentView('settings') });
    acts.push({ label: 'Toggle dark mode', hint: '', category: 'action', run: () => setDarkMode(d => !d) });
    acts.push({ label: 'Show keyboard shortcuts', hint: 'Ctrl+/', category: 'help', run: () => setShowShortcutsHelp(true) });
    return acts;
  }, [navItems, updateInfo, handleNewInvoice, searchCorpus]);

  const filteredPalette = paletteActions.filter(a =>
    !paletteQuery.trim() || a.label.toLowerCase().includes(paletteQuery.toLowerCase())
  );

  // --- Effects ---
  useEffect(() => {
    let cancelled = false;
    const bootLock = async () => {
      let apiUp = false;
      try {
        const h = await fetch('/api/health', { credentials: 'same-origin' });
        apiUp = !!h && h.ok;
      } catch { apiUp = false; }
      if (!apiUp) {
        try {
          const r = await fetch('/api/app-lock/status', { credentials: 'same-origin' });
          apiUp = !!r && r.ok;
        } catch { apiUp = false; }
      }
      if (cancelled) return;
      if (!apiUp) {
        setServerDown(true);
        setLockBootDone(true);
        let wasEnabled = false;
        try { wasEnabled = localStorage.getItem(LOCK_FLAG_KEY) === '1'; } catch {}
        if (wasEnabled) {
          setAppLockEnabled(true);
          setUnlocked(false);
        }
        return;
      }
      setServerDown(false);
      try {
        const r = await fetch('/api/app-lock/status', { credentials: 'same-origin' });
        const j = await r.json();
        if (cancelled) return;
        setAppLockPrefs({
          autoLockEnabled: j.autoLockEnabled !== false,
          autoLockMinutes: Number(j.autoLockMinutes) || 15,
        });
        try { localStorage.setItem(LOCK_FLAG_KEY, j.enabled ? '1' : '0'); } catch {}
        if (j.enabled) {
          setAppLockEnabled(true);
          let sessionOk = false;
          let hasToken = false;
          try {
            sessionOk = sessionStorage.getItem(PIN_SESSION_KEY) === '1';
            hasToken = !!(sessionStorage.getItem('sd_session_token') || '');
          } catch {}
          if (!sessionOk || !hasToken) {
            try {
              sessionStorage.removeItem(PIN_SESSION_KEY);
              sessionStorage.removeItem('sd_session_token');
            } catch {}
            setUnlocked(false);
          } else {
            setAppUnlocked(true);
          }
        } else {
          setAppLockEnabled(false);
          setUnlocked(true);
        }
      } catch {
        if (cancelled) return;
        setServerDown(true);
        let wasEnabled = false;
        try { wasEnabled = localStorage.getItem(LOCK_FLAG_KEY) === '1'; } catch {}
        if (wasEnabled) {
          setAppLockEnabled(true);
          setUnlocked(false);
        }
      } finally {
        if (!cancelled) setLockBootDone(true);
      }
    };
    bootLock();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!appLockEnabled || !appUnlocked || !appLockPrefs.autoLockEnabled) return;
    const mark = () => { lastActivityRef.current = Date.now(); };
    const evs = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'];
    evs.forEach(e => window.addEventListener(e, mark, { passive: true }));
    const t = setInterval(() => {
      const mins = Number(appLockPrefs.autoLockMinutes) || 15;
      if (Date.now() - lastActivityRef.current > mins * 60 * 1000) {
        setUnlocked(false);
      }
    }, 15000);
    return () => {
      evs.forEach(e => window.removeEventListener(e, mark));
      clearInterval(t);
    };
  }, [appLockEnabled, appUnlocked, appLockPrefs.autoLockEnabled, appLockPrefs.autoLockMinutes]);

  useEffect(() => {
    const onLock = () => { if (appLockEnabled) setUnlocked(false); };
    const onPrefs = (e) => {
      if (e?.detail) setAppLockPrefs(p => ({ ...p, ...e.detail }));
      if (e?.detail?.enabled === false) { setAppLockEnabled(false); setUnlocked(true); try { localStorage.setItem(LOCK_FLAG_KEY, '0'); } catch {} }
      if (e?.detail?.enabled === true) { setAppLockEnabled(true); setUnlocked(true); try { localStorage.setItem(LOCK_FLAG_KEY, '1'); } catch {} }
    };
    window.addEventListener('sd-app-lock-now', onLock);
    const onNeedPin = () => { if (appLockEnabled) setUnlocked(false); };
    window.addEventListener('sd-app-lock-required', onNeedPin);
    window.addEventListener('sd-app-lock-prefs', onPrefs);
    return () => {
      window.removeEventListener('sd-app-lock-now', onLock);
      window.removeEventListener('sd-app-lock-required', onNeedPin);
      window.removeEventListener('sd-app-lock-prefs', onPrefs);
    };
  }, [appLockEnabled]);

  useEffect(() => {
    hydratePrintSettingsFromServer().catch(() => {});
    hydrateChartPrefsFromServer().catch(() => {});
    try { loadMasterDataFromServer && loadMasterDataFromServer(); } catch (e) { }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch('/api/check-update');
        const data = await res.json();
        if (!cancelled) setUpdateInfo(data);
      } catch { }
    };
    const initial = setTimeout(check, 5000);
    const interval = setInterval(check, 6 * 60 * 60 * 1000);
    return () => { cancelled = true; clearTimeout(initial); clearInterval(interval); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const compute = async () => {
      try {
        const [bills, products, stockAlertCfg] = await Promise.all([
          getAllBills().catch(() => []),
          getAllProducts().catch(() => []),
          getStockAlertSettings().catch(() => ({ enabled: true, threshold: 5 })),
        ]);
        if (cancelled) return;
        const today = new Date().toISOString().split('T')[0];
        const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 3);
        const tomorrowStr = tomorrow.toISOString().split('T')[0];
        const isOpenBillForDue = (b) => {
          const st = String(b?.status || '').toLowerCase();
          if (['paid', 'cancelled', 'canceled', 'converted', 'credit-adjusted', 'credit-balance'].includes(st)) return false;
          if (b?.deleted || b?.isDeleted || b?.is_deleted || b?.convertedToInvoiceId) return false;
          const t = String(b?.invoiceType || b?.data?.invoiceType || '').toLowerCase();
          if (/quotation|quote|estimate|delivery|challan|credit/.test(t)) return false;
          const openAmt = (Number(b?.totalAmount) || 0) - (Number(b?.paidAmount) || 0) - (Number(b?.cnApplied) || 0);
          return openAmt > 0.01;
        };
        const overdue = bills.filter(b => {
          if (!isOpenBillForDue(b)) return false;
          const d = b.data?.details?.dueDate;
          return d && d < today;
        });
        const dueSoon = bills.filter(b => {
          if (!isOpenBillForDue(b)) return false;
          const d = b.data?.details?.dueDate;
          return d && d >= today && d <= tomorrowStr;
        });
        const stockThreshold = Number(stockAlertCfg?.threshold ?? 5);
        const lowStock = stockAlertCfg?.enabled === false
          ? []
          : products.filter(p => (p.stock ?? 999) <= stockThreshold);
        const filings = getUpcomingFilings().filter(f => f.daysAway <= 10);
        
        let autoFire = null;
        try {
          const r = await fetch('/api/meta/lastRecurringAutoFire');
          if (r.ok) {
            const j = await r.json();
            if (j.value && j.value.date === today && j.value.count > 0) autoFire = j.value;
          }
        } catch { }
        let sesOverdue = [], sesDueToday = [];
        try {
          const ses = getSesReminderBuckets();
          sesOverdue = ses.overdue || [];
          sesDueToday = ses.dueToday || [];
        } catch (_) {}
        setNotifications({ overdue, dueSoon, lowStock, filings, autoFire, sesOverdue, sesDueToday });
      } catch { }
    };
    compute();
    const interval = setInterval(compute, 10 * 60 * 1000);
    return () => { cancelled = true; clearInterval(interval); };
  }, [currentView]);

  useEffect(() => {
    try {
      const msg = consumeDailySesNag();
      if (msg) {
        setTimeout(() => {
          try { toast(msg, 'warning', 9000); } catch (_) {}
        }, 1800);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    Promise.all([
      getAllBills().catch(() => []),
      getAllClients().catch(() => []),
      getAllProducts().catch(() => []),
    ]).then(([bills, clients, products]) => {
      setSearchCorpus({
        bills: bills.slice(0, 100),
        clients: clients.slice(0, 200),
        products: products.slice(0, 200),
      });
    });
  }, [showPalette]);

  useEffect(() => {
    let cancelled = false;
    const checkServer = async () => {
      try {
        // /api/health is always allowed even when PIN-locked.
        // Do NOT use /api/profile here — locked sessions return 401 and
        // used to show the false "Quick Start" (server down) screen.
        const health = await fetch('/api/health', {
          signal: AbortSignal.timeout(3000),
          credentials: 'same-origin',
        });
        if (health.ok) {
          if (cancelled) return;
          setServerDown(false);
          setServerStatus('online');
          // Profile only after unlock / when session allows
          if (!profileLoaded.current) {
            try {
              let _tok = '';
              try { _tok = sessionStorage.getItem('sd_session_token') || ''; } catch (_) {}
              const res = await fetch('/api/profile', {
                signal: AbortSignal.timeout(3000),
                credentials: 'same-origin',
                headers: _tok ? { Authorization: 'Bearer ' + _tok, 'X-SD-Session': _tok } : {},
              });
              if (res.ok) {
                profileLoaded.current = true;
                const p = await res.json();
                setProfile(p);
                if (!p.businessName && !localStorage.getItem('freegstbill_onboarded')) {
                  setShowWelcome(true);
                }
              }
              // 401 app-locked → still online; PinLockGate handles unlock
            } catch (_) { /* profile optional while locked */ }
          }
          return;
        }
        throw new Error('health not ok');
      } catch {
        if (!cancelled) {
          setServerDown(true);
          setServerStatus('offline');
        }
      }
    };

    checkServer();
    retryTimer.current = setInterval(checkServer, 5000);
    return () => {
      cancelled = true;
      if (retryTimer.current) clearInterval(retryTimer.current);
    };
  }, []);

  useEffect(() => {
    const dismissedAt = localStorage.getItem('freegstbill_pwa_dismissed_at');
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches
      || window.navigator.standalone === true; 
    if (isStandalone) return;
    if (dismissedAt) {
      const days = (Date.now() - Number(dismissedAt)) / 86400000;
      if (days < 14) return;
    }

    const handler = (e) => {
      e.preventDefault();
      deferredPrompt.current = e;
      setShowInstallBanner(true);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  useEffect(() => {
    sessionStorage.setItem('gst_currentView', currentView);
  }, [currentView]);

  useEffect(() => {
    if (editingBill) {
      sessionStorage.setItem('gst_editingBill', JSON.stringify(editingBill));
    } else {
      sessionStorage.removeItem('gst_editingBill');
    }
  }, [editingBill]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    localStorage.setItem('freegstbill_theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    if (serverStatus === 'online') {
      getAllProfiles().then(setAllProfiles).catch(() => {});
    }
  }, [serverStatus]);

  useEffect(() => {
    if (!showProfileMenu) return;
    const handler = (e) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setShowProfileMenu(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showProfileMenu]);

  useEffect(() => {
    const map = { new: 'invoicing', clients: 'clients', inventory: 'inventory', expenses: 'expenses', purchases: 'purchases', recurring: 'recurring', receipts: 'receipts', reports: 'reports', filing: 'gstReturns' };
    const moduleForView = map[currentView];
    if (moduleForView && !isModuleEnabled(moduleForView, enabledModules)) {
      setCurrentView('dashboard');
    }
  }, [currentView, JSON.stringify(enabledModules)]);

  useEffect(() => {
    const onOpen = (ev) => {
      const bill = ev?.detail;
      if (bill) handleEditInvoice(bill);
    };
    const onSetView = (ev) => {
      const target = ev?.detail;
      if (typeof target === 'string' && target) requestNavWithGuard(() => setCurrentView(target));
      else if (target && typeof target === 'object' && typeof target.view === 'string') {
        requestNavWithGuard(() => setCurrentView(target.view));
      }
    };
    window.addEventListener('sd-open-invoice', onOpen);
    window.addEventListener('sd-set-view', onSetView);
    window.addEventListener('sd-navigate', onSetView);
    return () => {
      window.removeEventListener('sd-open-invoice', onOpen);
      window.removeEventListener('sd-set-view', onSetView);
      window.removeEventListener('sd-navigate', onSetView);
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      const editable = tag === 'input' || tag === 'textarea' || e.target?.isContentEditable;
      if (e.key === 'k' || e.key === 'K') {
        e.preventDefault();
        setShowPalette(p => !p);
        setPaletteQuery('');
        setPaletteIdx(0);
      } else if (e.key === '/') {
        e.preventDefault();
        setShowShortcutsHelp(s => !s);
      } else if ((e.key === 'n' || e.key === 'N') && !editable) {
        e.preventDefault();
        handleNewInvoice();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const mirrorTitleToAria = (root = document) => {
      root.querySelectorAll('button.icon-btn[title]:not([aria-label])').forEach(btn => {
        btn.setAttribute('aria-label', btn.getAttribute('title'));
      });
    };
    mirrorTitleToAria();
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.addedNodes.length) {
          for (const node of m.addedNodes) {
            if (node.nodeType === 1) { 
              if (node.matches?.('button.icon-btn[title]:not([aria-label])')) {
                node.setAttribute('aria-label', node.getAttribute('title'));
              }
              mirrorTitleToAria(node);
            }
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const onEsc = (e) => {
      if (e.key !== 'Escape') return;
      const overlays = Array.from(document.querySelectorAll('.modal-overlay'));
      const top = overlays[overlays.length - 1];
      if (!top) return;
      if (showPalette) return;
      top.click();
    };
    window.addEventListener('keydown', onEsc);
    return () => { observer.disconnect(); window.removeEventListener('keydown', onEsc); };
  }, [showPalette]);

  useEffect(() => {
    if (!showPalette) return;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); setShowPalette(false); return; }
      if (e.key === 'ArrowDown') { e.preventDefault(); setPaletteIdx(i => Math.min(i + 1, filteredPalette.length - 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setPaletteIdx(i => Math.max(i - 1, 0)); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        const action = filteredPalette[paletteIdx];
        if (action) { action.run(); setShowPalette(false); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showPalette, paletteIdx, filteredPalette]);

  // Tally/Zoho-style quick keyboard shortcuts (Alt+I/V/B/G/R/H) — ignored while typing in fields
  useEffect(() => {
    const onAltNav = (e) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      const k = String(e.key || '').toLowerCase();
      if (k === 'i') { e.preventDefault(); handleNewInvoice(); }
      else if (k === 'v') { e.preventDefault(); requestNavWithGuard(() => setCurrentView('finbooks')); }
      else if (k === 'b') { e.preventDefault(); requestNavWithGuard(() => setCurrentView('cashbook')); }
      else if (k === 'g') { e.preventDefault(); requestNavWithGuard(() => setCurrentView('filing')); }
      else if (k === 'r') { e.preventDefault(); requestNavWithGuard(() => setCurrentView('reports')); }
      else if (k === 'h') { e.preventDefault(); requestNavWithGuard(() => setCurrentView('hrm')); }
    };
    window.addEventListener('keydown', onAltNav);
    return () => window.removeEventListener('keydown', onAltNav);
  }, [handleNewInvoice]);

  if (serverDown) {
    return (
      <ServerDownPanel
        onRetry={() => {
          setServerStatus('checking');
          fetch('/api/health', { credentials: 'same-origin' })
            .then((r) => {
              if (r.ok) {
                setServerDown(false);
                setServerStatus('online');
              } else {
                toast('Server still offline — start SD Dynamics (HTA / Start-SD-Dynamics.bat)', 'warning');
              }
            })
            .catch(() => toast('Server still offline — start the app from the HTA or Start-SD-Dynamics.bat', 'warning'));
        }}
      />
    );
  }

  if (showWelcome) {
    return (
      <>
        <WelcomeGuide onComplete={(p) => {
          if (p) setProfile(p);
          setShowWelcome(false);
        }} />
        <ToastContainer />
        <ConfirmModalContainer />
      </>
    );
  }

  const showResumeSetupPill = (() => {
    try {
      const ps = getPrintSettings();
      return !showWizard && ps.onboardingComplete === true && ps.onboardingSkipped === true;
    } catch { return false; }
  })();

  if (!lockBootDone) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, background: 'var(--bg, #f1f5f9)', color: 'var(--text, #0f172a)' }}>
        <div
          className="sd-brand-badge sd-brand-badge-lg"
          aria-hidden="true"
          style={{
            width: 54, height: 54, minWidth: 54, borderRadius: 14,
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            background: 'linear-gradient(145deg, #2563eb 0%, #1d4ed8 100%)',
            color: '#ffffff', fontWeight: 800, fontSize: 20, letterSpacing: '0.02em',
            boxShadow: '0 4px 16px rgba(37, 99, 235, 0.36)',
          }}
        >SD</div>
        <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--text-muted, #64748b)' }}>Starting SD Dynamics…</div>
      </div>
    );
  }

  if (appLockEnabled && !appUnlocked) {
    return (
      <PinLockGate
        onUnlock={() => {
          try { sessionStorage.setItem(PIN_SESSION_KEY, '1'); } catch (_) {}
          setUnlocked(true);
          lastActivityRef.current = Date.now();
          try { window.dispatchEvent(new CustomEvent('sd-data-refresh')); } catch (_) {}
        }}
        autoLockMinutes={appLockPrefs.autoLockMinutes}
        autoLockEnabled={appLockPrefs.autoLockEnabled}
      />
    );
  }

  return (
    <div className={'app-layout' + (sidebarCollapsed && !sidebarHovered ? ' app-layout-sidebar-collapsed' : '')}>
      <TopProgressBar triggerKey={currentView + '_' + businessKey} />
      {showWizard && <SetupWizard onClose={() => setShowWizard(false)} />}
      {showResumeSetupPill && (
        <button type="button"
          onClick={() => setShowWizard(true)}
          title="Come back to the setup wizard — pick a business type, paper size, and language."
          style={{
            position: 'fixed', bottom: '1.25rem', right: '1.25rem', zIndex: 9998,
            padding: '0.6rem 1rem', borderRadius: 999,
            background: 'var(--primary)', color: '#fff', border: 'none',
            fontSize: '0.85rem', fontWeight: 600, cursor: 'pointer',
            boxShadow: '0 6px 20px rgba(30,64,175,0.35), 0 2px 4px rgba(0,0,0,0.15)',
            display: 'flex', alignItems: 'center', gap: '0.4rem',
          }}>
          ✨ Finish setup
        </button>
      )}
      <div className="mobile-topbar">
        <button type="button" className="mobile-topbar-btn" onClick={() => setNavOpen(true)}
          aria-label="Open menu" aria-expanded={navOpen}>
          <Menu size={22} />
        </button>
        <span className="mobile-topbar-title">SD Dynamics</span>
        <span className="mobile-topbar-business">{profile?.businessName || ''}</span>
        <OnlineStatusDot status={serverStatus} />
        <TopCreateMenu onNewInvoice={handleNewInvoice} />
      </div>
      {navOpen && <div className="sidebar-backdrop" onClick={() => setNavOpen(false)} aria-hidden="true" />}
      <div
        className={'sidebar' + (navOpen ? ' sidebar-open' : '') + (sidebarCollapsed && !sidebarHovered && !navOpen ? ' sidebar-collapsed' : '') + (sidebarExpanded ? ' sidebar-expanded' : '')}
        onClick={closeNavAfterPick}
        onMouseEnter={() => setSidebarHovered(true)}
        onMouseLeave={() => setSidebarHovered(false)}
      >
        <div className="sidebar-header sidebar-brand">
          <div
            className="sd-brand-badge"
            title="SD Dynamics"
            aria-label="SD Dynamics"
            style={{
              width: 38, height: 38, minWidth: 38, borderRadius: 10,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: 'linear-gradient(145deg, #2563eb 0%, #1d4ed8 100%)',
              color: '#ffffff', fontWeight: 800, fontSize: 14, letterSpacing: '0.02em', lineHeight: 1,
              boxShadow: '0 3px 10px rgba(37, 99, 235, 0.34)', flexShrink: 0, userSelect: 'none',
            }}
          >SD</div>
          <div className="sidebar-brand-text">
            <h1 className="brand-name sidebar-title">{(typeof localStorage !== 'undefined' && localStorage.getItem('sd_brand_title')) || 'SD Dynamics'}</h1>
            <p className="sidebar-subtitle">{(typeof localStorage !== 'undefined' && localStorage.getItem('sd_brand_subtitle')) || 'Service ERP'}</p>
          </div>
          <button
            type="button"
            className="sidebar-pin-btn"
            title={sidebarCollapsed ? 'Pin sidebar open (disable auto-hide)' : 'Enable auto-hide sidebar'}
            onClick={(e) => { e.stopPropagation(); toggleSidebarPin(); }}
            aria-label={sidebarCollapsed ? 'Pin sidebar open' : 'Enable auto-hide sidebar'}
          >
            {sidebarCollapsed ? <Pin size={15} /> : <PinOff size={15} />}
          </button>
        </div>

        <div className="profile-switcher" ref={profileMenuRef} style={{ position: 'relative' }}>
          <div className="profile-switcher-row">
            <button
              className="profile-switcher-btn"
              onClick={() => setShowProfileMenu(v => !v)}
              title={profile?.businessName ? `${profile.businessName}${profile?.gstin ? ' · ' + profile.gstin : ''} (click to switch)` : 'Switch business profile'}
              style={{ cursor: 'pointer', minWidth: 0 }}
            >
              <Building2 size={14} style={{ flexShrink: 0 }} />
              <span
                className="profile-switcher-name"
                style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'left', flex: 1, minWidth: 0 }}
                title={profile?.businessName || 'My Business'}
              >
                {profile?.businessName || 'Business'}
              </span>
              <ChevronDown size={13} style={{ marginLeft: 'auto', opacity: 0.6, flexShrink: 0 }} />
            </button>
            <button
              className="profile-switcher-edit"
              onClick={() => { setShowProfileMenu(false); setCurrentView('settings'); }}
              title="Edit business profile"
            >
              <Pencil size={13} />
            </button>
          </div>
          {showProfileMenu && (
            <div className="profile-switcher-menu">
              {allProfiles.map(bp => {
                const isActive = (bp.id && profile?.id && String(bp.id) === String(profile.id))
                  || (bp.gstin && profile?.gstin && bp.gstin.trim().toUpperCase() === profile.gstin.trim().toUpperCase())
                  || (bp.businessName?.trim().toLowerCase() === profile?.businessName?.trim().toLowerCase());
                return (
                  <button
                    key={bp.id || bp.gstin || bp.businessName}
                    className={'profile-switcher-item' + (isActive ? ' active' : '')}
                    onClick={() => handleSwitchProfile(bp)}
                    title={bp.gstin || bp.businessName}
                  >
                    <div style={{ fontWeight: isActive ? 700 : 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {bp.businessName}
                    </div>
                    {bp.gstin && (
                      <div style={{ fontSize: '0.68rem', opacity: 0.7, fontFamily: 'monospace' }}>{bp.gstin}</div>
                    )}
                  </button>
                );
              })}
              <button
                className="profile-switcher-item profile-switcher-manage"
                onClick={() => { setShowProfileMenu(false); setCurrentView('settings'); }}
              >
                Manage profiles...
              </button>
            </div>
          )}
        </div>

        <nav className="sidebar-nav">
          {(() => {
            const groups = [];
            let cur = null;
            navItems.forEach((item) => {
              const g = item.group || 'Overview';
              if (!cur || cur.name !== g) {
                cur = { name: g, items: [] };
                groups.push(cur);
              }
              cur.items.push(item);
            });
            return groups.map((grp) => {
              const open = expandedGroups[grp.name] !== false;
              return (
                <div key={grp.name} className="nav-group">
                  {grp.name !== 'Overview' && (
                    <button
                      type="button"
                      className={'nav-group-header' + (open ? ' open' : '')}
                      onClick={() => toggleNavGroup(grp.name)}
                      aria-expanded={open}
                      title={open ? ('Collapse ' + grp.name) : ('Expand ' + grp.name)}
                    >
                      <span className="nav-group-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        {(() => {
                          const GI = {
                            Sales: FileText,
                            'Sales & Receivables': FileText,
                            Purchase: ShoppingCart,
                            'Purchases & Expenses': ShoppingCart,
                            Work: ClipboardList,
                            Operations: ClipboardList,
                            Money: Banknote,
                            'Cash & Banking': Banknote,
                            Books: BookOpen,
                            Accounting: BookOpen,
                            Compliance: BarChart3,
                            'Tax & Compliance': BarChart3,
                            Reports: BarChart3,
                            'Reports & Analytics': BarChart3,
                            System: Settings,
                            Administration: Settings,
                            'Administration & Settings': Settings,
                            HR: Users,
                            Overview: Home,
                          };
                          const Ic = GI[grp.name];
                          return Ic ? <Ic size={14} strokeWidth={2} aria-hidden /> : null;
                        })()}
                        <span className="nav-group-text">{grp.name}</span>
                      </span>
                      <span className="nav-group-chevron">▸</span>
                    </button>
                  )}
                  {(open || grp.name === 'Overview' || (sidebarCollapsed && !sidebarHovered && !navOpen)) && grp.items.map((item) => {
                    const isActive = currentView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-current={isActive ? 'page' : undefined}
                        className={'nav-btn ' + (isActive ? 'nav-btn-active' : '')}
                        onClick={() => requestNavWithGuard(item.onClick || (() => setCurrentView(item.id)))}
                        title={item.label}
                        style={item.id === 'notifications' && notifTotal > 0 ? { position: 'relative' } : undefined}
                      >
                        {item.id === 'darkmode'
                          ? (darkMode ? <Sun size={18} /> : <Moon size={18} />)
                          : <item.icon size={18} />}
                        <span className="nav-label">
                          {item.id === 'darkmode' ? (darkMode ? 'Light Mode' : 'Dark Mode') : item.label}
                        </span>
                        {item.id === 'notifications' && notifTotal > 0 && (
                          <span style={{
                            marginLeft: 'auto', minWidth: 18, height: 18, padding: '0 5px', borderRadius: '9px',
                            background: 'var(--danger)', color: '#fff',
                            fontSize: '0.65rem', fontWeight: 700,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                          }}>{notifTotal > 99 ? '99+' : notifTotal}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            });
          })()}
          <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {updateBannerVisible && (
              <button
                className="nav-btn"
                onClick={() => setShowUpdateModal(true)}
                title={'v' + updateInfo.latest + ' is available'}
                style={{
                  background: 'var(--info-bg)',
                  borderColor: 'var(--info-border)',
                  color: 'var(--info-text)',
                  fontWeight: 600,
                  position: 'relative',
                }}
              >
                <Download size={18} />
                <span style={{ flex: 1, textAlign: 'left' }}>
                  Update to v{updateInfo.latest}
                </span>
                <span style={{
                  width: 8, height: 8, borderRadius: '50%',
                  background: '#f59e0b', boxShadow: '0 0 0 3px rgba(245,158,11,0.25)',
                  flexShrink: 0,
                }} />
              </button>
            )}
            {!(sidebarCollapsed && !sidebarHovered) && (
              <div style={{
                padding: '6px 10px 4px',
                fontSize: '0.68rem',
                color: 'var(--text-muted, #94a3b8)',
                textAlign: 'center',
                borderTop: '1px solid var(--border, rgba(148,163,184,0.18))',
                letterSpacing: '0.01em',
                userSelect: 'none',
              }}>
                App developed by <strong style={{ color: 'var(--text-secondary, #475569)' }}>Bharat</strong>
              </div>
            )}
          </div>
        </nav>
      </div>

      {showInstallBanner && (
        <div className="pwa-install-banner">
          <Download size={18} />
          <span>
            <strong>Install as Desktop App</strong> — own icon, no browser chrome.
          </span>
          <button className="pwa-install-btn" onClick={handleInstallPWA}>Install App</button>
          <button className="pwa-dismiss-btn" onClick={dismissInstallBanner} title="Remind me later"><X size={16} /></button>
        </div>
      )}
      <div className="main-content">
        {(currentView === 'dashboard' || currentView === 'invoices') && (
          <Dashboard
            key={businessKey + '_' + (currentView === 'invoices' ? 'inv' : 'dash')}
            listMode={currentView === 'invoices'}
            onNew={handleNewInvoice}
            onEdit={handleEditInvoice}
            onDuplicate={handleDuplicateInvoice}
            onConvert={handleConvertToInvoice}
            onOpenProducts={() => { try { sessionStorage.setItem('sd_master_tab', 'services'); } catch (_) {} setCurrentView('costcenters'); }}
            activeProfile={profile}
            onOpenSearch={() => setShowPalette(true)}
            onOpenNotifs={() => setShowNotifs(true)}
            notifCount={notifTotal}
            darkMode={darkMode}
            onToggleTheme={() => setDarkMode(d => !d)}
            onLogout={() => {
              try { setUnlocked(false); } catch (_) {}
              try { window.dispatchEvent(new CustomEvent('sd-app-lock-now')); } catch (_) {}
            }}
          />
        )}
        {currentView === 'new' && (
          <Suspense fallback={<ViewLoading />}>
            <InvoiceGenerator
              onBack={() => { setEditingBill(null); setCurrentView('invoices'); }}
              profile={profile} editingBill={editingBill}
            />
          </Suspense>
        )}
        <Suspense fallback={<ViewLoading />}>
        {currentView === 'vendors' && (
          <VendorsView key={businessKey} />
        )}
        {currentView === 'clients' && (
          <ClientsView key={businessKey} onNew={handleNewInvoice} onEdit={handleEditInvoice} onDuplicate={handleDuplicateInvoice} />
        )}
        {currentView === 'inventory' && (
          <InventoryView key={businessKey} />
        )}
        {currentView === 'expenses' && (
          <ExpenseTracker key={businessKey} />
        )}
        {currentView === 'purchases' && (
          <PurchaseBills key={businessKey} />
        )}
        {currentView === 'workorders' && (
          <WorkOrdersView key={businessKey} onConvertToInvoice={handleWoConvertToInvoice} onOpenInvoice={handleEditInvoice} />
        )}
        {currentView === 'documents' && (
          <Suspense fallback={<ViewLoading />}><DocumentsView key={businessKey} /></Suspense>
        )}
        {currentView === 'purchaseorders' && (
          <PurchaseOrdersView key={businessKey} />
        )}
        {currentView === 'cashbook' && (
          <Suspense fallback={<ViewLoading />}><FinancialBooksView key={businessKey} initialTab="cashbook" /></Suspense>
        )}
        {currentView === 'costcenters' && (
          <CostCentersView key={businessKey} />
        )}
        {currentView === 'coa' && (
          <ChartOfAccountsView key={businessKey} />
        )}
        {currentView === 'generalledger' && (
          <Suspense fallback={<ViewLoading />}><FinancialBooksView key={businessKey} initialTab="gl" /></Suspense>
        )}
        {currentView === 'servicerev' && (
          <Suspense fallback={<ViewLoading />}><ServiceRevenueReport key={businessKey} /></Suspense>
        )}
        {currentView === 'finbooks' && (
          <Suspense fallback={<ViewLoading />}><FinancialBooksView key={businessKey} initialTab="tb" /></Suspense>
        )}
        {currentView === 'budgets' && (
          <Suspense fallback={<ViewLoading />}><BudgetSettingsView key={businessKey} /></Suspense>
        )}
        {currentView === 'payrecon' && (
          <PaymentReconView key={businessKey} />
        )}
        {currentView === 'bankfeed' && (
          <Suspense fallback={<ViewLoading />}><BankFeedView key={businessKey} /></Suspense>
        )}
        {currentView === 'vouchers' && (
          <Suspense fallback={<ViewLoading />}><FinancialBooksView key={businessKey} initialTab="vouchers" /></Suspense>
        )}
        {currentView === 'recurring' && (
          <RecurringInvoices key={businessKey} onEdit={handleEditInvoice} />
        )}
        {currentView === 'receipts' && (
          <ReceiptVoucher key={businessKey} />
        )}
        {currentView === 'analytics' && (
          <ReportsView key={businessKey} initialTab="analytics" />
        )}
        {currentView === 'reports' && (
          <ReportsView key={businessKey} initialTab="pl" />
        )}
        {currentView === 'dataexport' && (
          <Suspense fallback={<ViewLoading />}><DataExportView key={businessKey} /></Suspense>
        )}
        {currentView === 'filing' && (
          <GSTReturns key={businessKey} />
        )}
        {currentView === 'incometax' && (
          <IncomeTax key={businessKey} />
        )}
        {currentView === 'guide' && (
          <UserGuideView />
        )}
        {currentView === 'workflows' && (
          <Suspense fallback={<ViewLoading />}><WorkflowRulesView key={businessKey} /></Suspense>
        )}
        {currentView === 'tasks' ? (
            <Suspense fallback={null}><TasksView key={businessKey} /></Suspense>
          ) : currentView === 'hrm' ? <HrmView key={businessKey} />
        : currentView === 'activity-log' ? <ActivityLogView key={businessKey} />
        : currentView === 'system-health' ? (
          <Suspense fallback={<ViewLoading />}><SystemHealthView key={businessKey} /></Suspense>
        )
        : currentView === 'payment-reminders' ? (
          <Suspense fallback={<ViewLoading />}><PaymentRemindersView key={businessKey} /></Suspense>
        )
        : currentView === 'einvoice' ? (
          <Suspense fallback={<ViewLoading />}><SettingsView /></Suspense>
        )
        : currentView === 'chart-settings' ? (
          <SettingsView onSaved={(p) => { setProfile(p); refreshProfiles(); }} />
        ) : currentView === 'settings' && (
          <SettingsView onSaved={(p) => { setProfile(p); refreshProfiles(); }} />
        )}
        {currentView === 'controlpanel' && (
          <ControlPanel />
        )}
        </Suspense>
      </div>

      {showNotifs && (
        <div className="modal-overlay" onClick={() => setShowNotifs(false)}>
          <div className="modal-content" style={{ maxWidth: '480px' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <h3 className="section-title" style={{ margin: 0 }}>Notifications</h3>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                {dismissableCount > 0 && (
                  <button
                    type="button"
                    className="btn"
                    onClick={markAllNotifsRead}
                    style={{ fontSize: '0.78rem', padding: '0.3rem 0.6rem' }}
                    title="Clear these notifications. They return if something new happens.">
                    Mark all as read
                  </button>
                )}
                <button className="icon-btn" onClick={() => setShowNotifs(false)} title="Close"><X size={18} /></button>
              </span>
            </div>
            {notifTotal === 0 ? (
              <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.5rem 0', margin: 0 }}>
                All clear ✨ — nothing needs your attention right now.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {isLive('autoFire') && (
                  <button type="button" className="notice notice-info" onClick={() => { setShowNotifs(false); setCurrentView('dashboard'); }} style={{ cursor: 'pointer', border: 'none', textAlign: 'left' }}>
                    <span className="notice-icon">🔁</span>
                    <div style={{ flex: 1 }}>
                      <strong>{notifications.autoFire.count} recurring invoice{notifications.autoFire.count !== 1 ? 's' : ''} auto-generated today</strong>
                    </div>
                  </button>
                )}
                {isLive('overdue') && (
                  <button type="button" className="notice notice-danger" onClick={() => { setShowNotifs(false); setCurrentView('dashboard'); }} style={{ cursor: 'pointer', border: 'none', textAlign: 'left' }}>
                    <span className="notice-icon">⚠</span>
                    <div style={{ flex: 1 }}>
                      <strong>{notifications.overdue.length} overdue invoice{notifications.overdue.length !== 1 ? 's' : ''}</strong>
                    </div>
                  </button>
                )}
                {isLive('dueSoon') && (
                  <button type="button" className="notice notice-warn" onClick={() => { setShowNotifs(false); setCurrentView('dashboard'); }} style={{ cursor: 'pointer', border: 'none', textAlign: 'left' }}>
                    <span className="notice-icon">⏰</span>
                    <div style={{ flex: 1 }}>
                      <strong>{notifications.dueSoon.length} invoice{notifications.dueSoon.length !== 1 ? 's' : ''} due in next 3 days</strong>
                    </div>
                  </button>
                )}
                {isLive('filings') && (
                  <button type="button" className="notice notice-info" onClick={() => { setShowNotifs(false); setCurrentView('filing'); }} style={{ cursor: 'pointer', border: 'none', textAlign: 'left' }}>
                    <span className="notice-icon">📋</span>
                    <div style={{ flex: 1 }}>
                      <strong>{notifications.filings.length} GST filing{notifications.filings.length !== 1 ? 's' : ''} due in next 10 days</strong>
                    </div>
                  </button>
                )}
                {isLive('lowStock') && (
                  <button type="button" className="notice notice-warn" onClick={() => { setShowNotifs(false); setCurrentView('inventory'); }} style={{ cursor: 'pointer', border: 'none', textAlign: 'left' }}>
                    <span className="notice-icon">📦</span>
                    <div style={{ flex: 1 }}>
                      <strong>{notifications.lowStock.length} low stock item{notifications.lowStock.length !== 1 ? 's' : ''}</strong>
                    </div>
                  </button>
                )}
                {isLive('sesOverdue') && (
                  <button type="button" className="notice notice-danger" onClick={() => { setShowNotifs(false); setCurrentView('tasks'); }} style={{ cursor: 'pointer', border: 'none', textAlign: 'left' }}>
                    <span className="notice-icon">🏗</span>
                    <div style={{ flex: 1 }}>
                      <strong>{(notifications.sesOverdue || []).length} SES follow-up overdue</strong>
                    </div>
                  </button>
                )}
                {isLive('sesDueToday') && (
                  <button type="button" className="notice notice-warn" onClick={() => { setShowNotifs(false); setCurrentView('tasks'); }} style={{ cursor: 'pointer', border: 'none', textAlign: 'left' }}>
                    <span className="notice-icon">🏗</span>
                    <div style={{ flex: 1 }}>
                      <strong>{(notifications.sesDueToday || []).length} SES due today</strong>
                    </div>
                  </button>
                )}
              </div>
            )}
            {!(sidebarCollapsed && !sidebarHovered) && (
              <div style={{
                padding: '6px 10px 4px',
                fontSize: '0.68rem',
                color: 'var(--text-muted, #94a3b8)',
                textAlign: 'center',
                borderTop: '1px solid var(--border, rgba(148,163,184,0.18))',
                letterSpacing: '0.01em',
                userSelect: 'none',
              }}>
                App developed by <strong style={{ color: 'var(--text-secondary, #475569)' }}>Bharat</strong>
              </div>
            )}
          </div>
        </div>
      )}

      {showPalette && (
        <div className="modal-overlay" onClick={() => setShowPalette(false)}>
          <div className="modal-content" style={{ maxWidth: '520px', padding: 0, overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 1rem', borderBottom: '1px solid var(--border-color)' }}>
              <Search size={16} style={{ color: 'var(--text-muted)' }} />
              <input autoFocus type="text" placeholder="Type a command or page name..."
                value={paletteQuery}
                onChange={e => { setPaletteQuery(e.target.value); setPaletteIdx(0); }}
                className="form-input" style={{ border: 0, background: 'transparent', flex: 1, fontSize: '0.95rem' }} />
              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Esc</span>
            </div>
            <div style={{ maxHeight: '360px', overflowY: 'auto' }}>
              {filteredPalette.length === 0 && (
                <p style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '1.25rem', margin: 0, fontSize: '0.85rem' }}>
                  Nothing matches query.
                </p>
              )}
              {filteredPalette.map((a, i) => (
                <button key={a.label} type="button"
                  onClick={() => { a.run(); setShowPalette(false); }}
                  onMouseEnter={() => setPaletteIdx(i)}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    width: '100%', padding: '0.6rem 1rem', border: 0, cursor: 'pointer',
                    background: i === paletteIdx ? 'var(--bg-tertiary)' : 'transparent',
                    color: 'var(--text-primary)', textAlign: 'left', fontSize: '0.88rem',
                  }}>
                  <span>{a.label}</span>
                  {a.hint && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{a.hint}</span>}
                </button>
              ))}
            </div>
            <div style={{ padding: '0.4rem 1rem', borderTop: '1px solid var(--border-color)', fontSize: '0.7rem', color: 'var(--text-muted)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span><Command size={11} style={{ verticalAlign: 'middle', marginRight: 4 }} />Ctrl+K to toggle</span>
              <button type="button" onClick={() => { setShowPalette(false); setShowShortcutsHelp(true); }} style={{ background: 'none', border: 0, color: 'var(--primary)', cursor: 'pointer', fontSize: '0.7rem' }}>
                All shortcuts (Ctrl+/)
              </button>
            </div>
          </div>
        </div>
      )}

      {showShortcutsHelp && (
        <div className="modal-overlay" onClick={() => setShowShortcutsHelp(false)}>
          <div className="modal-content" style={{ maxWidth: '480px' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <h3 className="section-title" style={{ margin: 0 }}>Keyboard Shortcuts</h3>
              <button className="icon-btn" onClick={() => setShowShortcutsHelp(false)} title="Close"><X size={18} /></button>
            </div>
            <table className="kv-list">
              <tbody>
                <tr><td><kbd>Ctrl</kbd>&nbsp;+&nbsp;<kbd>K</kbd></td><td>Open command palette</td></tr>
                <tr><td><kbd>Ctrl</kbd>&nbsp;+&nbsp;<kbd>N</kbd></td><td>New invoice</td></tr>
                <tr><td><kbd>Esc</kbd></td><td>Close any open modal</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      )}
      
      <ToastContainer />
      <ConfirmModalContainer />
    </div>
  );
}

export default App;