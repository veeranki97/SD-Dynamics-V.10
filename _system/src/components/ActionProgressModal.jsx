// Upstream-style modal popup with animated blue progress bar for Backup, Restore, Update & Move actions.
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';

export default function ActionProgressModal({ open, title = 'Working…', message = '', progress = 35, state = 'running', onClose }) {
  if (!open) return null;
  const pct = Math.max(4, Math.min(100, Number(progress) || 0));
  const isDone = state === 'done';
  const isError = state === 'error';

  return (
    <div
      className="modal-overlay mac-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{ zIndex: 10300 }}
      onClick={(e) => { if ((isDone || isError) && e.target === e.currentTarget && onClose) onClose(); }}
    >
      <div className="modal-content mac-sheet-card" style={{ maxWidth: 440, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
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

        <h3 style={{ margin: '0 0 6px', fontSize: '1.05rem', fontWeight: 700 }}>{title}</h3>
        {message && (
          <p style={{ margin: '0 0 14px', fontSize: '0.84rem', color: 'var(--text-muted, #64748b)', lineHeight: 1.45 }}>
            {message}
          </p>
        )}

        {/* Blue progress bar track */}
        <div style={{
          width: '100%', height: 10, borderRadius: 999,
          background: 'rgba(148, 163, 184, 0.22)',
          overflow: 'hidden', position: 'relative', marginBottom: 8,
        }}>
          <div style={{
            height: '100%',
            width: `${isDone ? 100 : pct}%`,
            borderRadius: 999,
            background: isError
              ? 'linear-gradient(90deg, #dc2626, #ef4444)'
              : isDone
                ? 'linear-gradient(90deg, #059669, #10b981)'
                : 'linear-gradient(90deg, #1d4ed8, #2563eb, #38bdf8)',
            backgroundSize: '200% 100%',
            boxShadow: isError ? '0 0 10px rgba(220,38,38,0.4)' : isDone ? '0 0 10px rgba(16,185,129,0.4)' : '0 0 12px rgba(37,99,235,0.48)',
            transition: 'width 0.35s cubic-bezier(0.22, 1, 0.36, 1)',
            animation: (!isDone && !isError) ? 'sdBarShimmer 1.4s linear infinite' : undefined,
          }} />
        </div>

        <div style={{ fontSize: 12, fontWeight: 600, color: isError ? '#dc2626' : isDone ? '#059669' : '#2563eb', fontVariantNumeric: 'tabular-nums' }}>
          {isError ? 'Action failed' : isDone ? '100% — Completed' : `${Math.round(pct)}%`}
        </div>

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
