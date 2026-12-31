import { PART_BYTES } from '@/lib/dashboard/document-parts';

// Eski sohbetler en fazla 10 MiB tutabiliyordu.
const legacyLimit = 10 * 1024 * 1024;

export async function fetchSavedPdf(url: string, thread: string, docId: string) {
  async function read(part: number, total?: number) {
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 35000);
      try {
        const response = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'pdf', thread, docId, part }),
          signal: controller.signal, cache: 'no-store',
        });
        if (!response.ok) {
          if (response.status >= 500 || response.status === 408) throw Error();
          break;
        }
        const size = Number(response.headers.get('X-Pdf-Size'));
        if (!Number.isSafeInteger(size) || size < 5 || size > legacyLimit ||
          (total !== undefined && total !== size) ||
          response.headers.get('X-Pdf-Part') !== String(part) ||
          response.headers.get('content-type') !== 'application/octet-stream') break;
        const blob = await response.blob();
        if (blob.size !== Math.min(PART_BYTES, size - part * PART_BYTES)) throw Error();
        if (part === 0 && await blob.slice(0, 5).text() !== '%PDF-') break;
        return { blob, size };
      } catch (error) {
        if (attempt) throw error;
      } finally {
        clearTimeout(timeout);
      }
    }
    throw Error('PDF parçası doğrulanamadı.');
  }

  const first = await read(0);
  const rest = await Promise.all(Array.from({length: Math.ceil(first.size / PART_BYTES) - 1},
    (_, index) => read(index + 1, first.size)));
  return new Blob([first.blob, ...rest.map(part => part.blob)], { type: 'application/pdf' });
}
