import type { ReactNode } from 'react';
import { CheckCircle2, LockKeyhole, ShieldCheck } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';

type AuthScene = 'neutral' | 'lawyer' | 'assistant' | 'client';
type AuthCardVariant = 'minimal' | 'stripe';

interface AuthCinematicShellProps {
  title?: string;
  description?: string;
  children: ReactNode;
  scene?: AuthScene;
  roleLabel?: string;
  highlights?: string[];
  hideIntro?: boolean;
  showTrustRow?: boolean;
  showHighlights?: boolean;
  footerNote?: string | null;
  cardVariant?: AuthCardVariant;
}

const sceneImages: Record<AuthScene, [string, string, string]> = {
  neutral: [
    '/assets/bg/pexels-rpnickson-2559941.jpg',
    '/assets/bg/pexels-pixabay-50594.jpg',
    '/assets/bg/landscape-mountain-backgrounds-river-wallpaper-preview.jpg',
  ],
  lawyer: [
    '/assets/bg/landscape-mountain-backgrounds-river-wallpaper-preview.jpg',
    '/assets/bg/pexels-photo-13344137.jpeg',
    '/assets/bg/71-aFCszwkL._AC_UF1000,1000_QL80_.jpg',
  ],
  assistant: [
    '/assets/bg/pexels-rpnickson-2559941.jpg',
    '/assets/bg/pexels-photo-814499.jpeg',
    '/assets/bg/a08a9fa2af6f3bc1d5be18968fe16efb.jpg',
  ],
  client: [
    '/assets/bg/823e2f13b903a3790f6790ad9688d77e.jpg',
    '/assets/bg/landscapes-nature-hdr-photography-background-pictures-wallpaper-preview.jpg',
    '/assets/bg/pexels-photo-13344137.jpeg',
  ],
};

const defaultHighlights = [
  'Dava ve görev akışına hızlı başlangıç',
  'Hesap erişimi için doğrulanmış adımlar',
  'Canlı görev ve takvim akışı',
];
const BRAND_LETTERS = [
  { char: 'L', tone: '#0f172a' },
  { char: 'e', tone: '#1e293b' },
  { char: 'x', tone: '#334155' },
  { char: 'l', tone: '#475569' },
  { char: 'i', tone: '#64748b' },
  { char: 'e', tone: '#2563eb' },
  { char: 'u', tone: '#3b82f6' },
] as const;

export function AuthCinematicShell({
  title,
  description,
  children,
  scene = 'neutral',
  roleLabel,
  highlights = defaultHighlights,
  hideIntro = false,
  showTrustRow = true,
  showHighlights = true,
  footerNote = 'Giriş sonrası çalışma alanınız otomatik olarak rolünüze göre hazırlanır.',
  cardVariant = 'stripe',
}: AuthCinematicShellProps) {
  const images = sceneImages[scene];
  const shouldRenderIntro = !hideIntro && (Boolean(roleLabel) || Boolean(title) || Boolean(description));

  return (
    <main className="auth-cinematic-shell">
      <div className="auth-cinematic-bg" aria-hidden="true">
        <div className="auth-cinematic-layer auth-cinematic-layer-a" style={{ backgroundImage: `url(${images[0]})` }} />
        <div className="auth-cinematic-layer auth-cinematic-layer-b" style={{ backgroundImage: `url(${images[1]})` }} />
        <div className="auth-cinematic-layer auth-cinematic-layer-c" style={{ backgroundImage: `url(${images[2]})` }} />
        <div className="auth-cinematic-logo-mark" />
        <div className="auth-cinematic-gradient" />
        <div className="auth-cinematic-grain" />
      </div>

      <div className="auth-cinematic-content">
        <section className={`auth-focus-card auth-focus-card--${cardVariant}`}>
          <div className="flex justify-center">
            <div className="inline-flex flex-col items-center gap-1.5 px-1 py-1">
              <Logo width={44} height={44} className="h-9 w-9" priority />
              {/* Ad, logonun alt metninde okunur; harfler yalnız görseldir. */}
              <span
                aria-hidden="true"
                className="inline-flex items-center text-[1.02rem] font-semibold leading-none tracking-[0.04em] [text-shadow:0_1px_0_rgba(255,255,255,0.2)]"
                style={{ fontFamily: 'var(--font-sans)' }}
              >
                {BRAND_LETTERS.map((letter, index) => (
                  <span
                    key={`${letter.char}-${index}`}
                    style={{
                      color: `color-mix(in srgb, var(--main-text,var(--text)), ${letter.tone} 42%)`,
                    }}
                  >
                    {letter.char}
                  </span>
                ))}
              </span>
            </div>
          </div>

          {shouldRenderIntro ? (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_8%)] px-3 py-1 text-[11px] font-semibold tracking-[0.05em] text-[var(--main-text,var(--text))]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--primary)]" />
                {roleLabel ? `${roleLabel} Erişimi` : 'Lexlieu Erişimi'}
              </div>
              {title ? (
                <h1 className="text-2xl font-semibold tracking-[-0.01em] text-[var(--main-text,var(--text))] sm:text-[2rem]">
                  {title}
                </h1>
              ) : null}
              {description ? <p className="text-sm leading-6 text-[var(--main-muted,var(--secondary))]">{description}</p> : null}
            </div>
          ) : null}

          {showTrustRow ? (
            <div className="auth-trust-row">
              <span>
                <LockKeyhole className="h-3.5 w-3.5" />
                Korumalı Erişim
              </span>
              <span>
                <ShieldCheck className="h-3.5 w-3.5" />
                <a href="/bilgi#kvkk">Gizlilik bilgileri</a>
              </span>
              <span>
                <CheckCircle2 className="h-3.5 w-3.5" />
                Rol Bazlı Yetki
              </span>
            </div>
          ) : null}

          {showHighlights && highlights.length > 0 ? (
            <ul className="space-y-1.5 text-sm">
              {highlights.slice(0, 3).map(item => (
                <li key={item} className="flex items-center gap-2">
                  <span aria-hidden="true" className="font-semibold text-[var(--primary)]">✓</span>{item}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="space-y-4">{children}</div>

          {footerNote ? <p className="text-center text-xs text-[var(--main-muted,var(--secondary))]">{footerNote}</p> : null}
        </section>
      </div>
    </main>
  );
}
