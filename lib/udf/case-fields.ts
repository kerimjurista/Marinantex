import type { CaseFields } from './templates';

type CaseSource = { title: string; clientName?: string | null; fileNo?: string | null; lawyer?: string };

const TODAY = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' });

/** Dosya kaydındaki bilgilerin dilekçedeki karşılıkları. */
export function caseFields(item: CaseSource): Partial<CaseFields> {
  return {
    'müvekkil': item.clientName ?? '',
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
