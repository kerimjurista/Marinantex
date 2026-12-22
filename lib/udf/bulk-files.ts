import { openZip } from '@/apps/web/lib/editor/udf/readZip';
import { isUdfFileName } from '@/apps/web/lib/editor/udf/downloadUdf';

/** Sunucudaki dava belgesi yüklemesinin kabul ettiği türler. */
const TYPES: Record<string, string> = {
  udf: '',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};
export const BULK_FILES = '.udf,.zip,.pdf,.docx,.xlsx,.jpg,.jpeg,.png';

export type BulkFile = { name: string; load: () => Promise<File>; problem?: string };

const typeOf = (name: string) => TYPES[name.split('.').pop()?.toLowerCase() ?? ''];

function describe(name: string, load: () => Promise<File>): BulkFile {
  if (typeOf(name) !== undefined) return { name, load };
  return { name, load, problem: 'Bu dosya türü davaya eklenemiyor.' };
}

async function unpack(file: File): Promise<BulkFile[]> {
  try {
    const zip = openZip(new Uint8Array(await file.arrayBuffer()));
    return zip.names
      .filter((path) => !path.endsWith('/') && !/(^|\/)(__MACOSX\/|\.)/.test(path))
      .map((path) =>
        describe(path, async () => {
          const data = await zip.read(path);
          if (!data) throw new Error('Dosya ZIP içinden çıkarılamadı.');
          return new File([new Uint8Array(data)], path);
        }),
      );
  } catch {
    return [{ name: file.name, load: async () => file, problem: 'ZIP dosyası açılamadı.' }];
  }
}

/** Seçilen dosyaları listeler; ZIP içindekileri tek tek çıkarır. Adlar klasörsüzdür ve listede benzersizdir. */
export async function listBulkFiles(files: File[]): Promise<BulkFile[]> {
  const listed: BulkFile[] = [];
  const used = new Set<string>();
  for (const file of files) {
    // macOS, UDF dosyasının adına ".zip" ekleyebilir; içerik aynıdır.
    const isUdf = isUdfFileName(file.name);
    const found =
      /\.zip$/i.test(file.name) && !isUdf
        ? await unpack(file)
        : [describe(isUdf ? file.name.replace(/\.zip$/i, '') : file.name, async () => file)];
    for (const { name: path, load, problem } of found) {
      const folders = path.split('/').filter(Boolean);
      let name = folders.pop() ?? path;
      while (used.has(name) && folders.length) name = `${folders.pop()} - ${name}`;
      for (let copy = 2; used.has(name); copy += 1) name = name.replace(/( \(\d+\))?(\.[^.]*)?$/, ` (${copy})$2`);
      used.add(name);
      listed.push({ name, problem, load: async () => new File([await load()], name, { type: typeOf(name) ?? '' }) });
    }
  }
  return listed;
}
