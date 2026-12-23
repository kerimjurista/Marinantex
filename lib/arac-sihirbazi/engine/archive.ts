import JSZip from 'jszip';
import { PdfEngineError, type EngineContext } from './types';

export interface ArchiveEntry {
  name: string;
  bytes: Uint8Array;
}

/**
 * Dosyaları tek zip'te toplar. PDF zaten sıkıştırılmış olduğu için yeniden sıkıştırılmaz (STORE).
 * Akış parça parça üretilir; iptal gelince durdurulur.
 */
export function zipFiles(entries: readonly ArchiveEntry[], ctx: EngineContext): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const entry of entries) zip.file(entry.name, entry.bytes, { binary: true });
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let settled = false;
    const stream = zip.generateInternalStream({ type: 'uint8array', compression: 'STORE', streamFiles: false });
    stream
      .on('data', (chunk, meta) => {
        if (settled) return;
        if (ctx.signal.aborted) {
          settled = true;
          stream.pause();
          reject(new PdfEngineError('ABORTED'));
          return;
        }
        chunks.push(chunk);
        ctx.onProgress(meta.percent);
      })
      .on('error', (error) => {
        if (settled) return;
        settled = true;
        reject(error);
      })
      .on('end', () => {
        if (settled) return;
        settled = true;
        const output = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
        let offset = 0;
        for (const chunk of chunks) {
          output.set(chunk, offset);
          offset += chunk.byteLength;
        }
        resolve(output);
      })
      .resume();
  });
}
