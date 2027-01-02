import { AlignLeft, BriefcaseBusiness, Camera, FilePlus2, IdCard, Languages, ListOrdered, Mail, Newspaper, Phone, Scale, UsersRound, type LucideIcon } from 'lucide-react';
import type { DraftProblem } from '@/lib/site/draft';
import { shows, type SiteDraft } from '@/lib/site/draft';

export const GROUP_NAMES = { temel: 'Temel bilgiler', sayfa: 'Sayfadaki bölümler', site: 'Site ayarları' } as const;

/** Bilgiler adımının bölümleri. Kimlikleri `?bolum=` ile adreste durur; ahtapot yardımcı da bunlara götürür. */
export const PARTS = [
  { id: 'kimlik', group: 'temel', label: 'Kimlik ve meslek', icon: IdCard },
  { id: 'fotograf', group: 'temel', label: 'Fotoğraflar', icon: Camera },
  { id: 'iletisim', group: 'temel', label: 'İletişim', icon: Phone },
  { id: 'hakkimda', group: 'sayfa', label: 'Hakkımda', icon: AlignLeft },
  { id: 'alanlar', group: 'sayfa', label: 'Faaliyet alanları', icon: Scale },
  { id: 'yayinlar', group: 'sayfa', label: 'Yayınlar', icon: Newspaper },
  { id: 'ekip', group: 'sayfa', label: 'Ekip', icon: UsersRound },
  { id: 'kariyer', group: 'sayfa', label: 'Kariyer', icon: BriefcaseBusiness },
  { id: 'sayfalar', group: 'sayfa', label: 'Sayfa ve bölümler', icon: FilePlus2 },
  { id: 'menu', group: 'site', label: 'Menü ve sıra', icon: ListOrdered },
  { id: 'bulten', group: 'site', label: 'E-bülten', icon: Mail },
  { id: 'ingilizce', group: 'site', label: 'İngilizce sürüm', icon: Languages },
] as const satisfies readonly { id: string; group: keyof typeof GROUP_NAMES; label: string; icon: LucideIcon }[];
export type Part = (typeof PARTS)[number]['id'];

const FIELD_PART: Record<string, Part> = {
  photo: 'fotograf', about: 'hakkimda', areas: 'alanlar', career: 'kariyer', careerMail: 'kariyer', en: 'ingilizce', menu: 'menu',
  phone: 'iletisim', email: 'iletisim', kep: 'iletisim', city: 'iletisim', address: 'iletisim', whatsapp: 'iletisim', linkedin: 'iletisim', form: 'iletisim',
};
export const partOf = (field: string): Part => (field.startsWith('x-') ? 'sayfalar' : (FIELD_PART[field] ?? 'kimlik'));

/** Ziyaretçinin yalnız Pro üyelikle gördüğü bölümler. */
export const PRO_PARTS: readonly Part[] = ['yayinlar', 'ekip', 'kariyer', 'bulten', 'ingilizce'];

/** Görünümde tıklanan yer hangi bölümde düzenlenir. */
export const PLACE_PART: Record<string, Part> = { top: 'kimlik', about: 'hakkimda', areas: 'alanlar', posts: 'yayinlar', team: 'ekip', contact: 'iletisim' };

export type PartState = 'eksik' | 'dolu' | 'bos';
/** Listede görünen durum: düzeltilmesi gereken var mı, dolu mu, boş mu. */
export function partState(part: Part, draft: SiteDraft, problems: readonly DraftProblem[]): PartState {
  if (problems.some(({ field }) => partOf(field) === part)) return 'eksik';
  const filled: Record<Part, boolean> = {
    kimlik: true, iletisim: true,
    fotograf: Boolean((draft.photo && shows(draft, 'photo')) || draft.scene),
    hakkimda: Boolean(draft.about.trim()) && shows(draft, 'about'),
    alanlar: draft.areas.some(({ name }) => name.trim()) && shows(draft, 'areas'),
    kariyer: (Boolean(draft.career.trim()) || draft.jobs.some(({ title }) => title.trim())) && shows(draft, 'career'),
    sayfalar: draft.extras.some(({ on }) => on),
    // Yazılar ve ekip taslakta durmaz, durumları ekranda ayrıca yazılır.
    yayinlar: false, ekip: false,
    menu: draft.menu.order.length > 0 || draft.menu.quiet.length > 0 || Object.values(draft.menu.names).some(Boolean),
    bulten: draft.newsletter, ingilizce: draft.en.on,
  };
  return filled[part] ? 'dolu' : 'bos';
}
