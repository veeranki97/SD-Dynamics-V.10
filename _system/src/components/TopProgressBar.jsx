// Sleek macOS-style top route/loading progress bar (zero dependencies).
import { useEffect, useState } from 'react';

export default function TopProgressBar({ triggerKey }) {
  const [pct, setPct] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem('sd_ui_progress_bar') === '0') return;
    } catch { /* ignore */ }
    setVisible(true);
    setPct(24);
    const t1 = setTimeout(() => setPct(68), 90);
    const t2 = setTimeout(() => setPct(100), 230);
    const t3 = setTimeout(() => { setVisible(false); setPct(0); }, 440);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [triggerKey]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        height: 2.5,
        zIndex: 10200,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          height: '100%',
          width: `${pct}%`,
          background: 'linear-gradient(90deg, var(--primary, #2563eb), #6366f1, #06b6d4)',
          boxShadow: '0 0 10px rgba(37, 99, 235, 0.55)',
          transition: 'width 0.18s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease',
          opacity: pct === 100 ? 0.85 : 1,
          borderRadius: '0 2px 2px 0',
        }}
      />
    </div>
  );
}
