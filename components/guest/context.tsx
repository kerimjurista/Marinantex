'use client';
import { createContext, useContext, useRef, type ComponentProps, type PointerEvent } from 'react';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import type { guestSource } from './data';

export const GuestContext = createContext<
  (ReturnType<typeof guestSource> & { path: string; signedIn: boolean; memberId?: string | null }) | null
>(null);
export const useGuest = () => useContext(GuestContext);
/** Listedeki her satır için değil, üstünde durulan bağlantı için sayfanın iskeleti önceden alınır; içindeki veri alınmaz, eskimez. */
function EagerLink({ onPointerEnter, onPointerLeave, ...props }: ComponentProps<typeof Link>) {
  // Adres denetimli tür (`typedRoutes`) seçenek kabul etmez.
  const { prefetch } = useRouter() as unknown as AppRouterInstance;
  const timer = useRef<number | undefined>(undefined);
  const { href } = props;
  return (
    <Link
      prefetch={false}
      {...props}
      onPointerEnter={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerEnter?.(event);
        window.clearTimeout(timer.current);
        if (typeof href === 'string' && href.startsWith('/')) timer.current = window.setTimeout(() => prefetch(href, { kind: PrefetchKind.AUTO }), 60);
      }}
      onPointerLeave={(event: PointerEvent<HTMLAnchorElement>) => {
        onPointerLeave?.(event);
        window.clearTimeout(timer.current);
      }}
    />
  );
}

export function WorkspaceLink(props: ComponentProps<typeof Link>) {
  const guest = useGuest();
  if (!guest || /^\/dashboard(?:\/(cases|tasks|calendar|clients))?(?:[?#]|$)/.test(String(props.href))) {
    return <EagerLink {...props} />;
  }
  const { href, ...rest } = props;
  return <a {...rest} href={String(href)} />;
}
