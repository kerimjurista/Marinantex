export type PageResult = { data: unknown[] | null; error: unknown };

/** Veritabanı tek istekte en çok 1000 satır verir; kalan kayıtlar sessizce kaybolmasın diye sayfa sayfa okunur. */
export async function readAllRows(page: (from: number, to: number) => PromiseLike<PageResult>) {
  const size = 1000;
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) return { rows, error };
    rows.push(...((data ?? []) as Record<string, unknown>[]));
    if ((data?.length ?? 0) < size) return { rows, error: null };
  }
}

/** Dosya kimlikleri adrese yazılır; çok dosyalı büroda adres sınırı aşılmasın diye bölünür. */
export async function readCaseRows(caseIds: string[], page: (ids: string[], from: number, to: number) => PromiseLike<PageResult>) {
  const groups: string[][] = [];
  for (let index = 0; index < caseIds.length; index += 200) groups.push(caseIds.slice(index, index + 200));
  const results = await Promise.all(groups.map((ids) => readAllRows((from, to) => page(ids, from, to))));
  return { rows: results.flatMap((result) => result.rows), error: results.find((result) => result.error)?.error ?? null };
}
