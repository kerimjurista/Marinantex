'use client';

import { useState } from 'react';
import { AVATAR_COLORS, initials, type AvatarColor } from '@/lib/personalization/settings';
import { cn } from '@/lib/utils';
import { usePersonalization } from './provider';

/** Fotoğraf yoksa ya da yüklenemezse baş harfler görünür. Ad yanında yazdığı için süsleme sayılır. */
export function UserAvatar({ name, color = 'navy', version, userId, size = 36, className }: {
  name: string;
  color?: AvatarColor;
  version?: string | null;
  userId?: string;
  /** Piksel. */
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const showPhoto = version && failed !== version;
  return (
    <span
      aria-hidden="true"
      className={cn('grid shrink-0 select-none place-items-center overflow-hidden rounded-full font-semibold leading-none', className)}
      style={{ width: size, height: size, fontSize: size * 0.36, backgroundColor: AVATAR_COLORS[color].hex, color: '#fff' }}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/profile/avatar?${userId ? `user=${userId}&` : ''}v=${version}`}
          alt=""
          className="h-full w-full object-cover"
          // Koyu temada yan menüdeki görseller logo için beyazlatılıyor; fotoğraf bundan etkilenmesin.
          style={{ filter: 'none' }}
          onError={() => setFailed(version)}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}

/** Oturumdaki kullanıcının görseli. */
export function MyAvatar({ size, className }: { size?: number; className?: string }) {
  const { account, settings } = usePersonalization();
  return (
    <UserAvatar
      name={account?.name || settings.displayName || account?.email || 'Misafir'}
      color={settings.avatarColor}
      version={account?.avatarVersion}
      userId={account?.id}
      size={size}
      className={className}
    />
  );
}
