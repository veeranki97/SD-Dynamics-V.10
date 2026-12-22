import { useState, useEffect, useCallback, useRef } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';

const META = {
  success: { Icon: CheckCircle2, label: 'Done', accent: '#10b981' },
  error:   { Icon: XCircle,      label: 'Action needed', accent: '#ef4444' },
  warning: { Icon: AlertTriangle,label: 'Heads up', accent: '#f59e0b' },
  info:    { Icon: Info,         label: 'Notice', accent: '#3b82f6' },
};

let toastId = 0;
let addToastFn = null;

export function toast(message, type = 'info', durationOrOpts = 3600) {
  const opts = typeof durationOrOpts === 'object' && durationOrOpts !== null
    ? durationOrOpts
    : { duration: durationOrOpts };
  const safeType = META[type] ? type : 'info';
  const duration = Number(opts.duration) > 0 ? Number(opts.duration) : (safeType === 'error' ? 5200 : 3600);
  if (addToastFn) {
    addToastFn({
      id: ++toastId,
      message: String(message ?? ''),
      title: opts.title || '',
      type: safeType,
      duration,
      action: opts.action,
    });
  }
}

toast.success = (msg, opts) => toast(msg, 'success', opts);
toast.error = (msg, opts) => toast(msg, 'error', opts);
toast.warning = (msg, opts) => toast(msg, 'warning', opts);
toast.info = (msg, opts) => toast(msg, 'info', opts);

function ToastItem({ item, onDismiss }) {
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const remainingRef = useRef(item.duration);
  const startRef = useRef(Date.now());
  const timerRef = useRef(null);

  const beginDismiss = useCallback(() => {
    setLeaving(true);
    setTimeout(() => onDismiss(item.id), 220);
  }, [item.id, onDismiss]);

  useEffect(() => {
    if (paused) {
      if (timerRef.current) clearTimeout(timerRef.current);
      remainingRef.current = Math.max(400, remainingRef.current - (Date.now() - startRef.current));
      return;
    }
    startRef.current = Date.now();
    timerRef.current = setTimeout(beginDismiss, remainingRef.current);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [paused, beginDismiss]);

  const { Icon, label, accent } = META[item.type] || META.info;

  return (
    <div
      className={`mac-toast mac-toast-${item.type}${leaving ? ' mac-toast-leaving' : ''}`}
      style={{ '--toast-accent': accent }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      role={item.type === 'error' ? 'alert' : 'status'}
    >
      <div className="mac-toast-icon" aria-hidden="true">
        <Icon size={17} strokeWidth={2.2} className={item.type === 'success' ? 'toast-tick' : undefined} />
      </div>
      <div className="mac-toast-body">
        <div className="mac-toast-title">{item.title || label}</div>
        <div className="mac-toast-msg">{item.message}</div>
        {item.action?.label && typeof item.action.onClick === 'function' && (
          <button
            type="button"
            className="mac-toast-action"
            onClick={() => { try { item.action.onClick(); } finally { beginDismiss(); } }}
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button type="button" className="mac-toast-close" onClick={beginDismiss} aria-label="Dismiss notification">
        <X size={13} strokeWidth={2.4} />
      </button>
      <div
        className="mac-toast-progress"
        style={{
          animationDuration: `${item.duration}ms`,
          animationPlayState: paused ? 'paused' : 'running',
        }}
      />
    </div>
  );
}

export default function ToastContainer() {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((t) => {
    setToasts(prev => {
      const dupe = prev.find(x => x.message === t.message && x.type === t.type);
      if (dupe) return prev.map(x => x === dupe ? { ...x, id: t.id, action: t.action, duration: t.duration } : x);
      const next = [...prev, t];
      return next.length > 4 ? next.slice(-4) : next;
    });
  }, []);

  useEffect(() => {
    addToastFn = addToast;
    return () => { addToastFn = null; };
  }, [addToast]);

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(x => x.id !== id));
  }, []);

  if (!toasts.length) return null;

  return (
    <div className="toast-container mac-toast-stack" aria-live="polite" aria-relevant="additions">
      {toasts.map(t => (
        <ToastItem key={t.id} item={t} onDismiss={dismiss} />
      ))}
    </div>
  );
}
