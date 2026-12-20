'use client';
import { createContext, useContext, type ComponentProps } from 'react';
import Link from 'next/link';

import type { guestSource } from './data';

export const GuestContext = createContext<
  (ReturnType<typeof guestSource> & { path: string; signedIn: boolean; memberId?: string | null }) | null
>(null);
export const useGuest = () => useContext(GuestContext);
export function WorkspaceLink(props: ComponentProps<typeof Link>) {
  const guest = useGuest();
  if (!guest || /^\/dashboard(?:\/(cases|tasks|calendar|clients))?(?:[?#]|$)/.test(String(props.href))) {
    return <Link prefetch={false} {...props} />;
  }
  const { href, ...rest } = props;
  return <a {...rest} href={String(href)} />;
}
