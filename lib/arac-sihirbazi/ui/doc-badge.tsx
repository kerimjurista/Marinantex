import type { AcceptedKind } from '../registry';

const LOOK: Record<AcceptedKind, { label: string; color: string }> = {
  pdf: { label: 'PDF', color: '#c2412d' },
  word: { label: 'DOCX', color: '#2b66b8' },
  udf: { label: 'UDF', color: '#6d4bb0' },
  excel: { label: 'XLSX', color: '#22804f' },
  image: { label: 'JPG', color: '#b06a10' },
  text: { label: 'TXT', color: '#52616b' },
};

/** Dosya türünü gösteren kâğıt simgesi. Açık tonlar yüzeyle karışır; koyu temada da okunur. */
export function DocBadge({ kind, className }: { kind: AcceptedKind; className?: string }) {
  const { label, color } = LOOK[kind];
  const mix = (share: number) => ({ fill: `color-mix(in srgb, ${color} ${share}%, var(--surface))` });
  return (
    <svg viewBox="0 0 44 56" className={className} aria-hidden focusable="false">
      <path d="M6 0h25l13 13v37a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6V6a6 6 0 0 1 6-6Z" style={mix(16)} />
      <path d="M31 0l13 13H35a4 4 0 0 1-4-4Z" style={mix(50)} />
      <path d="M8 14h17v2H8zM8 23h17v2H8z" style={mix(45)} />
      <path d="M0 34h44v16a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6Z" style={{ fill: color }} />
      <text x="22" y="49.5" textAnchor="middle" style={{ fill: '#fff', fontSize: 12, fontWeight: 800 }}>
        {label}
      </text>
    </svg>
  );
}
