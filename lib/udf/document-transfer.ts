import type { JSONContent } from '@tiptap/react';
import { answerSections } from '@/lib/hukuk-ai/review';

/** UDF editörü ile Noblerai arasında geçen metin. */
export type DocumentTransfer = {
  id: string;
  title: string;
  text: string;
  /** Biçimli hâli; varsa düz metnin yerine açılır. */
  content?: JSONContent;
  /** Belgenin ait olduğu dosya; "Davaya kaydet" bunu seçili getirir. */
  caseId?: string;
  /** Kullanıcının kendi belgesi; yanıt uyarısı gösterilmez. */
  plain?: boolean;
};

const STORAGE_KEY = 'lex.transfer.document';
// "belge" adını dosyadan Noblerai’ye geçiş kullanır.
const QUERY = 'aktarim';

export function readDocumentTransfer(raw: string | null, id: string | null): DocumentTransfer | null {
  try {
    const item = JSON.parse(raw || 'null');
    return item && id && item.id === id && typeof item.title === 'string' && typeof item.text === 'string' && item.text.trim() ? item : null;
  } catch {
    return null;
  }
}

/**
 * Metni yeni sekmede açılan sayfaya verir. Metin yalnız sekme oturumunda (sessionStorage) taşınır;
 * adrese yazılmaz, sunucuya gönderilmez. Tarayıcı yeni sekmeyi engellerse `false` döner.
 */
export function openWithDocument(path: '/tools/hukuk-ai' | '/tools/udf', title: string, text: string, extra: Pick<DocumentTransfer, 'content' | 'caseId' | 'plain'> = {}): boolean {
  const id = crypto.randomUUID();
  sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...extra, id, title, text } satisfies DocumentTransfer));
  const tab = window.open(`${path}?${QUERY}=${id}`, '_blank');
  // Yeni sekme oturum kaydının kopyasını alır; hemen silinirse aktarım boşa düşer.
  window.setTimeout(() => {
    if (readDocumentTransfer(sessionStorage.getItem(STORAGE_KEY), id)) sessionStorage.removeItem(STORAGE_KEY);
  }, 15000);
  if (tab) tab.opener = null;
  return Boolean(tab);
}

/** Sayfaya verilen metni bir kez okur ve siler. `undefined`: aktarım yok, `null`: aktarım kaybolmuş. */
export function takeDocument(): DocumentTransfer | null | undefined {
  const url = new URL(window.location.href);
  const id = url.searchParams.get(QUERY);
  if (!id) return undefined;
  url.searchParams.delete(QUERY);
  window.history.replaceState(window.history.state, '', url);
  try {
    const item = readDocumentTransfer(sessionStorage.getItem(STORAGE_KEY), id);
    sessionStorage.removeItem(STORAGE_KEY);
    return item;
  } catch {
    return null;
  }
}

/** Noblerai yanıtının düz metnini editör belgesine çevirir; bölüm başlıkları kalın yazılır. */
export function answerToDocument(text: string): JSONContent {
  const headings: readonly string[] = answerSections;
  return {
    type: 'doc',
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      attrs: { textAlign: 'justify' },
      ...(line.trim() ? { content: [{ type: 'text', text: line, ...(headings.includes(line.trim()) ? { marks: [{ type: 'bold' }] } : {}) }] } : {}),
    })),
  };
}
