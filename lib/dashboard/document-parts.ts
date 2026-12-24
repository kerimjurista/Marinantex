export const DOCUMENT_BUCKET = 'case-documents-private-v1';
export const MAX_FILE = 10 * 1024 * 1024;
export const MAX_PDF = 5 * 1024 * 1024;
export const uploadLimit = (extension: string) => extension.toLowerCase() === 'pdf' ? MAX_PDF : MAX_FILE;
// Keep each request below the serverless request body limit.
export const PART_BYTES = 4 * 1024 * 1024;

export async function uploadDocumentParts(caseId: string, documentId: string, blob: Blob) {
  for (let offset = 0; offset < blob.size; offset += PART_BYTES) {
    const query = new URLSearchParams({ caseId, documentId, part: String(offset / PART_BYTES) });
    const response = await fetch('/api/dashboard/cases/documents?' + query, {
      method: 'PUT', body: blob.slice(offset, offset + PART_BYTES, 'application/octet-stream'),
    });
    if (!response.ok) return false;
  }
  return true;
}
