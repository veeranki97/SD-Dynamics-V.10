// Reusable unsaved-changes guard + macOS frosted sheet dialog for PO, WO, Receipts, Purchase Bills, etc.
// Also integrates with App.jsx sidebar navigation via window.__sdUnsavedGuard.
import { useEffect, useRef, useState, useCallback } from 'react';
import { AlertTriangle } from 'lucide-react';

export function requestNavWithGuard(proceed) {
  const guard = typeof window !== 'undefined' ? window.__sdUnsavedGuard : null;
  if (typeof guard === 'function') {
    const intercepted = guard(proceed);
    if (intercepted) return;
  }
  proceed();
}

export function useUnsavedGuard({
  active = false,
  snapshot = null,
  label = 'document',
  onSave = null,
  onSaveDraft = null,
  onDiscard = null,
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const baselineRef = useRef(null);
  const wasActiveRef = useRef(false);
  const pendingActionRef = useRef(null);
  const bypassRef = useRef(false);

  const curSnap = active ? (() => {
    try { return JSON.stringify(snapshot ?? ''); } catch { return ''; }
  })() : '';

  // Capture clean baseline whenever a form transitions from closed -> open
  if (active && !wasActiveRef.current) {
    baselineRef.current = curSnap;
    wasActiveRef.current = true;
    bypassRef.current = false;
  } else if (!active && wasActiveRef.current) {
    baselineRef.current = null;
    wasActiveRef.current = false;
    bypassRef.current = false;
  }

  const dirty = active && !bypassRef.current && baselineRef.current !== null && curSnap !== baselineRef.current;

  const resetBaseline = useCallback((nextSnap) => {
    try {
      baselineRef.current = JSON.stringify(nextSnap ?? snapshot ?? '');
    } catch {
      baselineRef.current = '';
    }
    bypassRef.current = false;
  }, [snapshot]);

  const confirmLeave = useCallback((action) => {
    const fn = typeof action === 'function' ? action : () => {};
    if (!dirty) {
      fn();
      return false;
    }
    pendingActionRef.current = fn;
    setOpen(true);
    return true;
  }, [dirty]);

  // Warn on tab/window close when dirty
  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Register global sidebar/nav guard while form is open & dirty
  useEffect(() => {
    if (!active) return undefined;
    const fn = (proceed) => confirmLeave(proceed);
    window.__sdUnsavedGuard = fn;
    return () => {
      if (window.__sdUnsavedGuard === fn) window.__sdUnsavedGuard = null;
    };
  }, [active, confirmLeave]);

  const finishLeave = () => {
    bypassRef.current = true;
    setOpen(false);
    const act = pendingActionRef.current;
    pendingActionRef.current = null;
    if (act) act();
  };

  const handleDiscard = () => {
    if (typeof onDiscard === 'function') onDiscard();
    finishLeave();
  };

  const handleSave = async () => {
    if (typeof onSave !== 'function') { finishLeave(); return; }
    setSaving(true);
    try {
      const ok = await onSave();
      if (ok !== false) finishLeave();
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async () => {
    if (typeof onSaveDraft !== 'function') { finishLeave(); return; }
    setSaving(true);
    try {
      const ok = await onSaveDraft();
      if (ok !== false) finishLeave();
    } finally {
      setSaving(false);
    }
  };

  const modal = open ? (
    <div
      className="modal-overlay mac-modal-overlay"
      role="dialog"
      aria-modal="true"
      style={{ zIndex: 10050 }}
      onClick={() => !saving && setOpen(false)}
    >
      <div
        className="modal-content mac-sheet-card"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 480, padding: '20px 22px' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <span style={{
            width: 34, height: 34, borderRadius: 10,
            background: 'rgba(245, 158, 11, 0.14)', color: '#d97706',
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <AlertTriangle size={18} />
          </span>
          <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>Unsaved changes</h3>
        </div>
        <p style={{ fontSize: '0.9rem', color: 'var(--text-muted, #64748b)', margin: '0 0 18px', lineHeight: 1.5 }}>
          This {label} has changes that haven&apos;t been saved yet. Do you want to save, discard, or keep editing?
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={() => setOpen(false)}>
            Keep editing
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={saving}
            style={{ color: '#dc2626', borderColor: '#fca5a5' }}
            onClick={handleDiscard}
          >
            Discard &amp; leave
          </button>
          {typeof onSaveDraft === 'function' && (
            <button type="button" className="btn btn-secondary btn-sm" disabled={saving} onClick={handleSaveDraft}>
              Save draft
            </button>
          )}
          {typeof onSave === 'function' && (
            <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={handleSave}>
              {saving ? 'Saving…' : 'Save & leave'}
            </button>
          )}
        </div>
      </div>
    </div>
  ) : null;

  return { dirty, modal, confirmLeave, resetBaseline };
}
