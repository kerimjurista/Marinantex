import type { ReactNode } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/brand/Logo';

interface AuthCinematicShellProps {
  title: string;
  description?: string;
  children: ReactNode;
  roleLabel?: string;
  highlights?: string[];
  footerNote?: string | null;
}

/** Giriş, üyelik ve şifre ekranlarının ortak çerçevesi; ana sayfanın zemini ve yazı düzeniyle aynıdır. */
export function AuthCinematicShell({
  title,
  description,
  children,
  roleLabel,
  highlights = [],
  footerNote = 'Giriş sonrası çalışma alanınız otomatik olarak rolünüze göre hazırlanır.',
}: AuthCinematicShellProps) {
  return (
    <main className="auth-shell">
      <Link className="auth-word" href="/" aria-label="Lexlieu ana sayfa">
        <Logo alt="" width={48} height={48} priority />
        Lexlieu
      </Link>
      <section className="auth-card">
        <div className="space-y-2">
          {roleLabel ? <p className="text-sm font-semibold">{roleLabel} erişimi</p> : null}
          <h1>{title}</h1>
          {description ? <p className="text-sm leading-6">{description}</p> : null}
        </div>
        {highlights.length > 0 ? (
          <ul className="space-y-1.5 text-sm">
            {highlights.slice(0, 3).map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span aria-hidden="true" className="font-semibold text-[var(--primary)]">✓</span>
                {item}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="space-y-4">{children}</div>
        {footerNote ? <p className="text-center text-xs">{footerNote}</p> : null}
      </section>
    </main>
  );
}
