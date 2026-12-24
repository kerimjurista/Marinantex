import { fileTypes } from '@/lib/dashboard/document-storage';
import { validateUdfArchive } from '@/apps/web/lib/editor/udf/validateUdf';

/** UDF'nin tanımlı bir MIME türü yok; tarayıcılar farklı değerler gönderir. İçeriği yüklenirken doğrulanır. */
export const UDF_TYPE = 'application/octet-stream';
export const BAD_UDF = 'Bu UDF dosyası bozuk veya UYAP yapısında değil. UDF Editörü’nde açıp yeniden indirin.';

export async function isUdf(file: Blob) {
  return (await validateUdfArchive(Buffer.from(await file.arrayBuffer()))).ok;
}

// External objects use opaque names, so inspect the first part before storing it.
export async function matchesType(blob: Blob, mime: string) {
  const header = Buffer.from(await blob.slice(0, 8).arrayBuffer()).toString('hex');
  if (mime === 'application/pdf') return header.startsWith('255044462d');
  if (mime === 'image/png') return header === '89504e470d0a1a0a';
  if (mime === 'image/jpeg') return header.startsWith('ffd8ff');
  return (mime === fileTypes.get('docx') || mime === fileTypes.get('xlsx') || mime === UDF_TYPE) && header.startsWith('504b0304');
}
