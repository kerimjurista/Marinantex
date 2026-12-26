import { z } from 'zod';

const line = (max: number) => z.string().trim().max(max).default('');

/** Dosyanın dilekçede kullanılan bilgileri; hepsi isteğe bağlıdır. */
export const petitionDetailsSchema = z.object({
  court: line(120),
  caseNumber: line(40),
  clientAddress: line(300),
  opponent: line(200),
  opponentAddress: line(300),
});

export type PetitionDetails = z.infer<typeof petitionDetailsSchema>;

export const EMPTY_PETITION_DETAILS: PetitionDetails = { court: '', caseNumber: '', clientAddress: '', opponent: '', opponentAddress: '' };

export const PETITION_DETAIL_FIELDS: { name: keyof PetitionDetails; label: string; max: number; placeholder: string; wide?: boolean }[] = [
  { name: 'court', label: 'Mahkeme veya icra dairesi', max: 120, placeholder: 'Örn: Ankara 3. Asliye Hukuk Mahkemesi' },
  { name: 'caseNumber', label: 'Esas no', max: 40, placeholder: 'Örn: 2026/145' },
  { name: 'clientAddress', label: 'Müvekkil adresi', max: 300, placeholder: 'Mahalle, sokak, no, ilçe, il', wide: true },
  { name: 'opponent', label: 'Karşı taraf', max: 200, placeholder: 'Ad soyad veya unvan' },
  { name: 'opponentAddress', label: 'Karşı taraf adresi', max: 300, placeholder: 'Mahalle, sokak, no, ilçe, il' },
];

/** Kayıttan okur; tanınmayan veya bozuk alan boş gelir. */
export function readPetitionDetails(value: unknown): PetitionDetails {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const read = (name: keyof PetitionDetails) => (typeof source[name] === 'string' ? (source[name] as string) : '');
  return { court: read('court'), caseNumber: read('caseNumber'), clientAddress: read('clientAddress'), opponent: read('opponent'), opponentAddress: read('opponentAddress') };
}

/** Formdaki alanlar. */
export const petitionDetailsFromForm = (form: FormData) =>
  readPetitionDetails(Object.fromEntries(PETITION_DETAIL_FIELDS.map(({ name }) => [name, String(form.get(name) ?? '').trim()])));

export const hasPetitionDetails = (details: PetitionDetails) => Object.values(details).some((value) => value.trim());
