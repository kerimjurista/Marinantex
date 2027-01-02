import { AlignLeft, BriefcaseBusiness, Camera, FilePlus2, IdCard, Languages, ListOrdered, Mail, Phone, Scale, type LucideIcon } from 'lucide-react';
import type { DraftProblem } from '@/lib/site/draft';
import { shows, type SiteDraft } from '@/lib/site/draft';

/** Bilgiler adımının bölümleri. Kimlikleri `?bolum=` ile adreste durur; ahtapot yardımcı da bunlara götürür. */
export const PARTS = [
  { id: 'kimlik', label: 'Kimlik ve meslek', icon: IdCard },
  { id: 'fotograf', label: 'Fotoğraflar', icon: Camera },
  { id: 'iletisim', label: 'İletişim', icon: Phone },
  { id: 'hakkimda', label: 'Hakkımda', icon: AlignLeft },
  { id: 'alanlar', label: 'Faaliyet alanları', icon: Scale },
  { id: 'kariyer', label: 'Kariyer', icon: BriefcaseBusiness },
  { id: 'sayfalar', label: 'Sayfa ve bölümler', icon: FilePlus2 },
  { id: 'menu', label: 'Menü ve sıra', icon: ListOrdered },
  { id: 'bulten', label: 'E-bülten', icon: Mail },
  { id: 'ingilizce', label: 'İngilizce sürüm', icon: Languages },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[];
export type Part = (typeof PARTS)[number]['id'];

const FIELD_PART: Record<string, Part> = {
  photo: 'fotograf', about: 'hakkimda', areas: 'alanlar', career: 'kariyer', careerMail: 'kariyer', en: 'ingilizce', menu: 'menu',
  phone: 'iletisim', email: 'iletisim', kep: 'iletisim', city: 'iletisim', address: 'iletisim', whatsapp: 'iletisim', linkedin: 'iletisim', form: 'iletisim',
};
export const partOf = (field: string): Part => (field.startsWith('x-') ? 'sayfalar' : (FIELD_PART[field] ?? 'kimlik'));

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
    menu: draft.menu.order.length > 0 || draft.menu.quiet.length > 0 || Object.values(draft.menu.names).some(Boolean),
    bulten: draft.newsletter, ingilizce: draft.en.on,
  };
  return filled[part] ? 'dolu' : 'bos';
}
