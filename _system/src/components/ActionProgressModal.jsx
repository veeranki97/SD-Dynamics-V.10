// Upstream-style modal popup with animated / indeterminate blue progress bar for Update, Backup, Restore & Move actions.
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';

export default function ActionProgressModal({
  open,
  title = 'Working…',
  message = '',
  subNote = '',
  progress = 35,
  indeterminate = false,
  state = 'running',
  onClose,
}) {
  if (!open) return null;
  const pct = Math.max(4, Math.min(100, Number(progress) || 0));
  const isDone = state === 'done';
  const isError = state === 'error';
  const showSliding = indeterminate && !isDone && !isError;

  return (
    <div
      className="modal-overlay mac-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{ zIndex: 10300 }}
      onClick={(e) => { if ((isDone || isError) && e.target === e.currentTarget && onClose) onClose(); }}
    >
      <style>{`
        @keyframes sdSlideBar {
          0% { transform: translateX(-100%); }
          50% { transform: translateX(95%); }
          100% { transform: translateX(270%); }
        }
      `}</style>
      <div className="modal-content mac-sheet-card" style={{ maxWidth: 440, textAlign: 'center', padding: '26px 26px 22px' }} onClick={(e) => e.stopPropagation()}>
        {!showSliding && (
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
            <div style={{
              width: 48, height: 48, borderRadius: 14,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: isError ? 'rgba(239,68,68,0.12)' : isDone ? 'rgba(16,185,129,0.14)' : 'rgba(37,99,235,0.12)',
              color: isError ? '#dc2626' : isDone ? '#059669' : '#2563eb',
            }}>
              {isError ? <XCircle size={26} /> : isDone ? <CheckCircle2 size={26} /> : <Loader2 size={25} className="spin" style={{ animation: 'spin 0.9s linear infinite' }} />}
            </div>
          </div>
        )}

        <h3 style={{ margin: '0 0 12px', fontSize: '1.12rem', fontWeight: 700, color: 'var(--text, #0f172a)' }}>{title}</h3>

        {/* Clean blue progress bar track */}
        <div style={{
          width: '100%', height: 9, borderRadius: 999,
          background: 'rgba(148, 163, 184, 0.25)',
          overflow: 'hidden', position: 'relative', marginBottom: 14,
        }}>
          <div style={showSliding ? {
            height: '100%',
            width: '38%',
            borderRadius: 999,
            background: '#2563eb',
            animation: 'sdSlideBar 1.6s cubic-bezier(0.4, 0, 0.2, 1) infinite',
          } : {
            height: '100%',
            width: `${isDone ? 100 : pct}%`,
            borderRadius: 999,
            background: isError
              ? 'linear-gradient(90deg, #dc2626, #ef4444)'
              : isDone
                ? 'linear-gradient(90deg, #059669, #10b981)'
                : 'linear-gradient(90deg, #1d4ed8, #2563eb, #38bdf8)',
            transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
          }} />
        </div>

        {message && (
          <p style={{ margin: '0 0 8px', fontSize: '0.88rem', color: 'var(--text, #1e293b)', lineHeight: 1.5 }}>
            {message}
          </p>
        )}

        {subNote && !isDone && !isError && (
          <p style={{ margin: '4px 0 0', fontSize: '0.77rem', color: 'var(--text-muted, #64748b)' }}>
            {subNote}
          </p>
        )}

        {!showSliding && (
          <div style={{ fontSize: 12, fontWeight: 600, marginTop: 6, color: isError ? '#dc2626' : isDone ? '#059669' : '#2563eb', fontVariantNumeric: 'tabular-nums' }}>
            {isError ? 'Action failed' : isDone ? '100% — Completed' : `${Math.round(pct)}%`}
          </div>
        )}

        {(isDone || isError) && onClose && (
          <div style={{ marginTop: 14 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose} style={{ minWidth: 100, borderRadius: 10 }}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
