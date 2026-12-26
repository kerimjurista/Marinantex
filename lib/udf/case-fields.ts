import type { PetitionDetails } from '@/lib/dashboard/petition-details';
import type { CaseFields } from './templates';

export type CaseSource = {
  title: string;
  /** Elle yazılan müvekkil adı; kayıtlı müvekkil seçilen dosyada boştur. */
  clientName?: string | null;
  linkedClients?: { fullName?: string | null }[];
  fileNo?: string | null;
  lawyer?: string | null;
  /** Avukatın profilindeki kartvizit adresi. */
  lawyerAddress?: string | null;
  petitionDetails?: PetitionDetails | null;
};

const TODAY = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' });

/** Tek "Mahkeme veya icra dairesi" kaydını dilekçelerdeki ayrı yerlere dağıtır. */
function courtFields(court: string, number: string): Partial<CaseFields> {
  const name = court.toLocaleLowerCase('tr');
  const enforcement = /icra (dairesi|müdürlüğü)/.test(name);
  // "Ankara 3. Asliye Hukuk Mahkemesi" yazıldıysa numaradan önceki yer adıdır.
  const place = /^([^\d]+?)\s+\d+\s*\./.exec(court)?.[1];
  return {
    'mahkeme': enforcement ? '' : court,
    'esas no': enforcement ? '' : number,
    ...(place && { 'yer': place }),
    ...(name.includes('ceza mahkemesi') && { 'ceza mahkemesi': court }),
    ...(enforcement && { 'icra dairesi': court, 'icra dosya no': number }),
  };
}

/** Dosya kaydındaki bilgilerin dilekçedeki karşılıkları. */
export function caseFields(item: CaseSource): Partial<CaseFields> {
  const details = item.petitionDetails;
  const clients = (item.linkedClients ?? []).map(({ fullName }) => fullName?.trim()).filter(Boolean).join(', ');
  return {
    'müvekkil': clients || (item.clientName ?? ''),
    'dosya adı': item.title,
    'dosya no': item.fileNo ?? '',
    'avukat': item.lawyer ?? '',
    'avukat adresi': item.lawyerAddress ?? '',
    ...courtFields(details?.court.trim() ?? '', details?.caseNumber.trim() ?? ''),
    'müvekkil adresi': details?.clientAddress ?? '',
    'karşı taraf': details?.opponent ?? '',
    'karşı taraf adresi': details?.opponentAddress ?? '',
    'tarih': TODAY.format(new Date()),
  };
}

export async function fetchCaseFields(caseId: string): Promise<Partial<CaseFields>> {
  const response = await fetch(`/api/dashboard/cases/detail?${new URLSearchParams({ caseId })}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('detail');
  return caseFields(((await response.json()) as { case: CaseSource }).case);
}
