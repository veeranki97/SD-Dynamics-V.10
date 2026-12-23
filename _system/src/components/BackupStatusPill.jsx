// Modern macOS glassy daily backup status pill.
import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { getBackupsList } from '../store';

export default function BackupStatusPill({ onOpenBackup, compact = false }) {
  const [info, setInfo] = useState(null);

  const refresh = async () => {
    try {
      const list = await getBackupsList();
      const rows = Array.isArray(list) ? list : (list?.backups || list?.items || []);
      const dates = rows
        .map((r) => String(r?.date || r?.name || r || '').match(/\d{4}-\d{2}-\d{2}/)?.[0])
        .filter(Boolean)
        .sort()
        .reverse();
      if (!dates.length) {
        setInfo({ ok: false, label: compact ? 'Backup!' : 'Backup due', title: 'No daily backup found yet. Click to open Backup & trash.' });
        return;
      }
      const latest = dates[0];
      const today = new Date().toISOString().slice(0, 10);
      if (latest === today) {
        setInfo({ ok: true, label: compact ? 'Backed up' : 'Backup ✓ Today', title: `Latest backup: ${latest} (Today). Click to manage.` });
      } else {
        const diff = Math.max(1, Math.round((new Date(today) - new Date(latest)) / 86400000));
        setInfo({
          ok: diff <= 1,
          label: compact ? `${diff}d ago` : `Backup ${diff}d ago`,
          title: `Latest backup: ${latest}. Click to back up now.`,
        });
      }
    } catch {
      setInfo(null);
    }
  };

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 10 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  if (!info) return null;
  const accent = info.ok ? '#10b981' : '#f59e0b';

  return (
    <button
      type="button"
      onClick={onOpenBackup}
      title={info.title}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: compact ? '3px 8px' : '4px 11px',
        borderRadius: 999,
        border: `1px solid color-mix(in srgb, ${accent} 34%, transparent)`,
        background: `color-mix(in srgb, ${accent} 10%, rgba(255,255,255,0.6))`,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        boxShadow: `0 1px 4px color-mix(in srgb, ${accent} 14%, transparent), inset 0 1px 0 rgba(255,255,255,0.72)`,
        color: info.ok ? '#059669' : '#b45309',
        fontSize: '0.72rem',
        fontWeight: 700,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease',
      }}
    >
      {info.ok ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
      <span>{info.label}</span>
    </button>
  );
}
