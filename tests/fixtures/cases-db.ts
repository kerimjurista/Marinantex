export type CaseRow = { id: string; lawyer_id: string; status: string; updated_at: string; tags: string[] | null; title: string };
const daysAgo = (days: number) => new Date(Date.now() - days * 86400000).toISOString();

// Zincirdeki süzgeçleri gerçekten uygulayan küçük bir Supabase karşılığı.
export function casesDatabase(rows: CaseRow[]) {
  return {
    from: (table: string) => {
      let found = table === 'cases' ? [...rows] : [];
      let range: [number, number] | null = null;
      const keep = (test: (row: Record<string, unknown>) => boolean) => { found = found.filter((r) => test(r)); return query; };
      const query = {
        select: () => query, order: () => query, limit: () => query, is: () => query, not: () => query,
        or: () => keep((r) => !(r.tags as string[] | null)?.includes('__lex_trash__')),
        contains: (key: string, values: string[]) => keep((r) => values.every((v) => (r[key] as string[] | null)?.includes(v))),
        eq: (key: string, value: unknown) => keep((r) => r[key] === value),
        in: (key: string, values: unknown[]) => keep((r) => values.includes(r[key])),
        lt: (key: string, value: string) => keep((r) => String(r[key]) < value),
        gte: (key: string, value: string) => keep((r) => String(r[key]) >= value),
        range: (from: number, to: number) => { range = [from, to]; return query; },
        then: (done: (result: unknown) => unknown) => Promise.resolve({
          data: (range ? found.slice(range[0], range[1] + 1) : found).map((r) => ({ ...r, case_updates: [], office_tasks: [], case_clients: [] })),
          count: found.length, error: null,
        }).then(done),
      };
      return query;
    },
  };
}

export const caseFile = (id: string, status: string, days: number, extra: Partial<CaseRow> = {}): CaseRow =>
  ({ id, lawyer_id: 'u1', status, updated_at: daysAgo(days), tags: null, title: id, ...extra });
