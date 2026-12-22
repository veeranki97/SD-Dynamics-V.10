// macOS-style Appearance settings panel (Theme mode, all working Accent colors, Font Size, Density, Glass blur, Progress bar).
import { useState, useEffect } from 'react';
import { Sun, Moon, Monitor, Sparkles } from 'lucide-react';
import { applyAppAccentTheme } from './ChartSettingsPanel';
import { getChartPrefs, setChartPrefs } from '../utils/chartPrefs';
import { toast } from './Toast';

const ACCENTS = [
  { id: 'blue',    label: 'Blue',    hex: '#1D4ED8' },
  { id: 'indigo',  label: 'Indigo',  hex: '#4338CA' },
  { id: 'emerald', label: 'Emerald', hex: '#047857' },
  { id: 'purple',  label: 'Purple',  hex: '#6D28D9' },
  { id: 'cyan',    label: 'Cyan',    hex: '#0E7490' },
  { id: 'amber',   label: 'Amber',   hex: '#B45309' },
  { id: 'rose',    label: 'Rose',    hex: '#BE123C' },
  { id: 'slate',   label: 'Slate',   hex: '#334155' },
];

const FONT_SIZES = [
  { id: 'sm', label: 'Small (90%)',      px: '14.4px' },
  { id: 'md', label: 'Default (100%)',   px: '16px' },
  { id: 'lg', label: 'Large (108%)',     px: '17.3px' },
  { id: 'xl', label: 'XL (115%)',        px: '18.4px' },
];

export function loadAppearancePrefs() {
  try {
    return {
      mode: localStorage.getItem('freegstbill_theme') || 'light',
      density: localStorage.getItem('sd_ui_density') || 'comfortable',
      glass: localStorage.getItem('sd_ui_glass') || 'balanced',
      fontSize: localStorage.getItem('sd_ui_font_size') || 'md',
      progressBar: localStorage.getItem('sd_ui_progress_bar') !== '0',
      accent: (getChartPrefs() || {}).theme || 'blue',
    };
  } catch {
    return { mode: 'light', density: 'comfortable', glass: 'balanced', fontSize: 'md', progressBar: true, accent: 'blue' };
  }
}

export function applyAppearancePrefs(prefs) {
  if (!prefs) return;
  const root = document.documentElement;
  if (prefs.mode === 'system') {
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else if (prefs.mode === 'dark' || prefs.mode === 'light') {
    root.setAttribute('data-theme', prefs.mode);
  }
  root.setAttribute('data-density', prefs.density || 'comfortable');
  root.style.setProperty('--mac-blur', prefs.glass === 'rich' ? '28px' : prefs.glass === 'crisp' ? '10px' : '20px');
  const fsObj = FONT_SIZES.find((f) => f.id === prefs.fontSize) || FONT_SIZES[1];
  root.style.fontSize = fsObj.px;
  if (prefs.accent) {
    try { applyAppAccentTheme(prefs.accent); } catch { /* ignore */ }
  }
}

export default function AppearancePanel() {
  const [prefs, setPrefs] = useState(loadAppearancePrefs);

  useEffect(() => {
    applyAppearancePrefs(prefs);
  }, [prefs]);

  const update = (patch, msg) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        if (patch.mode !== undefined) localStorage.setItem('freegstbill_theme', next.mode);
        if (patch.density !== undefined) localStorage.setItem('sd_ui_density', next.density);
        if (patch.glass !== undefined) localStorage.setItem('sd_ui_glass', next.glass);
        if (patch.fontSize !== undefined) localStorage.setItem('sd_ui_font_size', next.fontSize);
        if (patch.progressBar !== undefined) localStorage.setItem('sd_ui_progress_bar', next.progressBar ? '1' : '0');
        if (patch.accent !== undefined) setChartPrefs({ theme: next.accent });
      } catch { /* ignore */ }
      applyAppearancePrefs(next);
      return next;
    });
    if (msg) toast.success(msg);
  };

  return (
    <div className="glass-panel p-4" style={{ borderRadius: 14, height: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Sparkles size={16} style={{ color: 'var(--primary)' }} />
        <h3 style={{ margin: 0, fontSize: '0.96rem', fontWeight: 700 }}>Appearance &amp; UI Style</h3>
      </div>

      {/* Mode */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>Theme mode</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {[
            { id: 'light', label: 'Light', Icon: Sun },
            { id: 'dark', label: 'Dark', Icon: Moon },
            { id: 'system', label: 'Auto', Icon: Monitor },
          ].map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              className={`btn btn-sm ${prefs.mode === id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => update({ mode: id }, `Theme set to ${label}`)}
              style={{ borderRadius: 10 }}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Accent color */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>Accent color (applies everywhere)</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {ACCENTS.map((a) => {
            const active = prefs.accent === a.id;
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => update({ accent: a.id }, `Accent: ${a.label}`)}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6,
                  padding: '4px 10px', borderRadius: 999, cursor: 'pointer',
                  border: active ? `2px solid ${a.hex}` : '1px solid var(--border)',
                  background: active ? `color-mix(in srgb, ${a.hex} 14%, transparent)` : 'var(--bg-secondary)',
                  color: 'var(--text)', fontSize: '0.76rem', fontWeight: active ? 700 : 500,
                }}
              >
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: a.hex, display: 'inline-block' }} />
                {a.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Font Size */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>Font size</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {FONT_SIZES.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`btn btn-sm ${prefs.fontSize === f.id ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => update({ fontSize: f.id }, `Font size: ${f.label}`)}
              style={{ borderRadius: 10, fontSize: '0.75rem' }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Density & Glass */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
        <div>
          <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>Density</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['comfortable', 'Normal'], ['compact', 'Compact']].map(([id, lbl]) => (
              <button key={id} type="button" className={`btn btn-sm ${prefs.density === id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => update({ density: id }, `Density: ${lbl}`)} style={{ borderRadius: 10 }}>{lbl}</button>
            ))}
          </div>
        </div>
        <div>
          <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>Glass blur</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {[['crisp', 'Crisp'], ['balanced', 'Mid'], ['rich', 'Rich']].map(([id, lbl]) => (
              <button key={id} type="button" className={`btn btn-sm ${prefs.glass === id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => update({ glass: id }, `Glass blur: ${lbl}`)} style={{ borderRadius: 10 }}>{lbl}</button>
            ))}
          </div>
        </div>
      </div>

      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 4, fontSize: '0.78rem', cursor: 'pointer', color: 'var(--text-muted)' }}>
        <input
          type="checkbox"
          checked={!!prefs.progressBar}
          onChange={(e) => update({ progressBar: e.target.checked })}
          style={{ accentColor: 'var(--primary)' }}
        />
        Show top navigation progress bar
      </label>
    </div>
  );
}
