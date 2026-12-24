'use client';

import Link from 'next/link';
import { MyAvatar } from './user-avatar';

export function PortalAccountLink() {
  return (
    <Link href="/portal/profile" className="flex items-center gap-2 hover:text-[var(--main-text,var(--text))]">
      <MyAvatar size={32} />
      Profilim
    </Link>
  );
}
