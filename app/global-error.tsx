'use client';

import './globals.css';
import { AppCrash } from '@/components/app-crash';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="tr" data-theme="light-mode">
      <body>
        <title>Sayfa açılamadı | Lexlieu</title>
        <main><AppCrash error={error} retry={reset} home="/" /></main>
      </body>
    </html>
  );
}
