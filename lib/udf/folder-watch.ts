/** Tarayıcının klasör izninden kullandığımız kısım. */
export type WatchedFolder = {
  name: string;
  values: () => AsyncIterable<{ kind: 'file' | 'directory'; name: string; getFile?: () => Promise<File> }>;
};

/** Tarayıcıların indirme bitmeden kullandığı geçici adlar ve gizli dosyalar. */
const UNFINISHED = /^(\.|~\$)|\.(crdownload|download|part|partial|tmp)$/i;

const keyOf = (file: File) => `${file.name}|${file.size}|${file.lastModified}`;

async function readFolder(folder: WatchedFolder): Promise<Map<string, File>> {
  const files = new Map<string, File>();
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file' || !entry.getFile || UNFINISHED.test(entry.name)) continue;
    try {
      const file = await entry.getFile();
      if (file.size > 0) files.set(keyOf(file), file);
    } catch (cause) {
      // Listelendikten sonra silinen ya da adı değişen dosya atlanır; izin hatası yukarı iletilir.
      if (!(cause instanceof DOMException && cause.name === 'NotFoundError')) throw cause;
    }
  }
  return files;
}

/**
 * Klasöre sonradan gelen dosyaları bulur. Başlangıçta klasörde olanlar hiç döndürülmez.
 * Dosya, art arda iki okumada aynı kalınca, yani indirme bitince bir kez döndürülür.
 */
export async function watchFolder(folder: WatchedFolder): Promise<() => Promise<File[]>> {
  const handled = new Set((await readFolder(folder)).keys());
  let previous = new Set<string>();
  return async () => {
    const files = await readFolder(folder);
    const ready: File[] = [];
    for (const [key, file] of files) {
      if (handled.has(key) || !previous.has(key)) continue;
      handled.add(key);
      ready.push(file);
    }
    previous = new Set(files.keys());
    return ready.sort((a, b) => a.lastModified - b.lastModified);
  };
}
