// ERPNext-style compact in-document Activity Timeline (reads existing /api/activity-logs).
import { useEffect, useState } from 'react';
import { History, ChevronDown, ChevronUp } from 'lucide-react';
import { apiFetch } from '../store';

export default function DocumentActivityTimeline({ entityId, altId = '', title = 'Activity Timeline' }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!open || (!entityId && !altId)) return;
    let cancelled = false;
    apiFetch('/api/activity-logs')
      .then((list) => {
        if (cancelled) return;
        const arr = Array.isArray(list) ? list : (list?.items || list?.rows || []);
        const ids = new Set([String(entityId || '').trim().toLowerCase(), String(altId || '').trim().toLowerCase()].filter(Boolean));
        const matched = arr.filter((r) => {
          const eid = String(r.entityId || '').trim().toLowerCase();
          const inv = String(r.diff?.invoiceNumber || r.diff?.againstInvoice || r.diff?.poNumber || '').trim().toLowerCase();
          return (eid && ids.has(eid)) || (inv && ids.has(inv));
        }).slice(0, 15);
        setRows(matched);
        setLoaded(true);
      })
      .catch(() => { if (!cancelled) setLoaded(true); });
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
            rows.map((r, idx) => (
              <div key={r.id || idx} style={{ display: 'flex', gap: 8, padding: '5px 0', borderBottom: idx < rows.length - 1 ? '1px dashed rgba(148,163,184,0.28)' : 'none', fontSize: 12 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--primary, #2563eb)', marginTop: 5, flexShrink: 0 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>
                    <strong style={{ textTransform: 'capitalize' }}>{String(r.action || 'updated')}</strong>
                    {r.user && r.user !== 'local' && r.user !== 'server' ? <span style={{ color: 'var(--text-muted, #64748b)' }}> · by {r.user}</span> : null}
                  </div>
                  {r.diff?.status && <div style={{ color: 'var(--text-muted, #64748b)', fontSize: 11 }}>Status: {r.diff.status}{r.diff?.amount != null ? ` · ₹${Number(r.diff.amount).toLocaleString('en-IN')}` : ''}</div>}
                </div>
                <span style={{ fontSize: 11, color: 'var(--text-muted, #64748b)', whiteSpace: 'nowrap' }}>
                  {r.at ? new Date(r.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                </span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
