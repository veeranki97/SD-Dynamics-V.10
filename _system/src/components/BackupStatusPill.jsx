// Compact daily backup status pill for the app header/sidebar footer.
import { useEffect, useState } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { getBackupsList } from '../store';

export default function BackupStatusPill({ onOpenBackup, compact = false }) {
  const [info, setInfo] = useState(null); // { ok, label, title }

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
        setInfo({ ok: false, label: 'Backup due', title: 'No daily backup found yet. Click to open Backup & trash.' });
        return;
      }
      const latest = dates[0];
      const today = new Date().toISOString().slice(0, 10);
      if (latest === today) {
        setInfo({ ok: true, label: compact ? 'Backup ✓' : 'Backup ✓ Today', title: `Latest backup: ${latest} (Today). Click to manage.` });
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

  return (
    <button
      type="button"
      onClick={onOpenBackup}
      title={info.title}
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 5,
        padding: compact ? '3px 7px' : '4px 10px', borderRadius: 999,
        border: `1px solid ${info.ok ? 'rgba(16,185,129,0.35)' : 'rgba(245,158,11,0.45)'}`,
        background: info.ok ? 'rgba(16,185,129,0.10)' : 'rgba(245,158,11,0.12)',
        color: info.ok ? '#059669' : '#d97706',
        fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap',
      }}
    >
      {info.ok ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
      <span>{info.label}</span>
    </button>
  );
}
