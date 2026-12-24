/** `case_documents.metadata` içinde saklanır; alan yoksa belge bu ayardan önce yüklenmiştir ve müvekkile açık kalır. */
export const HIDDEN_FROM_CLIENT = '{"clientVisible":false}';

/** Müvekkilin gönderebileceği en büyük belge; tek istekte sunucuya sığan boyut. */
export const PORTAL_MAX_FILE = 4 * 1024 * 1024;

/** Müvekkilin gönderdiği belgeyi dosyadaki öteki müvekkiller görmez. */
export function isSentByOther(row: { uploaded_by?: unknown; metadata?: unknown }, userId: string): boolean {
  return (row.metadata as { fromClient?: unknown } | null)?.fromClient === true && row.uploaded_by !== userId;
}

export function isVisibleToClient(metadata: unknown): boolean {
  return (metadata as { clientVisible?: unknown } | null)?.clientVisible !== false;
}

/** Türkçe dosya adını her tarayıcıda doğru indirten başlık. */
export function attachmentHeader(fileName: string): string {
  const encoded = encodeURIComponent(fileName);
  const extended = encoded.replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${encoded}"; filename*=UTF-8''${extended}`;
}
