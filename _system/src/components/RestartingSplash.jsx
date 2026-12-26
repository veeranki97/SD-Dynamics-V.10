// Clean upstream-inspired "Starting again..." overlay shown during restart or offline ZIP update.
// Automatically polls /api/health until the server comes back online, then reloads seamlessly.
import { useEffect, useState } from 'react';

export default function RestartingSplash({
  open,
  title = 'SD Dynamics',
  message = 'Starting again…',
  subNote = '',
  autoReload = true,
  initialDelayMs = 1800,
}) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!open || !autoReload) return undefined;
    let cancelled = false;
    let sawDown = false;
    const startedAt = Date.now();

    const tick = setInterval(() => {
      if (!cancelled) setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    const pollTimer = setTimeout(async function poll() {
      if (cancelled) return;
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        if (res.ok && (sawDown || (Date.now() - startedAt) > 4500)) {
          window.location.reload();
          return;
        }
      } catch {
        sawDown = true;
      }
      if (!cancelled && (Date.now() - startedAt) < 90000) {
        setTimeout(poll, 1000);
      }
    }, initialDelayMs);

    return () => {
      cancelled = true;
      clearInterval(tick);
      clearTimeout(pollTimer);
    };
  }, [open, autoReload, initialDelayMs]);

  if (!open) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 20000,
        background: '#f1f5f9',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <style>{`
        @keyframes sdRestartSpin {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>

      <div
        style={{
          width: 60,
          height: 60,
          borderRadius: 16,
          display: 'grid',
          placeItems: 'center',
          background: 'linear-gradient(145deg, #2563eb 0%, #1d4ed8 100%)',
          color: '#ffffff',
          fontWeight: 800,
          fontSize: 22,
          letterSpacing: '0.02em',
          boxShadow: '0 8px 24px rgba(37, 99, 235, 0.34)',
          marginBottom: 18,
        }}
      >
        SD
      </div>

      <h1 style={{ margin: '0 0 14px', fontSize: 24, fontWeight: 700, color: '#0f172a', letterSpacing: '-0.02em' }}>
        {title}
      </h1>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#475569', fontSize: 14.5, fontWeight: 500 }}>
        <span
          aria-hidden="true"
          style={{
            width: 18,
            height: 18,
            borderRadius: '50%',
            border: '2.5px solid #cbd5e1',
            borderTopColor: '#2563eb',
            animation: 'sdRestartSpin 0.8s linear infinite',
            flexShrink: 0,
          }}
        />
        <span>{message}</span>
      </div>

      {(subNote || elapsedSec >= 12) && (
        <p style={{ margin: '12px 0 0', fontSize: 12.5, color: '#64748b', textAlign: 'center', maxWidth: 380 }}>
          {subNote || 'Still starting up — your books are kept safe. Refresh automatically in a moment.'}
        </p>
      )}

      <div
        style={{
          position: 'fixed',
          bottom: 22,
          left: 0,
          right: 0,
          textAlign: 'center',
          fontSize: 12,
          color: '#64748b',
          fontWeight: 500,
        }}
      >
        App developed by Bharat
      </div>
    </div>
  );
}
