// ERPNext-style compact in-document Activity Timeline (reads existing /api/activity-logs).
// Hardened with strict value coercion + ErrorBoundary so malformed audit rows can never blank the page.
import React, { useEffect, useState } from 'react';
import { History, ChevronDown, ChevronUp } from 'lucide-react';
import { apiFetch } from '../store';

function safeText(v, fallback = '') {
  if (v == null) return fallback;
  if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (typeof v === 'object') {
    if (typeof v.name === 'string') return v.name;
    if (typeof v.label === 'string') return v.label;
    try { return JSON.stringify(v); } catch { return fallback; }
  }
  return fallback;
}

function safeWhen(v) {
  if (!v) return '';
  try {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

class TimelineBoundary extends React.Component {
  constructor(props) { super(props); this.state = { err: false }; }
  static getDerivedStateFromError() { return { err: true }; }
  render() {
    if (this.state.err) {
      return <div style={{ fontSize: 12, color: '#64748b', padding: '6px 12px' }}>Activity timeline unavailable for this record.</div>;
    }
    return this.props.children;
  }
}

function TimelineInner({ entityId, altId = '', title = 'Activity Timeline' }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!open || (!entityId && !altId)) return;
    let cancelled = false;
    setLoaded(false);
    Promise.resolve()
      .then(() => apiFetch('/api/activity-logs'))
      .then((list) => {
        if (cancelled) return;
        const arr = Array.isArray(list) ? list : (list?.items || list?.rows || list?.logs || []);
        const ids = new Set([
          safeText(entityId).trim().toLowerCase(),
          safeText(altId).trim().toLowerCase(),
        ].filter(Boolean));
        const matched = (Array.isArray(arr) ? arr : []).filter((r) => {
          if (!r || typeof r !== 'object') return false;
          const eid = safeText(r.entityId).trim().toLowerCase();
          const inv = safeText(r.diff?.invoiceNumber || r.diff?.againstInvoice || r.diff?.poNumber).trim().toLowerCase();
          return (eid && ids.has(eid)) || (inv && ids.has(inv));
        }).slice(0, 15);
        setRows(matched);
        setLoaded(true);
      })
      .catch(() => {
        if (!cancelled) {
          setRows([]);
          setLoaded(true);
        }
      });
    return () => { cancelled = true; };
  }, [open, entityId, altId]);

  if (!entityId && !altId) return null;

  return (
    <div style={{ marginTop: 10, border: '1px solid var(--border, #e2e8f0)', borderRadius: 10, background: 'var(--bg-secondary, rgba(248,250,252,0.7))' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '8px 12px', border: 'none', background: 'transparent', cursor: 'pointer',
          color: 'var(--text, #0f172a)', fontSize: 12.5, fontWeight: 600,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <History size={14} style={{ color: 'var(--primary, #2563eb)' }} /> {title}
        </span>
        {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {open && (
        <div style={{ padding: '4px 12px 10px', borderTop: '1px solid var(--border, #e2e8f0)', maxHeight: 200, overflowY: 'auto' }}>
          {!loaded ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted, #64748b)', padding: '4px 0' }}>Loading timeline…</div>
          ) : rows.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted, #64748b)', padding: '4px 0' }}>No audit entries recorded for this document yet.</div>
          ) : (
            rows.map((r, idx) => {
              const userTxt = safeText(r.user || r.actor);
              const statusTxt = safeText(r.diff?.status);
              const amtNum = Number(r.diff?.amount);
              return (
                <div key={safeText(r.id, String(idx))} style={{ display: 'flex', gap: 8, padding: '5px 0', borderBottom: idx < rows.length - 1 ? '1px dashed rgba(148,163,184,0.28)' : 'none', fontSize: 12 }}>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--primary, #2563eb)', marginTop: 5, flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div>
                      <strong style={{ textTransform: 'capitalize' }}>{safeText(r.action, 'updated')}</strong>
                      {userTxt && userTxt !== 'local' && userTxt !== 'server' ? <span style={{ color: 'var(--text-muted, #64748b)' }}> · by {userTxt}</span> : null}
                    </div>
                    {statusTxt && (
                      <div style={{ color: 'var(--text-muted, #64748b)', fontSize: 11 }}>
                        Status: {statusTxt}
                        {Number.isFinite(amtNum) && r.diff?.amount != null ? ` · ₹${amtNum.toLocaleString('en-IN')}` : ''}
                      </div>
                    )}
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--text-muted, #64748b)', whiteSpace: 'nowrap' }}>
                    {safeWhen(r.at || r.timestamp || r.createdAt)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export default function DocumentActivityTimeline(props) {
  return (
    <TimelineBoundary>
      <TimelineInner {...props} />
    </TimelineBoundary>
  );
}
