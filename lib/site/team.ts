import { z } from 'zod';
import { checkText, type AdFinding } from './ad-check';
import { linkedinHref, mailHref, type SiteContent } from './content';
import { paragraphs, plainName, shortTitle, SITE_TITLES, type ProfileSource } from './draft';
import { titleLabel, type Lang } from './words';

export const MAX_TEAM = 40;
const clean = (value: string) => value.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').trim();
const text = (max: number) => z.string().max(max).transform((value) => clean(value).replace(/\n+/g, ' ')).default('');
const long = (max: number) => z.string().max(max).transform(clean).default('');

/** Üyenin kendi yazdığı bilgiler. Boş bıraktığı hiçbir bilgi sitede görünmez. */
export const teamCardSchema = z.object({
  /** Avukat olmayan büro çalışanında boştur. */
  title: z.enum(['', ...SITE_TITLES]).default(''),
  name: text(90),
  role: text(90),
  bar: text(60),
  registry: text(20),
  start: text(4),
  school: text(90),
  languages: text(90),
  email: text(120),
  linkedin: text(200),
  about: long(3000),
  enRole: text(90),
  enAbout: long(3000),
  photo: z.boolean().default(false),
});
export type TeamCard = z.infer<typeof teamCardSchema>;
export const readCard = (value: unknown): TeamCard | null => {
  const read = teamCardSchema.safeParse(value);
  return read.success ? read.data : null;
};
export const newCard = ({ name, title, card, email }: Pick<ProfileSource, 'name' | 'title' | 'card' | 'email'>, lawyer: boolean): TeamCard =>
  teamCardSchema.parse({ name: plainName(name).slice(0, 90), title: lawyer ? ((SITE_TITLES as readonly string[]).includes(title) ? title : 'Avukat') : '', bar: lawyer ? card.bar : '', registry: lawyer ? card.registry : '', email: card.email || email || '' });

export type CardProblem = { field: keyof TeamCard; text: string };
export function cardProblems(card: TeamCard, now = new Date()): CardProblem[] {
  const list: CardProblem[] = [];
  if (card.name.trim().split(/\s+/).filter(Boolean).length < 2) list.push({ field: 'name', text: 'Adınızı ve soyadınızı yazın.' });
  if (!card.title && !card.role.trim()) list.push({ field: 'role', text: 'Unvanınızı seçin veya bürodaki görevinizi yazın.' });
  if (card.title && !/^\d{1,8}$/.test(card.registry.trim())) list.push({ field: 'registry', text: 'Baro sicil numaranızı rakamla yazın.' });
  if (card.title && !card.bar.trim()) list.push({ field: 'bar', text: 'Kayıtlı olduğunuz baroyu yazın.' });
  const year = card.start.trim();
  if (year && (!/^\d{4}$/.test(year) || Number(year) < 1940 || Number(year) > now.getFullYear())) list.push({ field: 'start', text: 'Yılı dört rakamla yazın. Örnek: 2012' });
  if (card.email.trim() && !mailHref(card.email.trim())) list.push({ field: 'email', text: 'E-posta adresini kontrol edin.' });
  if (card.linkedin.trim() && !linkedinHref(card.linkedin)) list.push({ field: 'linkedin', text: 'LinkedIn adresini linkedin.com/in/… biçiminde yazın.' });
  return list;
}
export const checkCard = (card: TeamCard): AdFinding[] => checkText([card.name, card.role, card.school, card.languages, card.about, card.enRole, card.enAbout].join('\n'));

export const cardName = (card: Pick<TeamCard, 'title' | 'name'>, lang: Lang = 'tr') =>
  [lang === 'en' ? titleLabel(card.title, lang) : shortTitle(card.title), card.name.trim()].filter(Boolean).join(' ');
export type Person = { slug: string; card: TeamCard; photo: string | null };
export const toTeam = (people: readonly Person[], lang: Lang): SiteContent['team'] =>
  people.map(({ slug, card, photo }) => ({ slug, name: cardName(card, lang), role: (lang === 'en' ? card.enRole : card.role).trim(), photo }));
/** Site sahibi kendi kartını eklediyse, büronun ilk satırındaki hazır kaydın yerine o geçer. */
export const withTeam = (content: SiteContent, people: readonly Person[], ownerCard: boolean): SiteContent =>
  content.kind === 'buro' ? { ...content, team: [...(ownerCard ? [] : content.team), ...toTeam(people, content.lang)] } : content;
export const personAbout = (card: TeamCard, lang: Lang) => paragraphs(lang === 'en' ? card.enAbout : card.about);

/** Site sahibinin gördüğü satır. */
export type TeamRow = {
  member: string;
  name: string;
  self: boolean;
  /** Bürodan ayrılan üye sitede görünmez. */
  inOffice: boolean;
  invited: boolean;
  declined: boolean;
  card: TeamCard | null;
  cardId: string | null;
  photo: string | null;
  shown: boolean;
  /** Üye bilgisini değiştirdi, sitede eski hâli duruyor. */
  changed: boolean;
};
/** Üyenin gördüğü davet. */
export type TeamInvite = { site: string; office: string; card: TeamCard | null; photo: string | null; shown: boolean };
export type TeamData = { office: boolean; pro: boolean; me: string; mail: string; rows: TeamRow[]; people: Person[]; ownerCard: boolean; invites: TeamInvite[]; start: TeamCard };
