import { randomUUID } from 'node:crypto';

export type Row = Record<string, any>;
export const mock = ({ user: null as Row | null, role: 'lawyer' as string, tables: {} as Record<string, Row[]>, broken: {} as Record<string, string>, clock: 0, allowed: true, bureau: null as string | null });

/** Süresi dolmayan Pro üyelik. */
export const proFor = (...owners: string[]) => owners.map((owner) => ({ id: randomUUID(), owner, gift_until: '2099-01-01T00:00:00.000Z' }));

const DEFAULTS: Record<string, Row> = {
  lawyer_sites: { revision: 1, published: null },
  lawyer_site_team: { position: 0, card: null, card_id: null, photo: null, image: null, declined_at: null, slug: null, shown: null, shown_id: null, shown_photo: null, shown_image: null },
  lawyer_site_subscribers: { confirmed_at: null, left_at: null },
  pro_members: { plan: null, status: null, subscription: null, customer: null, paid_until: null, failed_order: null, cancelled_at: null, ended_at: null, gift_until: null },
  pro_checkouts: { result: null, settled_at: null },
  pro_payments: { invoiced_at: null },
  pro_refunds: { done_at: null, asked_at: '2026-01-01T00:00:00.000Z' },
  lawyer_site_mailings: { round: 0, busy_until: null, finished_at: null },
  lawyer_site_deliveries: { state: 'bekliyor' },
  lawyer_site_posts: { revision: 1, slug: null, live: null, live_date: null, live_revision: null },
};
/** Tabloları bellekte tutan küçük taklit: yalnız bu uçların kullandığı sorgular. */
export function from(name: string) {
  const tests: ((row: Row) => boolean)[] = [];
  let action = 'select', value: Row = {}, columns = '';
  const run = (): { data: any; error: any; count?: number } => {
    if (mock.broken[name]) return { data: null, error: { code: mock.broken[name] } };
    const table = (mock.tables[name] ??= []);
    if (action === 'upsert') {
      const key = name === 'lawyer_site_old_addresses' ? 'address' : 'owner';
      const row = table.find((item) => item[key] === value[key]);
      if (row) Object.assign(row, value);
      else table.push({ ...DEFAULTS[name], ...value });
      return { data: null, error: null };
    }
    if (action === 'insert') {
      if (Array.isArray(value)) {
        table.push(...value.map((item) => ({ ...DEFAULTS[name], ...item })));
        return { data: value, error: null };
      }
      if (name === 'lawyer_site_team' && table.some((row) => row.owner === value.owner && row.member === value.member)) return { data: null, error: { code: '23505' } };
      const unique = { pro_members: 'owner', pro_payments: 'order_ref', pro_refunds: 'subscription' }[name];
      if (unique && table.some((row) => row[unique] === value[unique])) return { data: null, error: { code: '23505' } };
      const same = name === 'lawyer_sites' ? 'owner' : 'id';
      if (table.some((row) => value[same] && row[same] === value[same])) return { data: null, error: { code: '23505' } };
      const row: Row = { id: randomUUID(), created_at: new Date(2026, 0, 1, 0, 0, mock.clock++).toISOString(), ...DEFAULTS[name], ...value };
      table.push(row);
      return { data: [row], error: null };
    }
    const hit = table.filter((row) => tests.every((test) => test(row)));
    if (action === 'update') hit.forEach((row) => Object.assign(row, value));
    if (action === 'delete') mock.tables[name] = table.filter((row) => !hit.includes(row));
    const json = columns.match(/^photo:(\w+)->>photo, scene/);
    return { data: json ? hit.map((row) => ({ photo: row[json[1]]?.photo, scene: row[json[1]]?.scene, extras: row[json[1]]?.extras })) : hit.map((row) => ({ ...row, ...(name === 'lawyer_sites' && { office: row.draft?.office }) })), error: null, count: hit.length };
  };
  const one = async () => { const { data, error } = run(); return { data: data?.[0] ?? null, error }; };
  const query: any = {
    select: (text = '') => ((columns = text), query),
    insert: (row: Row) => ((action = 'insert'), (value = structuredClone(row)), query),
    upsert: (row: Row) => ((action = 'upsert'), (value = structuredClone(row)), query),
    update: (row: Row) => ((action = 'update'), (value = structuredClone(row)), query),
    delete: () => ((action = 'delete'), query),
    eq: (key: string, wanted: unknown) => (tests.push((row) => row[key] === wanted), query),
    in: (key: string, wanted: unknown[]) => (tests.push((row) => wanted.includes(row[key])), query),
    is: (key: string, wanted: null) => (tests.push((row) => (row[key] ?? null) === wanted), query),
    lt: (key: string, wanted: string) => (tests.push((row) => row[key] != null && row[key] < wanted), query),
    not: (key: string) => (tests.push((row) => row[key] != null), query),
    limit: () => query,
    lte: (key: string, wanted: string) => (tests.push((row) => row[key] !== null && row[key] <= wanted), query),
    ilike: (key: string, wanted: string) => (tests.push((row) => String(row[key]).includes(wanted.replace(/%/g, ''))), query),
    order: (key: string, options?: { ascending?: boolean }) => {
      const result = { limit: () => result, then: (ok: any, no: any) => Promise.resolve(run()).then((r) => ({ ...r, data: r.data?.sort((a: Row, b: Row) => (a[key] < b[key] ? 1 : a[key] > b[key] ? -1 : 0) * (options?.ascending ? -1 : 1)) })).then(ok, no) };
      return result;
    },
    maybeSingle: one,
    single: one,
    then: (ok: any, no: any) => Promise.resolve(run()).then(ok, no),
  };
  return query;
}

/** Oturum açmış üyenin istemcisi; yalnız profil okunur. */
export const session = () => ({
  auth: { getUser: async () => ({ data: { user: mock.user }, error: null }) },
  from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { full_name: 'Ada Er', role: mock.role, bureau_id: mock.bureau }, error: null }) }) }) }),
});
