import { barLine, webLink } from '@/lib/personalization/business-card';
import type { Personalization } from '@/lib/personalization/settings';

/** LexWoow'da herkese görünen kart. İletişim bilgisi taşımaz. */
export type SocialMember = { id: string; full_name: string; username: string | null; avatar_url: string | null };

export const PRIVATE_NAME = 'Gizli Üye';

type Person = { id: string; role: string | null; bureau_id: string | null };

/** Avukatlar bürolar arası birbirini görür; asistanı yalnızca kendi bürosu, müvekkili kimse görmez. */
export function canSeeMember(viewer: Person, target: Person): boolean {
  if (viewer.id === target.id) return true;
  const staff = (role: string | null) => role === 'lawyer' || role === 'assistant';
  if (!staff(viewer.role) || !viewer.bureau_id || !staff(target.role) || !target.bureau_id) return false;
  return target.role === 'lawyer' || viewer.bureau_id === target.bureau_id;
}

export const SHARED_FIELDS = {
  phone: 'Telefon',
  email: 'E-posta',
  address: 'Adres',
  bar: 'Baro ve sicil no',
  web: 'Web adresi',
  kep: 'KEP adresi',
  title: 'Unvan',
  about: 'Kısa tanıtım',
} as const;
export type SharedField = keyof typeof SHARED_FIELDS;

export function fieldValue(field: SharedField, settings: Personalization, accountEmail: string | null): string {
  if (field === 'title' || field === 'about') return settings[field];
  if (field === 'email') return settings.card.email || accountEmail || '';
  if (field === 'bar') return barLine(settings.card);
  return settings.card[field];
}

export type SharedDetail = { field: SharedField; label: string; value: string; href: string | null };

/** Yalnızca kişinin açtığı ve dolu olan bilgiler. */
export function sharedDetails(settings: Personalization, accountEmail: string | null): SharedDetail[] {
  return (Object.keys(SHARED_FIELDS) as SharedField[])
    .filter((field) => settings.shared.includes(field))
    .map((field) => {
      const value = fieldValue(field, settings, accountEmail);
      const href =
        field === 'phone'
          ? `tel:${value.replace(/[^\d+]/g, '')}`
          : field === 'email'
            ? `mailto:${value}`
            : field === 'web'
              ? webLink(value)
              : null;
      return { field, label: SHARED_FIELDS[field], value, href };
    })
    .filter((detail) => detail.value);
}
