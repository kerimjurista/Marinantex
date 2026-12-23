import type { ToolCategory } from '../registry';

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

/** Temanın soluk rengi, okuma temasında zemine karşı yetersiz kalmasın diye biraz koyulaştırılır. */
export const mutedText = 'text-[color-mix(in_srgb,var(--main-muted,var(--secondary)),var(--main-text,var(--text))_12%)]';

export const panel =
  'rounded-[var(--radius-md)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] p-4 shadow-[var(--shadow-elev-0)] sm:p-6';

/** Araç simgesinin zemini. Renkler beyazla değil yüzeyle karışır; koyu temada da okunur. */
export const iconTile =
  'flex shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-[color-mix(in_srgb,var(--primary)_12%,var(--surface))] text-[var(--primary)]';

/** Araç türünün rengi. Yazı rengiyle karışır; açık ve koyu temada simge seçilir. */
const tone = (color: string) => ({
  backgroundColor: `color-mix(in srgb, ${color} 15%, var(--surface))`,
  color: `color-mix(in srgb, ${color} 78%, var(--main-text, var(--text)))`,
});
export const categoryTone: Record<ToolCategory, { backgroundColor: string; color: string }> = {
  duzenle: tone('#e0533d'),
  pdfe: tone('#2f7de1'),
  pdften: tone('#2e9d63'),
  belge: tone('#8a5cd6'),
  isaretle: tone('#d08a12'),
  optimize: tone('#12959c'),
};

/** Ana rengin üstündeki yazı ya da simge: açık temada beyaz, koyu temada lacivert. */
export const onPrimary = 'text-[var(--surface)]';

export const choiceInput = 'h-5 w-5 shrink-0 accent-[var(--primary)]';

export const warningBadge =
  '!border-[color-mix(in_srgb,var(--warning)_48%,var(--surface))] !bg-[color-mix(in_srgb,var(--warning)_12%,var(--surface))] !text-[color-mix(in_srgb,var(--warning),var(--main-text,var(--text))_35%)]';

export const errorBadge =
  '!border-[color-mix(in_srgb,var(--error)_48%,var(--surface))] !bg-[color-mix(in_srgb,var(--error)_11%,var(--surface))] !text-[color-mix(in_srgb,var(--error),var(--main-text,var(--text))_20%)]';

/**
 * Adımın düğmeleri. Solda durur: sağ altta asistan simgesi var. Geniş ekranda alta yapışır;
 * telefonda alt menüyle çakışmasın diye yapışmaz.
 */
export const actionBar =
  'flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center md:sticky md:bottom-0 md:z-10 md:-mx-6 md:!-mb-6 md:rounded-b-[var(--radius-md)] md:border-t md:border-[var(--main-border,var(--border))] md:bg-[var(--surface)] md:px-6 md:py-4';

export const warningBox =
  'rounded-[var(--radius-sm)] border border-[color-mix(in_srgb,var(--warning)_48%,var(--surface))] bg-[color-mix(in_srgb,var(--warning)_10%,var(--surface))] p-3 text-sm text-[var(--main-text,var(--text))]';

export const errorBox =
  'rounded-[var(--radius-sm)] border border-[color-mix(in_srgb,var(--error)_48%,var(--surface))] bg-[color-mix(in_srgb,var(--error)_9%,var(--surface))] p-3 text-sm text-[var(--main-text,var(--text))]';

export const infoBox =
  'rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_5%)] p-3 text-sm text-[var(--main-text,var(--text))]';
