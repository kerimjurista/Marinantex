import type { CaseFields } from './templates';

export type CaseSource = {
  title: string;
  /** Elle yazılan müvekkil adı; kayıtlı müvekkil seçilen dosyada boştur. */
  clientName?: string | null;
  linkedClients?: { fullName?: string | null }[];
  fileNo?: string | null;
  lawyer?: string | null;
};

const TODAY = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' });

/** Dosya kaydındaki bilgilerin dilekçedeki karşılıkları. */
export function caseFields(item: CaseSource): Partial<CaseFields> {
  const clients = (item.linkedClients ?? []).map(({ fullName }) => fullName?.trim()).filter(Boolean).join(', ');
  return {
    'müvekkil': clients || (item.clientName ?? ''),
    'dosya adı': item.title,
    'dosya no': item.fileNo ?? '',
    'avukat': item.lawyer ?? '',
    'tarih': TODAY.format(new Date()),
  };
}

export async function fetchCaseFields(caseId: string): Promise<Partial<CaseFields>> {
  const response = await fetch(`/api/dashboard/cases/detail?${new URLSearchParams({ caseId })}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('detail');
  return caseFields(((await response.json()) as { case: CaseSource }).case);
}
