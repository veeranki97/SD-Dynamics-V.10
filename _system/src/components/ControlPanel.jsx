import { useState, useEffect, useRef } from 'react';
import { Download, RefreshCw, Package, FolderOpen, HardDrive, StopCircle, Upload, AlertCircle, CheckCircle, Smartphone, Copy, Lock, FileArchive, RotateCw, ShieldCheck } from 'lucide-react';
import QRCode from 'qrcode';
import RestartingSplash from './RestartingSplash';
import PageHeader from './PageHeader';
import { toast } from './Toast';
import { confirmAction, promptAction } from './ConfirmModal';
import ActionProgressModal from './ActionProgressModal';
import { triggerBackup, getBackupsList, restoreBackup, logActivity } from '../store';

// Control Panel — works without HTA/_system-scripts (in-app backup/restore/move).

export default function ControlPanel() {
  const [status, setStatus] = useState(null);
  const [netInfo, setNetInfo] = useState(null);
  const [portInput, setPortInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [savingPort, setSavingPort] = useState(false);
  const [restartSplash, setRestartSplash] = useState({ open: false, message: 'Starting again…', subNote: '' });
  const zipInputRef = useRef(null);
  const [busy, setBusy] = useState(null);
  const [lastResult, setLastResult] = useState(null);
  const [prog, setProg] = useState({ open: false, title: '', message: '', subNote: '', progress: 0, indeterminate: false, state: 'running' });

  const startProg = (title, message, progress = 25) => setProg({ open: true, title, message, subNote: '', progress, indeterminate: false, state: 'running' });
  const doneProg = (title, message) => setProg({ open: true, title, message, subNote: '', progress: 100, indeterminate: false, state: 'done' });
  const failProg = (title, message) => setProg({ open: true, title, message, subNote: '', progress: 100, indeterminate: false, state: 'error' });

  useEffect(() => {
    fetch('/api/control-panel/status')
      .then(r => r.json())
      .then(setStatus)
      .catch(() => setStatus({ error: 'Could not reach server' }));
    fetch('/api/control-panel/network-info')
      .then(r => r.json())
      .then(info => {
        if (info?.ok) {
          setNetInfo(info);
          setPortInput(String(info.savedPort || info.activePort || 47371));
          const qrTarget = info.lanIps?.[0]?.url || info.localUrl;
          if (qrTarget) {
            QRCode.toDataURL(qrTarget, { width: 148, margin: 1, color: { dark: '#0f172a', light: '#ffffff' } })
              .then(setQrDataUrl)
              .catch(() => {});
          }
        }
      })
      .catch(() => {});
  }, []);

  const savePermanentPort = async () => {
    const p = parseInt(portInput, 10);
    if (!Number.isFinite(p) || p < 1024 || p > 65535) {
      toast('Enter a valid port between 1024 and 65535', 'warning');
      return;
    }
    setSavingPort(true);
    try {
      const r = await fetch('/api/control-panel/set-port', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ port: p }),
      });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error || 'Could not save port');
      toast(j.message || `Port ${p} saved! Restart SD Dynamics to apply.`, 'success', 6000);
      setNetInfo(prev => prev ? { ...prev, savedPort: p } : prev);
    } catch (e) {
      toast(e?.message || 'Failed to save port', 'error');
    } finally {
      setSavingPort(false);
    }
  };

  const prettyAction = (a) => ({
    backup: 'Backup', update: 'Update', restore: 'Restore', move: 'Move export',
    stop: 'Stop server', 'open-data-folder': 'Open data folder',
    'open-backups-folder': 'Open backups folder', 'export-move': 'Move export',
  })[a] || a;

  const formatSize = (bytes) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  };

  const runAction = async (action, method = 'POST') => {
    setBusy(action);
    setLastResult(null);
    try {
      if (action === 'backup') {
        startProg('Creating Backup…', 'Snapshotting SQLite database & JSON files to your backup folder…', 40);
        try {
          await triggerBackup();
          try {
            await logActivity({ entityType: 'system', entityId: 'backup', action: 'create', diff: { note: 'Control Panel backup' } });
          } catch (_) {}
          setLastResult({
            action,
            ok: true,
            message: 'Snapshot saved to your configured backup folder. Use “Open Backups Folder” to view it.',
          });
          doneProg('Backup Complete', 'Today’s dated snapshot was saved safely.');
          toast('Backup completed', 'success');
          return;
        } catch (e1) {
          console.warn('[backup] in-app failed', e1);
        }
      }

      const r = await fetch(`/api/control-panel/${action}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await r.json().catch(() => ({ ok: false, error: 'Invalid response' }));
      setLastResult({ action, ...data });
      if (data.ok) {
        toast(`${prettyAction(action)} completed.`, 'success');
      } else {
        toast(`${prettyAction(action)} failed — ${data.error || 'see details below'}`, 'error');
      }
    } catch (e) {
      setLastResult({ action, ok: false, error: e.message });
      toast(`${prettyAction(action)} failed — ${e.message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleRestore = async () => {
    setBusy('restore');
    setLastResult(null);
    try {
      let list = [];
      try {
        list = await getBackupsList();
      } catch (_) {}
      const dates = (Array.isArray(list) ? list : []).map((b) => b.date || b).filter(Boolean);
      const hint = dates.length
        ? `Available daily backups:\n${dates.slice(0, 12).join(', ')}${dates.length > 12 ? '…' : ''}\n\nEnter YYYY-MM-DD. (Does NOT restore from auto/ — only dated folders.)`
        : 'No dated backups listed yet. Enter a folder name YYYY-MM-DD under data/backups/ if you know it.';
      const date = await promptAction({
        title: 'Restore backup',
        message: hint,
        placeholder: dates[0] || '2026-11-27',
        defaultValue: dates[0] || '',
        confirmLabel: 'Continue',
      });
      if (date == null) return;
      const d = String(date).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        toast('Enter a valid date like 2026-11-27', 'warning');
        return;
      }
      const ok = await confirmAction({
        title: 'Restore ' + d + '?',
        message: 'Current data is snapshotted first as pre-restore-*. After restore, restart the app so SQLite reloads.',
        confirmLabel: 'Restore',
        tone: 'warning',
      });
      if (!ok) return;
      startProg('Restoring Backup ' + d + '…', 'Creating safety pre-restore snapshot first…', 30);
      await restoreBackup(d);
      try {
        await logActivity({ entityType: 'system', entityId: d, action: 'update', diff: { note: 'Restore daily backup ' + d } });
      } catch (_) {}
      setLastResult({ action: 'restore', ok: true, message: 'Restored ' + d + '. Restart the app (Stop Server → Open App).' });
      doneProg('Restore Completed', 'Restored ' + d + '. Please restart SD Dynamics to reload SQLite.');
      toast('Restore completed — please restart the app', 'success');
    } catch (e) {
      failProg('Restore Failed', e.message || String(e));
      setLastResult({ action: 'restore', ok: false, error: e.message || String(e) });
      toast('Restore failed — ' + (e.message || e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleMove = async () => {
    setBusy('move');
    setLastResult(null);
    try {
      const ok = await confirmAction({
        title: 'Export for another PC?',
        message: 'Creates a ZIP of your data (excluding backup history) on the Desktop when possible. Copy the ZIP to the new PC, install SD Dynamics, then restore or replace the data folder.',
        confirmLabel: 'Create ZIP',
        tone: 'primary',
      });
      if (!ok) return;
      startProg('Exporting Move ZIP…', 'Compressing your live data folder for transfer to another PC…', 45);
      const r = await fetch('/api/control-panel/export-move', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await r.json().catch(() => ({ ok: false, error: 'Invalid response' }));
      setLastResult({ action: 'move', ...data });
      if (data.ok) {
        try {
          await logActivity({ entityType: 'system', entityId: 'move-export', action: 'create', diff: { path: data.path } });
        } catch (_) {}
        doneProg('Move ZIP Ready', data.path || 'Created successfully on your Desktop.');
        toast('Move ZIP created' + (data.path ? (': ' + data.path) : ''), 'success');
      } else {
        failProg('Export Failed', data.error || 'Could not create move ZIP');
        toast('Move export failed — ' + (data.error || 'unknown'), 'error');
      }
    } catch (e) {
      setLastResult({ action: 'move', ok: false, error: e.message });
      toast('Move export failed — ' + e.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const launchScript = async (action, { force = false } = {}) => {
    // Upstream / premium behavior: check if already on the latest version BEFORE launching updater
    if (action === 'update' && !force) {
      setBusy('update');
      try {
        const chk = await fetch('/api/check-update').then(r => r.json()).catch(() => null);
        if (chk && !chk.error && !chk.updateAvailable) {
          setBusy(null);
          const reinstall = await confirmAction({
            title: "You're up to date!",
            message: `SD Dynamics v${chk.current} is already the latest published version${chk.latest ? ` (latest: v${chk.latest})` : ''}. No update is needed.`,
            confirmLabel: 'Reinstall Latest',
            cancelLabel: 'OK',
            tone: 'primary',
          });
          if (!reinstall) {
            setLastResult({ action: 'update', ok: true, message: `You're up to date on v${chk.current}.` });
            toast(`Up to date — v${chk.current}`, 'success');
            return;
          }
          return launchScript('update', { force: true });
        }
      } catch (_) {
        // Proceed cleanly if update check cannot reach GitHub
      }
    }

    setBusy(action);
    setLastResult(null);
    if (action === 'update') {
      setProg({
        open: true,
        title: 'Updating SD Dynamics…',
        message: 'Installing the new version. The app closes and opens again by itself in about a minute.',
        subNote: 'Please do not close this window. Your books are kept as they are.',
        progress: 40,
        indeterminate: true,
        state: 'running',
      });
    } else {
      startProg(`Running ${prettyAction(action)}…`, 'Please wait while the action completes…', 35);
    }
    try {
      const r = await fetch('/api/control-panel/launch-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await r.json();
      setLastResult({ action, ...data });
      if (data.ok) {
        if (action === 'update') {
          // Keep the sliding blue progress bar visible silently while PowerShell backs up, downloads, swaps files & restarts SD Dynamics
          setProg({
            open: true,
            title: 'Updating SD Dynamics…',
            message: 'Installing the new version. The app closes and opens again by itself in about a minute.',
            subNote: 'Please do not close this window. Your books are kept as they are.',
            progress: 70,
            indeterminate: true,
            state: 'running',
          });
        } else {
          doneProg(`${prettyAction(action)} Completed`, 'Completed successfully.');
          toast(`${prettyAction(action)} completed.`, 'success');
        }
      } else {
        failProg(`${prettyAction(action)} Failed`, data.error || 'See details below.');
        toast(`${prettyAction(action)} failed — ${data.error || 'see details below'}`, 'error');
      }
    } catch (e) {
      failProg(`${prettyAction(action)} Failed`, e.message);
      setLastResult({ action, ok: false, error: e.message });
      toast(`${prettyAction(action)} failed — ${e.message}`, 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleOfflineZipPick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.zip$/i.test(file.name)) {
      toast('Select a valid SD Dynamics update .zip file', 'warning');
      return;
    }
    const ok = await confirmAction({
      title: `Install offline update "${file.name}"?`,
      message: 'A safety backup of your data folder will be created first. Only app code is replaced — your invoices, SQLite database, profiles, signatures & synced settings are NEVER touched.',
      confirmLabel: 'Backup & Install Update',
      tone: 'primary',
    });
    if (!ok) return;
    setBusy('offline-update');
    startProg('Installing Offline Update…', `Reading ${file.name} & creating safety backup…`, 35);
    try {
      const zipBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read ZIP file'));
        reader.readAsDataURL(file);
      });
      const r = await fetch('/api/control-panel/update-from-zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zipBase64 }),
      });
      const data = await r.json().catch(() => ({ ok: false, error: 'Invalid server response' }));
      if (!r.ok || !data.ok) {
        failProg('Offline Update Failed', data.error || 'Could not install update ZIP.');
        toast(data.error || 'Offline update failed', 'error', 7000);
        return;
      }
      setProg(p => ({ ...p, open: false }));
      setRestartSplash({
        open: true,
        message: 'Starting again…',
        subNote: `Offline update applied (${data.appVersion ? 'v' + data.appVersion : 'latest'}). Your books are kept safe.`,
      });
    } catch (err) {
      failProg('Offline Update Failed', err.message || String(err));
      toast(err.message || 'Offline update failed', 'error');
    } finally {
      setBusy(null);
    }
  };

  const handleRestartServer = async () => {
    const ok = await confirmAction({
      title: 'Restart SD Dynamics server?',
      message: 'The app will close the server and reconnect automatically in a few seconds. Your books are safe.',
      confirmLabel: 'Restart Now',
      tone: 'primary',
    });
    if (!ok) return;
    setBusy('restart');
    setRestartSplash({ open: true, message: 'Starting again…', subNote: 'Reconnecting to your local SD Dynamics server.' });
    try {
      await fetch('/api/control-panel/restart', { method: 'POST' });
    } catch { /* expected when server exits */ }
    setBusy(null);
  };

  const handleIsolateMasters = async () => {
    const ok = await confirmAction({
      title: 'Isolate multi-business masters?',
      message: 'Creates a full safety backup FIRST, then tags any legacy untagged clients & products to your primary business profile so companies never cross-bleed. Already tagged records are untouched.',
      confirmLabel: 'Backup & Isolate',
      tone: 'primary',
    });
    if (!ok) return;
    setBusy('isolate');
    startProg('Isolating Masters…', 'Creating safety backup & tagging untagged clients/products…', 45);
    try {
      const r = await fetch('/api/control-panel/isolate-masters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cloneToAll: false }),
      });
      const data = await r.json().catch(() => ({ ok: false, error: 'Invalid response' }));
      setLastResult({ action: 'isolate', ...data });
      if (r.ok && data.ok) {
        doneProg('Master Isolation Complete', data.message || 'Done.');
        toast(data.message || 'Isolation complete', 'success', 6000);
      } else {
        failProg('Isolation Failed', data.error || 'Could not isolate masters.');
        toast(data.error || 'Isolation failed', 'error');
      }
    } catch (e) {
      failProg('Isolation Failed', e.message || String(e));
      toast(e.message || 'Isolation failed', 'error');
    } finally {
      setBusy(null);
    }
  };

  const scriptsUnavailable = status && !status.controlScriptsAvailable;

  return (
    <div className="dashboard-container">
      <RestartingSplash
        open={restartSplash.open}
        title="SD Dynamics"
        message={restartSplash.message}
        subNote={restartSplash.subNote}
      />
      <ActionProgressModal {...prog} onClose={() => setProg(p => ({ ...p, open: false }))} />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        style={{ display: 'none' }}
        onChange={handleOfflineZipPick}
      />
      <PageHeader
        icon={<HardDrive size={22} />}
        title="Control Panel"
        subtitle="Manage the app — update, backup, restore, move to another PC — without touching batch files."
        meta={status?.launcherType ? `${status.launcherType.toUpperCase()} launcher` : null}
      />

      {scriptsUnavailable && (
        <div className="notice notice-warning" style={{ marginBottom: '1rem' }}>
          <AlertCircle size={18} />
          <div>
            <strong>Launcher scripts not detected.</strong> Update from GitHub may need an installer ZIP.
            <em> Backup, Restore, Move, and Open folders work in-app</em> (data under this install’s <code>data/backups/</code>).
          </div>
        </div>
      )}

      {status && !status.error && (
        <div className="glass-panel p-6 mb-6" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '1rem' }}>
          <StatCell label="App version" value={status.appVersion ? `v${String(status.appVersion).replace(/^v/i, '')}` : '—'} />
          <StatCell label="Platform" value={status.platform} />
          <StatCell label="Node version" value={status.node} />
          <StatCell label="Server port" value={status.port} />
          <StatCell label="Data folder size" value={formatSize(status.dataSizeBytes)} />
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
        <ActionCard
          icon={<RefreshCw size={22} />}
          title="Update Software"
          body="Pull the latest release from GitHub. Your data folder is snapshotted first and never touched."
          buttonLabel={busy === 'update' ? 'Updating…' : 'Update Now'}
          disabled={!!busy || scriptsUnavailable}
          onClick={() => launchScript('update')}
          variant="primary"
        />
        <ActionCard
          icon={<Download size={22} />}
          title="Backup Data"
          body="Creates a dated snapshot under data/backups/YYYY-MM-DD (same place Open Backups Folder opens)."
          buttonLabel={busy === 'backup' ? 'Backing up…' : 'Create Backup'}
          disabled={!!busy}
          onClick={() => runAction('backup')}
        />
        <ActionCard
          icon={<Upload size={22} />}
          title="Restore Backup"
          body="Restores a daily folder data/backups/YYYY-MM-DD. Does not use backups/auto/ (scheduled). Current data is snapshotted first."
          buttonLabel={busy === 'restore' ? 'Restoring…' : 'Restore from date'}
          disabled={!!busy}
          onClick={handleRestore}
        />
        <ActionCard
          icon={<Package size={22} />}
          title="Move to Another PC"
          body="Builds a ZIP of your live data (in-app, no launcher). Prefer Desktop; Explorer opens the file when ready."
          buttonLabel={busy === 'move' ? 'Exporting…' : 'Export for Move'}
          disabled={!!busy}
          onClick={handleMove}
        />
        <ActionCard
          icon={<FolderOpen size={22} />}
          title="Open Data Folder"
          body="Opens the folder where bills, clients, products, SQLite and settings live."
          buttonLabel="Open"
          disabled={!!busy}
          onClick={() => runAction('open-data-folder')}
        />
        <ActionCard
          icon={<FolderOpen size={22} />}
          title="Open Backups Folder"
          body="Opens data/backups/ — daily YYYY-MM-DD folders + optional auto/ for scheduled snapshots."
          buttonLabel="Open"
          disabled={!!busy}
          onClick={() => runAction('open-backups-folder')}
        />
        <ActionCard
          icon={<FileArchive size={22} />}
          title="Update from File (ZIP)"
          body="Offline update: pick an SD-Dynamics-*-update.zip file. Backs up first and replaces app code only — never touches data/."
          buttonLabel={busy === 'offline-update' ? 'Installing…' : 'Choose ZIP File'}
          disabled={!!busy}
          onClick={() => zipInputRef.current?.click()}
        />
        <ActionCard
          icon={<RotateCw size={22} />}
          title="Restart Server"
          body="Cleanly restarts the local server with the in-app 'Starting again…' screen and auto-reloads when ready."
          buttonLabel={busy === 'restart' ? 'Restarting…' : 'Restart Now'}
          disabled={!!busy}
          onClick={handleRestartServer}
        />
        <ActionCard
          icon={<ShieldCheck size={22} />}
          title="Isolate Multi-Business Masters"
          body="Backup-first migration: tags any legacy untagged clients & products to your primary company so businesses never mix."
          buttonLabel={busy === 'isolate' ? 'Isolating…' : 'Run Isolation'}
          disabled={!!busy}
          onClick={handleIsolateMasters}
        />
        <ActionCard
          icon={<StopCircle size={22} />}
          title="Stop Server"
          body="Shuts down the local Node server. Re-open from the launcher / shortcut to start again."
          buttonLabel={busy === 'stop' ? 'Stopping…' : 'Stop Server'}
          disabled={!!busy || scriptsUnavailable}
          onClick={() => launchScript('stop')}
          variant="danger"
        />
      </div>

      {netInfo && (
        <div className="glass-panel p-6 mt-6" style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1.3fr) minmax(220px, 1fr)', gap: '1.25rem', alignItems: 'center' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--primary)', marginBottom: 8 }}>
              <Lock size={18} />
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Permanent Server Port (Google Drive OAuth)</h3>
            </div>
            <p style={{ margin: '0 0 10px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Locks your local port in <code>data/port.txt</code> so your Google Drive Authorized Redirect URI stays permanent across restarts.
            </p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="number"
                min="1024"
                max="65535"
                className="form-input"
                style={{ width: 120, fontSize: '0.9rem', fontWeight: 700 }}
                value={portInput}
                onChange={e => setPortInput(e.target.value)}
              />
              <button type="button" className="btn btn-primary btn-sm" disabled={savingPort} onClick={savePermanentPort}>
                {savingPort ? 'Saving…' : 'Save Permanent Port'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const uri = `http://127.0.0.1:${portInput || netInfo.activePort}`;
                  navigator.clipboard?.writeText(uri).then(() => toast(`Copied ${uri}`, 'success')).catch(() => {});
                }}
              >
                <Copy size={13} /> Copy URI
              </button>
            </div>
            <div style={{ marginTop: 8, fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Google Cloud URI: <code>http://127.0.0.1:{portInput || netInfo.activePort}</code>
              {Number(portInput) !== Number(netInfo.activePort) && <span style={{ color: '#d97706', marginLeft: 8 }}>(Restart app to switch from {netInfo.activePort})</span>}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '12px 14px', borderRadius: 12, background: 'var(--bg-secondary)', border: '1px solid var(--border)' }}>
            {qrDataUrl && (
              <img src={qrDataUrl} alt="Mobile access QR" style={{ width: 108, height: 108, borderRadius: 8, background: '#fff', padding: 4, border: '1px solid var(--border)', flexShrink: 0 }} />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.9rem', marginBottom: 4 }}>
                <Smartphone size={15} color="var(--primary)" /> Mobile Access QR
              </div>
              <div style={{ fontSize: '0.75rem', wordBreak: 'break-all', marginBottom: 6 }}>
                <code>{netInfo.lanIps?.[0]?.url || netInfo.localUrl}</code>
              </div>
              <p style={{ margin: '0 0 8px', fontSize: '0.72rem', color: 'var(--text-muted)', lineHeight: 1.4 }}>
                {netInfo.lanEnabled
                  ? 'Same Wi-Fi ready! Scan with your phone camera (allow port in Windows Firewall if blocked).'
                  : netInfo.lanConfigured
                    ? 'Wi-Fi Access is saved ON — restart SD Dynamics once so your phone can connect.'
                    : 'Currently localhost-only (127.0.0.1), so phones cannot reach it yet. Click below to enable Wi-Fi Access.'}
              </p>
              <button
                type="button"
                className={`btn btn-sm ${netInfo.lanConfigured || netInfo.lanEnabled ? 'btn-secondary' : 'btn-primary'}`}
                style={{ fontSize: 11.5, padding: '4px 10px' }}
                onClick={async () => {
                  const next = !(netInfo.lanConfigured || netInfo.lanEnabled);
                  try {
                    const r = await fetch('/api/control-panel/set-lan-access', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ enabled: next }),
                    });
                    const j = await r.json();
                    if (!r.ok || !j.ok) throw new Error(j.error || 'Failed');
                    setNetInfo(prev => prev ? { ...prev, lanConfigured: next } : prev);
                    toast(j.message, 'success', 6500);
                  } catch (e) {
                    toast(e?.message || 'Could not update Wi-Fi setting', 'error');
                  }
                }}
              >
                {netInfo.lanConfigured || netInfo.lanEnabled ? 'Disable Wi-Fi Access' : 'Enable Wi-Fi Access'}
              </button>
            </div>
          </div>
        </div>
      )}

      {lastResult && (
        <div className="glass-panel p-4 mt-6" style={{ borderLeft: `4px solid ${lastResult.ok ? '#16a34a' : '#dc2626'}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            {lastResult.ok ? <CheckCircle size={18} color="#16a34a" /> : <AlertCircle size={18} color="#dc2626" />}
            <strong>{prettyAction(lastResult.action)} — {lastResult.ok ? 'Completed' : 'Failed'}</strong>
          </div>
          {lastResult.message && <p style={{ margin: 0, fontSize: '0.9rem' }}>{lastResult.message}</p>}
          {lastResult.path && <p style={{ margin: '0.4rem 0 0', fontSize: '0.85rem', wordBreak: 'break-all' }}>{lastResult.path}</p>}
          {lastResult.error && <p style={{ margin: '0.4rem 0 0', fontSize: '0.85rem', color: '#f87171' }}>{lastResult.error}</p>}
          {lastResult.note && <p style={{ margin: '0.4rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>{lastResult.note}</p>}
        </div>
      )}
    </div>
  );
}

function StatCell({ label, value }) {
  return (
    <div>
      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
      <div style={{ fontSize: '0.95rem', fontWeight: 600, marginTop: '0.2rem', wordBreak: 'break-all' }}>{value || '—'}</div>
    </div>
  );
}

function ActionCard({ icon, title, body, buttonLabel, disabled, onClick, variant }) {
  const bg = variant === 'primary' ? 'var(--primary)' : variant === 'danger' ? '#dc2626' : 'var(--bg-secondary)';
  const color = (variant === 'primary' || variant === 'danger') ? '#fff' : 'var(--text)';
  return (
    <div className="glass-panel p-6" style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--primary)' }}>
        {icon}
        <h3 style={{ margin: 0, fontSize: '1rem' }}>{title}</h3>
      </div>
      <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted)', flex: 1 }}>{body}</p>
      <button
        type="button"
        className="btn"
        style={{ background: bg, color, border: 'none', alignSelf: 'flex-start' }}
        disabled={disabled}
        onClick={onClick}
      >
        {buttonLabel}
      </button>
    </div>
  );
}
