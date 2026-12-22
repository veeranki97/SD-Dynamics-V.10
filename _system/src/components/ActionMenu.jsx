import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';

/** Compact 3-dots action menu — portal + smart viewport positioning + safe inner scrolling */
export default function ActionMenu({ items = [] }) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 0, left: 0, maxHeight: 320 });
  const ref = useRef(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target) && menuRef.current && !menuRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onScroll = (e) => {
      // Allow scrolling INSIDE the menu itself without closing it!
      if (menuRef.current && (e.target === menuRef.current || menuRef.current.contains(e.target))) return;
      setOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (e) => {
    e?.stopPropagation?.();
    setOpen((o) => {
      const next = !o;
      if (next && ref.current) {
        const r = ref.current.getBoundingClientRect();
        const visibleCount = items.filter(Boolean).length || 1;
        const naturalH = visibleCount * 36 + 14;
        const spaceBelow = Math.max(0, window.innerHeight - r.bottom - 10);
        const spaceAbove = Math.max(0, r.top - 10);
        const openBelow = spaceBelow >= Math.min(naturalH, 240) || spaceBelow >= spaceAbove;
        const chosenSpace = openBelow ? spaceBelow : spaceAbove;
        const maxHeight = Math.max(140, Math.min(360, chosenSpace));
        const usedH = Math.min(naturalH, maxHeight);
        const top = openBelow
          ? Math.max(8, Math.min(r.bottom + 4, window.innerHeight - usedH - 8))
          : Math.max(8, r.top - usedH - 4);
        const left = Math.min(window.innerWidth - 196, Math.max(8, r.right - 184));
        setCoords({ top, left, maxHeight });
      }
      return next;
    });
  };

  const menu = open ? createPortal(
    <div
      ref={menuRef}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      style={{
        position: 'fixed',
        top: coords.top,
        left: coords.left,
        zIndex: 100000,
        minWidth: 184,
        maxHeight: coords.maxHeight,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        background: 'var(--surface, #fff)',
        color: 'var(--text, #0f172a)',
        border: '1px solid var(--border, #e2e8f0)',
        borderRadius: 12,
        boxShadow: '0 16px 40px rgba(15, 23, 42, 0.22)',
        padding: '0.35rem',
        backdropFilter: 'blur(18px)',
        WebkitBackdropFilter: 'blur(18px)',
      }}
    >
      {items.filter(Boolean).map((it, i) => (
        <button
          key={i}
          type="button"
          role="menuitem"
          disabled={!!it.disabled}
          style={{
            display: 'block',
            width: '100%',
            textAlign: 'left',
            padding: '0.46rem 0.72rem',
            border: 'none',
            borderRadius: 7,
            background: 'transparent',
            fontSize: '0.83rem',
            fontWeight: 500,
            cursor: it.disabled ? 'not-allowed' : 'pointer',
            color: it.disabled ? '#94a3b8' : (it.danger ? '#dc2626' : 'var(--text, #0f172a)'),
            opacity: it.disabled ? 0.65 : 1,
          }}
          onMouseEnter={(e) => { if (!it.disabled) e.currentTarget.style.background = 'var(--bg-secondary, rgba(148,163,184,0.16))'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
          onClick={() => {
            if (it.disabled) return;
            setOpen(false);
            it.onClick?.();
          }}
        >
          {it.label}
        </button>
      ))}
    </div>,
    document.body,
  ) : null;

  return (
    <div ref={ref} style={{ position: 'relative', display: 'inline-block', zIndex: open ? 9999 : 1 }}>
      <button
        type="button"
        className="btn-icon"
        aria-label="Actions"
        aria-expanded={open}
        onClick={toggle}
        style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 7, padding: 4, background: 'var(--card, #fff)', color: 'var(--text, #0f172a)' }}
      >
        <MoreVertical size={16} />
      </button>
      {menu}
    </div>
  );
}
