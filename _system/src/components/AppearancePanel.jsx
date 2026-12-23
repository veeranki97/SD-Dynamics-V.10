// macOS-style Appearance settings panel (Theme mode, all working Accent colors, Font Size, Density, Glass blur, Progress bar).
import { useState, useEffect } from 'react';
import { Sun, Moon, Monitor, Sparkles, BookmarkPlus, Trash2 } from 'lucide-react';
import { applyAppAccentTheme } from './ChartSettingsPanel';
import { getChartPrefs, setChartPrefs } from '../utils/chartPrefs';
import { toast } from './Toast';

const PRESETS_KEY = 'sd_saved_theme_presets';
function readSavedPresets() {
  try {
    const arr = JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch { return []; }
}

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
      highContrast: localStorage.getItem('sd_ui_high_contrast') === '1',
      bigTargets: localStorage.getItem('sd_ui_big_targets') === '1',
      reduceMotion: localStorage.getItem('sd_ui_reduce_motion') === '1',
      focusRing: localStorage.getItem('sd_ui_focus_ring') === '1',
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
  root.setAttribute('data-high-contrast', prefs.highContrast ? '1' : '0');
  root.setAttribute('data-big-targets', prefs.bigTargets ? '1' : '0');
  root.setAttribute('data-reduce-motion', prefs.reduceMotion ? '1' : '0');
  root.setAttribute('data-focus-ring', prefs.focusRing ? '1' : '0');
  if (prefs.accent) {
    try { applyAppAccentTheme(prefs.accent); } catch { /* ignore */ }
  }
}

export default function AppearancePanel() {
  const [prefs, setPrefs] = useState(loadAppearancePrefs);
  const [savedPresets, setSavedPresets] = useState(readSavedPresets);
  const [presetName, setPresetName] = useState('');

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
        if (patch.highContrast !== undefined) localStorage.setItem('sd_ui_high_contrast', next.highContrast ? '1' : '0');
        if (patch.bigTargets !== undefined) localStorage.setItem('sd_ui_big_targets', next.bigTargets ? '1' : '0');
        if (patch.reduceMotion !== undefined) localStorage.setItem('sd_ui_reduce_motion', next.reduceMotion ? '1' : '0');
        if (patch.focusRing !== undefined) localStorage.setItem('sd_ui_focus_ring', next.focusRing ? '1' : '0');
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

      <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
        <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>Accessibility &amp; Navigation</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, fontSize: '0.76rem' }}>
          {[
            ['progressBar', 'Top progress bar'],
            ['highContrast', 'High contrast'],
            ['bigTargets', 'Bigger buttons & spacing'],
            ['reduceMotion', 'Reduce motion'],
            ['focusRing', 'Always show focus ring'],
          ].map(([key, label]) => (
            <label key={key} style={{ display: 'inline-flex', alignItems: 'center', gap: 7, cursor: 'pointer', color: 'var(--text)' }}>
              <input
                type="checkbox"
                checked={!!prefs[key]}
                onChange={(e) => update({ [key]: e.target.checked })}
                style={{ accentColor: 'var(--primary)' }}
              />
              {label}
            </label>
          ))}
        </div>
      </div>

      {/* Saved Theme Presets */}
      <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
        <div style={{ fontSize: '0.76rem', fontWeight: 600, marginBottom: 6, color: 'var(--text-muted)' }}>Saved theme presets</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: savedPresets.length ? 8 : 0 }}>
          <input
            type="text"
            className="form-input"
            placeholder="Preset name (e.g. Tally Compact)"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            style={{ fontSize: '0.78rem', padding: '5px 8px', flex: 1 }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ borderRadius: 10, whiteSpace: 'nowrap' }}
            onClick={() => {
              const name = presetName.trim();
              if (!name) { toast.warning('Enter a preset name first'); return; }
              const next = [...savedPresets.filter((p) => p.name.toLowerCase() !== name.toLowerCase()), { name, prefs: { ...prefs } }].slice(-8);
              setSavedPresets(next);
              try { localStorage.setItem(PRESETS_KEY, JSON.stringify(next)); } catch {}
              setPresetName('');
              toast.success(`Saved preset "${name}"`);
            }}
          >
            <BookmarkPlus size={13} /> Save
          </button>
        </div>
        {savedPresets.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {savedPresets.map((p) => (
              <span
                key={p.name}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4, borderRadius: 999, border: '1px solid var(--border)', background: 'var(--bg-secondary)', padding: '2px 4px 2px 10px', fontSize: '0.74rem' }}
              >
                <button
                  type="button"
                  onClick={() => update(p.prefs, `Applied preset "${p.name}"`)}
                  style={{ border: 'none', background: 'transparent', color: 'var(--text)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  {p.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${p.name}`}
                  onClick={() => {
                    const next = savedPresets.filter((x) => x.name !== p.name);
                    setSavedPresets(next);
                    try { localStorage.setItem(PRESETS_KEY, JSON.stringify(next)); } catch {}
                  }}
                  style={{ border: 'none', background: 'transparent', color: 'var(--text-muted)', cursor: 'pointer', display: 'inline-flex', padding: 2 }}
                >
                  <Trash2 size={11} />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
