import { pagePixels } from '@/lib/arac-sihirbazi/engine/raster-plan';
import { LIMITS } from '@/lib/arac-sihirbazi/engine/limits';
import type { CompressLevel } from '@/lib/arac-sihirbazi/engine/compress-levels';
import type { createEngineClient } from '@/lib/arac-sihirbazi/worker/client';

export const PDF_TARGET = 2 * 1024 * 1024;
export const PDF_SELECTION = LIMITS.maxFileBytes;
export function pdfSize(bytes: number) {
  if (bytes < 1024) return bytes + ' bayt';
  const mb = bytes >= 1048576;
  return (bytes / (mb ? 1048576 : 1024)).toLocaleString('tr-TR', { maximumFractionDigits: 2 }) + (mb ? ' MB' : ' KB');
}
export const isPdf = (file: File) => /\.pdf$/i.test(file.name);
export type PdfEngine = ReturnType<typeof createEngineClient>;
export type Candidate = { file: File; raster: boolean; pages: number };
export type Result = { message: string; candidate?: Candidate };

export async function optimizeUpload(file: File, limit: number, engine: PdfEngine, signal: AbortSignal,
  progress: (text: string) => void): Promise<Result> {
  if (file.size > PDF_SELECTION) return { message: 'En fazla 100 MB PDF seçebilirsiniz.' };
  const input = new Uint8Array(await file.arrayBuffer());
  const info = await engine.call('inspect', input, {}, { signal });
  if (info.hasSignature || info.encrypted) {
    const reason = info.hasSignature ? 'İmza veya imza alanı algılandı.' : 'PDF parola korumalı.';
    return { message: reason + ' Belge değiştirilemez.' + (file.size > limit
      ? ' Aslı ' + pdfSize(limit) + ' sınırını aştığı için yüklenemez.' : '') };
  }
  const stages: [CompressLevel, string, (200 | 135 | 125)?, boolean?][] = [
    ['hafif', 'Metin ve görseller korunuyor'],
    ['orta', 'Dengeli görüntü kalitesi deneniyor'],
    ['orta', 'İnce yazılar için 135 DPI deneniyor', 135],
    ['orta', 'İnce yazılar için 125 DPI deneniyor', 125, true],
    ['orta', '125 DPI korunarak dosya küçültülüyor', 125],
    ['agresif', 'Daha küçük bir kopya hazırlanıyor'],
  ];
  // Sayfa başına yeterli alan varsa küçük yazıları daha yüksek çözünürlükte tut.
  if (info.pageCount && limit / info.pageCount >= 256 * 1024 &&
      info.pageSizes?.length === info.pageCount && info.pageSizes.every(page => pagePixels(page, 200) <= 8_000_000)) {
    stages.splice(1, 0, ['orta', 'İnce yazılar için 200 DPI deneniyor', 200]);
  }
  let candidate: Candidate | undefined;
  for (const [level, label, uploadDpi, fineText] of stages) {
    // Görüntüye dönüştürme yalnızca asıl PDF ve kayıpsız kopya sığmazsa denenir.
    if (level !== 'hafif' && file.size <= limit) break;
    signal.throwIfAborted();
    progress(label);
    const output = await engine.call('compressPdf', input, { level, uploadDpi, fineText, preserveMetadata: true }, {
      signal, onProgress: percent => progress(label + ' · %' + percent),
    });
    const size = output.bytes.byteLength;
    if (!size || size >= file.size || size > limit || output.pageCount !== info.pageCount) continue;
    const check = await engine.call('inspect', output.bytes, {}, { signal });
    if (!check.pageCount || check.pageCount !== info.pageCount || check.encrypted || check.hasSignature) continue;
    const copy = new File([new Uint8Array(output.bytes)], file.name, { type: 'application/pdf' });
    candidate = { file: copy, pages: check.pageCount, raster: level !== 'hafif' };
    break;
  }
  if (!candidate) return { message: file.size <= limit ? 'Daha küçük bir kopya elde edilemedi.' :
    'PDF ' + pdfSize(limit) + ' sınırına indirilemedi. Sayfaları bölüp ayrı belgeler olarak deneyin.' };
  const saved = (Math.floor(1000 * (1 - candidate.file.size / file.size)) / 10).toLocaleString('tr-TR', {maximumFractionDigits: 1});
  return { candidate, message: pdfSize(file.size) + ' → ' + pdfSize(candidate.file.size) + ' · %' + saved + ' tasarruf' };
}
