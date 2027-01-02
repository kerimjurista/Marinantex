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

const RECORDS = /^\/dashboard(?:\/(cases|tasks|calendar|clients))?(?:[?#]|$)/;
/** Menü sayfaları; adresinde başka bilgi taşıyan bağlantılar sayfayı yine baştan açar. */
const MENU = /^(?:\/dashboard\/(?:news|site|settings|profile|pro|invites)|\/office\?tab=notifications|\/tools\/(?:hukuk-ai|sure-hesaplayici|kaynak-ictihat-arama|udf|arac-sihirbazi))$/;
export function WorkspaceLink(props: ComponentProps<typeof Link>) {
  const guest = useGuest();
  const href = String(props.href);
  // Araç Sihirbazı açık belgeyi yalnız tarayıcının çıkış uyarısıyla korur; oradan çıkış sayfayı yeniler.
  if (!guest || RECORDS.test(href) || (MENU.test(href) && !guest.path.startsWith('/tools/arac-sihirbazi'))) {
    return <EagerLink {...props} />;
  }
  return <a {...props} href={href} />;
}
