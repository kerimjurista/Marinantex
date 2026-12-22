// Kabuk bileşenlerinin paylaştığı sınıflar (projenin Button / Badge görünümüyle uyumlu).

export const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))] focus-visible:ring-offset-2';

/** <a> öğesini birincil düğme gibi gösterir (Button bileşeni yalnızca <button> çizer). */
export const primaryLinkButton =
  'inline-flex min-h-[44px] select-none items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-transparent bg-[linear-gradient(140deg,color-mix(in_srgb,var(--primary),white_8%),var(--primary))] px-5 py-2.5 text-sm font-semibold tracking-[0.01em] text-white shadow-[var(--shadow-elev-1)] transition-all duration-200 hover:brightness-110 ' +
  focusRing;

export const outlineLinkButton =
  'inline-flex min-h-[44px] select-none items-center justify-center gap-2 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] px-5 py-2.5 text-sm font-semibold tracking-[0.01em] transition-colors duration-200 hover:border-[var(--primary)] ' +
  focusRing;

export const mutedText = 'text-[var(--main-muted,var(--secondary))]';

export const panel =
  'rounded-[var(--radius-md)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] p-4 shadow-[var(--shadow-elev-0)] sm:p-6';

export const warningBox =
  'rounded-[var(--radius-sm)] border border-[color-mix(in_srgb,var(--warning),white_52%)] bg-[color-mix(in_srgb,var(--warning),white_90%)] p-3 text-sm text-[var(--main-text,var(--text))]';

export const errorBox =
  'rounded-[var(--radius-sm)] border border-[color-mix(in_srgb,var(--error),white_52%)] bg-[color-mix(in_srgb,var(--error),white_91%)] p-3 text-sm text-[var(--main-text,var(--text))]';

export const infoBox =
  'rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_5%)] p-3 text-sm text-[var(--main-text,var(--text))]';
