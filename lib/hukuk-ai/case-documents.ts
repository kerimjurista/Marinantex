import type { guestSource } from '@/components/guest/data';
import { fetchDashboardCases } from '@/lib/queries';
import { documentBlock, unreadable } from './files';

/** Belgenin geldiği dosya. Yalnız ekranda ve kullanıcının kendi kaydında kullanılır; Noblerai isteğine girmez. */
export type Origin = { caseId?: string; caseCode?: string; caseTitle?: string; documentId?: string; name: string };
export type CaseDocument = { id: string; name: string; block: string | null };
export type CaseGroup = { id: string; code: string; title: string; documents: CaseDocument[]; error?: string };
export type CasePage = { groups: CaseGroup[]; more: boolean };
type Local = Pick<ReturnType<typeof guestSource>, 'files' | 'list'>;

const listUrl = '/api/dashboard/cases/documents?caseId=';
const denied = 'Bu dosyadaki belgelere erişiminiz yok veya belge bulunamadı.';
type Row = { id: string; fileName: string; fileSize?: number | null };

/** Misafir ve bireysel hesapta belgeler sekmedeki kayıtlardır; metinleri zaten elimizdedir. */
export function localDocuments(file: ReturnType<Local['files']>[number]) {
  type Entry = NonNullable<typeof file.documents>[number];
  return [...(file.document ? [{ id: 'main', document: file.document, note: file.note, documentDate: file.documentDate, kind: file.kind } as Entry] : []), ...(file.documents || [])];
}
async function rows(caseId: string): Promise<Row[]> {
  const response = await fetch(listUrl + encodeURIComponent(caseId), { cache: 'no-store' });
  const data = (await response.json().catch(() => null)) as { items?: Row[]; error?: string } | null;
  if (!response.ok || !data?.items) throw new Error(data?.error || 'Belge listesi alınamadı.');
  return data.items;
}

export async function searchCaseDocuments(local: Local | null, query: string, page: number): Promise<CasePage> {
  const result = await (local ? local.list({ query, page, pageSize: 6 }) : fetchDashboardCases({ query, page, pageSize: 6 }));
  const groups = await Promise.all(
    result.items.map(async (item): Promise<CaseGroup> => {
      const base = { id: item.id, code: (item as { caseCode?: string | null }).caseCode || item.fileNo || '', title: item.title };
      if (local) {
        const file = local.files().find((row) => row.id === item.id);
        return {
          ...base,
          documents: file ? localDocuments(file).map((d) => ({ id: d.id, name: d.document, block: d.note.trim() ? null : unreadable.empty })) : [],
        };
      }
      try {
        return { ...base, documents: (await rows(item.id)).map((d) => ({ id: d.id, name: d.fileName, block: documentBlock(d.fileName, d.fileSize) })) };
      } catch (error) {
        return { ...base, documents: [], error: error instanceof Error ? error.message : 'Belge listesi alınamadı.' };
      }
    }),
  );
  return { groups, more: result.pagination.page < result.pagination.totalPages };
}

/** Belgeyi yalnız kimliğiyle açar. Üyede erişim denetimi sunucudaki liste ve indirme API'lerindedir. */
export async function loadCaseDocument(local: Local | null, caseId: string, documentId: string): Promise<{ origin: Origin; text: string }> {
  if (local) {
    const file = local.files().find((row) => row.id === caseId || row.caseCode === caseId);
    const found = file && localDocuments(file).find((d) => d.id === documentId);
    if (!file || !found) throw new Error(denied);
    if (!found.note.trim()) throw new Error(unreadable.empty);
    return { origin: { caseId: file.id, caseCode: file.caseCode, caseTitle: file.title, documentId, name: found.document }, text: found.note };
  }
  const [items, detail] = await Promise.all([
    rows(caseId),
    fetch('/api/dashboard/cases/detail?caseId=' + encodeURIComponent(caseId), { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null) as Promise<{ case?: { title?: string; caseCode?: string | null; fileNo?: string | null } } | null>,
  ]);
  const item = items.find((row) => row.id === documentId);
  if (!item) throw new Error(denied);
  const block = documentBlock(item.fileName, item.fileSize);
  if (block) throw new Error(block);
  const response = await fetch(
    '/api/dashboard/cases/documents/download?caseId=' + encodeURIComponent(caseId) + '&documentId=' + encodeURIComponent(documentId),
    { cache: 'no-store' },
  );
  if (!response.ok) throw new Error([403, 404].includes(response.status) ? denied : 'Belge alınamadı. Lütfen tekrar deneyin.');
  const { extractRaw, unreadableReason } = await import('./files');
  try {
    const text = await extractRaw(new File([await response.blob()], item.fileName));
    return {
      origin: { caseId, caseCode: detail?.case?.caseCode || detail?.case?.fileNo || '', caseTitle: detail?.case?.title || '', documentId, name: item.fileName },
      text,
    };
  } catch (error) {
    throw new Error(unreadableReason(error));
  }
}
export const openInNoblerai = (caseId: string, documentId: string) =>
  '/tools/hukuk-ai?dosya=' + encodeURIComponent(caseId) + '&belge=' + encodeURIComponent(documentId);
