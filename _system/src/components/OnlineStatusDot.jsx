// Sleek macOS glassy online/offline status dot with subtle halo.
export default function OnlineStatusDot({ status = 'online', showLabel = false }) {
  const color = status === 'online' ? '#10b981' : status === 'offline' ? '#ef4444' : '#f59e0b';
  const label = status === 'online' ? 'Online' : status === 'offline' ? 'Offline' : 'Connecting…';
  return (
    <span
      title={`Local server: ${label}`}
      aria-label={`Server status: ${label}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: showLabel ? '3px 9px' : '4px',
        borderRadius: 999,
        background: `color-mix(in srgb, ${color} 11%, rgba(255,255,255,0.55))`,
        border: `1px solid color-mix(in srgb, ${color} 32%, transparent)`,
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        boxShadow: `0 1px 4px color-mix(in srgb, ${color} 18%, transparent), inset 0 1px 0 rgba(255,255,255,0.7)`,
        lineHeight: 1,
      }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: `radial-gradient(circle at 30% 30%, #ffffff99, ${color} 65%)`,
          boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 22%, transparent), 0 0 8px color-mix(in srgb, ${color} 55%, transparent)`,
          display: 'inline-block',
        }}
      />
      {showLabel && (
        <span style={{ fontSize: 11.5, fontWeight: 600, color }}>
          {label}
        </span>
      )}
    </span>
  );
}
