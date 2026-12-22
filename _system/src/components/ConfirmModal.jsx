import { useState, useEffect, useCallback, useRef } from 'react';
import { AlertTriangle, Trash2, HelpCircle, CheckCircle2, Info } from 'lucide-react';

let dispatchFn = null;

export function confirmAction(options) {
  return new Promise((resolve) => {
    if (typeof dispatchFn !== 'function') {
      resolve(window.confirm(options?.message || options?.title || 'Are you sure?'));
      return;
    }
    dispatchFn({ ...options, kind: 'confirm', resolve });
  });
}

export function promptAction(options) {
  return new Promise((resolve) => {
    if (typeof dispatchFn !== 'function') {
      resolve(window.prompt(options?.message || options?.title || '', options?.defaultValue || ''));
      return;
    }
    dispatchFn({ ...options, kind: 'prompt', resolve });
  });
}

export function alertAction(options) {
  const opts = typeof options === 'string' ? { title: 'Notice', message: options } : (options || {});
  return new Promise((resolve) => {
    if (typeof dispatchFn !== 'function') {
      window.alert(opts.message || opts.title || '');
      resolve(true);
      return;
    }
    dispatchFn({ ...opts, kind: 'alert', resolve });
  });
}

export default function ConfirmModalContainer() {
  const [modal, setModal] = useState(null);
  const [value, setValue] = useState('');
  const inputRef = useRef(null);
  const previousActiveElement = useRef(null);

  const dispatch = useCallback((next) => {
    setModal(next);
    setValue(next?.defaultValue || '');
  }, []);

  useEffect(() => {
    dispatchFn = dispatch;
    return () => { dispatchFn = null; };
  }, [dispatch]);

  useEffect(() => {
    if (!modal) {
      previousActiveElement.current?.focus?.();
      previousActiveElement.current = null;
      return;
    }
    previousActiveElement.current = document.activeElement;
    const t = setTimeout(() => {
      if (modal.kind === 'prompt' && inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      } else {
        document.querySelector('.confirm-modal-primary')?.focus?.();
      }
    }, 30);
    return () => clearTimeout(t);
  }, [modal]);

  const cancel = useCallback(() => {
    if (!modal) return;
    modal.resolve(modal.kind === 'prompt' ? null : (modal.kind === 'alert' ? true : false));
    setModal(null);
  }, [modal]);

  const confirm = useCallback(() => {
    if (!modal) return;
    modal.resolve(modal.kind === 'prompt' ? value : true);
    setModal(null);
  }, [modal, value]);

  useEffect(() => {
    if (!modal) return;
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); cancel(); }
      else if (e.key === 'Enter' && modal.kind !== 'prompt') {
        e.preventDefault();
        confirm();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modal, cancel, confirm]);

  if (!modal) return null;

  const tone = modal.tone || 'default';
  const isDanger = tone === 'danger';
  const isWarning = tone === 'warning';
  const isSuccess = tone === 'success';
  const Icon = isDanger ? Trash2 : isWarning ? AlertTriangle : isSuccess ? CheckCircle2 : (modal.kind === 'alert' ? Info : HelpCircle);
  const iconColor = isDanger ? '#ef4444' : isWarning ? '#f59e0b' : isSuccess ? '#10b981' : '#2563eb';
  const iconBg = isDanger ? 'rgba(239,68,68,0.12)' : isWarning ? 'rgba(245,158,11,0.14)' : isSuccess ? 'rgba(16,185,129,0.12)' : 'rgba(37,99,235,0.12)';

  const primaryLabel = modal.confirmLabel || (modal.kind === 'alert' ? 'OK' : (modal.kind === 'prompt' ? 'Continue' : (isDanger ? 'Delete' : 'Confirm')));
  const secondaryLabel = modal.cancelLabel || 'Cancel';

  return (
    <div
      className="modal-overlay mac-modal-overlay"
      onClick={(e) => { if (e.target === e.currentTarget) cancel(); }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      style={{ zIndex: 10050 }}
    >
      <div className="modal-content mac-sheet-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 420 }}>
        <div className="mac-sheet-body">
          <div className="mac-sheet-icon" style={{ background: iconBg, color: iconColor }}>
            <Icon size={21} strokeWidth={2.1} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 id="confirm-modal-title" className="mac-sheet-title">
              {modal.title}
            </h3>
            {modal.message && (
              <p className="mac-sheet-msg">
                {modal.message}
              </p>
            )}
            {modal.kind === 'prompt' && (
              <form onSubmit={(e) => { e.preventDefault(); confirm(); }}>
                <input
                  ref={inputRef}
                  type={modal.inputType || 'text'}
                  className="form-input mac-sheet-input"
                  value={value}
                  onChange={(e) => setValue(e.target.value)}
                  placeholder={modal.placeholder || ''}
                />
              </form>
            )}
          </div>
        </div>
        <div className="mac-sheet-actions">
          {modal.kind !== 'alert' && (
            <button type="button" className="btn mac-btn-secondary" onClick={cancel}>
              {secondaryLabel}
            </button>
          )}
          <button
            type="button"
            className={`btn confirm-modal-primary ${isDanger ? 'mac-btn-danger' : 'btn-primary mac-btn-primary'}`}
            onClick={confirm}
          >
            {primaryLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
