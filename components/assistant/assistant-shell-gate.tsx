'use client';

import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';

const AssistantShell = dynamic(() => import('./assistant-shell').then(m => m.AssistantShell), { ssr: false });

function shouldHideAssistant(pathname: string): boolean {
  return (
    pathname === '/tools/hukuk-ai' || pathname === '/' || pathname === '/bilgi' || pathname === '/demo' || pathname === '/visitor' ||
    pathname.startsWith('/login') ||
    pathname === '/signup' ||
    pathname === '/forgot-password' ||
    pathname === '/reset-password' ||
    // Müvekkil portalında büro işlemi yoktur.
    pathname === '/portal' || pathname.startsWith('/portal/') ||
    pathname.startsWith('/auth') ||
    pathname.startsWith('/onboarding')
  );
}

export function AssistantShellGate() {
  const pathname = usePathname() ?? '/';

  if (shouldHideAssistant(pathname)) {
    return null;
  }

  return <AssistantShell />;
}

