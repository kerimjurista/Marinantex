import { randomBytes } from 'node:crypto';
import { Resolver } from 'node:dns/promises';
import { createAdminClient } from '@/utils/supabase/admin';
import { ownDomain, type DomainRecord, type DomainState } from './domain';

/** Barındırma hizmetindeki (Vercel) alan adı kaydı. Anahtar tanımlı değilse adres bağlama hiçbir yerde açılmaz. */
const settings = () => {
  const key = process.env.SITE_DOMAIN_KEY?.trim();
  const project = process.env.SITE_DOMAIN_PROJECT?.trim() || process.env.VERCEL_PROJECT_ID?.trim();
  return key && project ? { key, project, team: process.env.SITE_DOMAIN_TEAM?.trim() ?? '', api: process.env.SITE_DOMAIN_API?.trim() || 'https://api.vercel.com' } : null;
};
export const domainsOpen = () => settings() !== null;

type Reply = { status: number; body: Record<string, unknown> };
/** 5xx, 401, 403 ve 429 geçici veya ayarla ilgilidir: hiçbir durum değiştirilmesin diye hata olarak döner. */
async function call(method: string, path: string, body?: object): Promise<Reply> {
  const service = settings();
  if (!service) throw new Error('site_domain_closed');
  const url = new URL(service.api + path.replace('{project}', encodeURIComponent(service.project)));
  if (service.team) url.searchParams.set('teamId', service.team);
  const response = await fetch(url, {
    method, cache: 'no-store', signal: AbortSignal.timeout(10_000),
    headers: { Authorization: `Bearer ${service.key}`, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body),
  });
  const data = ((await response.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  if (response.status >= 500 || [401, 403, 429].includes(response.status)) {
    console.error('site_domain_failed', method, response.status, (data.error as { code?: string } | undefined)?.code);
    throw new Error('site_domain_failed');
  }
  return { status: response.status, body: data };
}
const base = '/v9/projects/{project}/domains/';

/** Ekler; zaten bu projedeyse olduğu gibi kalır. Eklenemiyorsa false. */
async function register(name: string, redirect?: string): Promise<boolean> {
  const made = await call('POST', '/v10/projects/{project}/domains', { name, ...(redirect && { redirect, redirectStatusCode: 308 }) });
  if (made.status < 300) return true;
  console.error('site_domain_refused', made.status, (made.body.error as { code?: string } | undefined)?.code);
  return (await call('GET', base + name)).status === 200;
}
export async function registerDomain(name: string) {
  // www'li hâl isteğe bağlıdır; eklenemezse asıl adres yine bağlanır.
  return (await register(name)) && (await register('www.' + name, name), true);
}
async function unregister(name: string) {
  if (!ownDomain(name)) return;
  for (const host of ['www.' + name, name]) {
    const { status } = await call('DELETE', base + host);
    if (status >= 300 && status !== 404) throw new Error('site_domain_failed');
  }
}

type Hosted = { known: boolean; ok: boolean; proofs: { full: string; value: string }[]; ip: string; cname: string };
async function hosted(name: string): Promise<Hosted> {
  let found = await call('GET', base + name);
  if (found.status === 200 && found.body.verified === false) {
    const again = await call('POST', `${base}${name}/verify`);
    if (again.status === 200) found = again;
  }
  const config = await call('GET', `/v6/domains/${name}/config`);
  const best = (key: string) => {
    const value = (config.body[key] as { rank: number; value: string | string[] }[] | undefined)?.slice().sort((a, b) => a.rank - b.rank)[0]?.value;
    return String((Array.isArray(value) ? value[0] : value) ?? '').replace(/\.$/, '');
  };
  const verified = found.status === 200 && found.body.verified !== false;
  return {
    known: found.status === 200, ok: verified && config.status === 200 && config.body.misconfigured === false,
    // Alan adı başka bir Vercel hesabında da kullanılıyorsa hizmet ek bir kayıt ister.
    proofs: verified ? [] : ((found.body.verification ?? []) as { type: string; domain: string; value: string }[]).filter(({ type }) => type === 'TXT').map(({ domain, value }) => ({ full: domain, value })),
    ip: best('recommendedIPv4'), cname: best('recommendedCNAME'),
  };
}

/** Yalnız kayıt okunur, avukatın verdiği adrese bağlanılmaz. Kayıt yoksa boş liste. */
async function lookup(name: string, type: 'A' | 'AAAA' | 'CNAME' | 'TXT'): Promise<string[]> {
  const resolver = new Resolver({ timeout: 2_000, tries: 2 });
  if (process.env.SITE_DOMAIN_DNS) resolver.setServers([process.env.SITE_DOMAIN_DNS]);
  try {
    const found = await resolver.resolve(name, type);
    return (found as (string | string[])[]).map((value) => (Array.isArray(value) ? value.join('') : value).replace(/\.$/, ''));
  } catch {
    return [];
  }
}

type Row = { id: string; owner: string | null; name: string; token: string; proved_at: string | null; live: boolean; live_at: string | null; checked_at: string | null };
const COLUMNS = 'id, owner, name, token, proved_at, live, live_at, checked_at';
const table = () => createAdminClient().from('lawyer_site_domains');
const PROOF = '_lexlieu';
const proof = (token: string) => 'lexlieu=' + token;

export async function domainRow(owner: string): Promise<Row | null> {
  const { data, error } = await table().select(COLUMNS).eq('owner', owner).maybeSingle();
  if (error) throw error;
  return data as Row | null;
}

/** Adresin durumunu yeniden okur ve kaydeder. Hizmete ulaşılamazsa hata verir, kayıtlı durum değişmez. */
export async function checkDomain(row: Row): Promise<NonNullable<DomainState['domain']>> {
  const www = 'www.' + row.name;
  let [main, side] = await Promise.all([hosted(row.name), hosted(www)]);
  if (!main.known || !side.known) {
    // Kayıt hizmette silinmişse yeniden eklenir.
    await registerDomain(row.name);
    [main, side] = await Promise.all([hosted(row.name), hosted(www)]);
  }
  if ((!main.ok && !main.ip) || (!side.ok && !side.cname)) throw new Error('site_domain_failed');
  const proofs = [...main.proofs, ...side.proofs];
  const [codes, a, aaaa, alias, ...extra] = await Promise.all([
    lookup(`${PROOF}.${row.name}`, 'TXT'), lookup(row.name, 'A'), lookup(row.name, 'AAAA'), lookup(www, 'CNAME'), ...proofs.map(({ full }) => lookup(full, 'TXT')),
  ]);
  const seen = codes.includes(proof(row.token));
  let proved = Boolean(row.proved_at);
  if (!proved && seen) {
    // Ad el değiştirmişse eski hesabın kodu artık adreste durmaz; o hesap adresi bırakır.
    const others = await table().select(COLUMNS).eq('name', row.name);
    if (others.error) throw others.error;
    const holder = (others.data as Row[]).find((other) => other.id !== row.id && other.proved_at);
    if (!holder?.owner || !codes.includes(proof(holder.token))) {
      if (holder) {
        const freed = await table().update({ proved_at: null, live: false }).eq('id', holder.id);
        if (freed.error) throw freed.error;
      }
      const done = await table().update({ proved_at: new Date().toISOString() }).eq('id', row.id).eq('owner', row.owner ?? '');
      if (done.error && done.error.code !== '23505') throw done.error;
      proved = !done.error;
    }
  }
  const live = proved && main.ok;
  const now = new Date().toISOString();
  const saved = await table().update({ live, checked_at: now, ...(live && !row.live_at && { live_at: now }) }).eq('id', row.id);
  if (saved.error) throw saved.error;
  const short = (full: string) => full.slice(0, -row.name.length - 1);
  const records: DomainRecord[] = [
    { type: 'A', host: '@', full: row.name, value: main.ip, ok: main.ok, wrong: main.ok ? [] : [...a.filter((ip) => ip !== main.ip).map((ip) => `A ${ip}`), ...aaaa.map((ip) => `AAAA ${ip}`)] },
    { type: 'CNAME', host: 'www', full: www, value: side.cname, ok: side.ok, wrong: side.ok ? [] : alias.filter((name) => name !== side.cname).map((name) => `CNAME ${name}`) },
    { type: 'TXT', host: PROOF, full: `${PROOF}.${row.name}`, value: proof(row.token), ok: proved, wrong: [] },
    ...proofs.map(({ full, value }, at): DomainRecord => ({ type: 'TXT', host: short(full), full, value, ok: extra[at].includes(value), wrong: [] })),
  ];
  return { name: row.name, proved, live, was: Boolean(row.live_at) || live, www: side.ok, records };
}

export async function claimDomain(owner: string, name: string): Promise<Row | 'refused'> {
  if (!(await registerDomain(name))) return 'refused';
  const { data, error } = await table().insert({ owner, name, token: randomBytes(16).toString('hex') }).select(COLUMNS).single();
  if (error) throw error;
  return data as Row;
}

/** Hizmetteki kaydı siler. Aynı adı kullanan başka hesap varsa kayıt onun için kalır. */
async function drop(row: Pick<Row, 'id' | 'name'>) {
  const same = await table().select('id, owner').eq('name', row.name);
  if (same.error) throw same.error;
  if (!(same.data as Row[]).some((other) => other.id !== row.id && other.owner)) await unregister(row.name);
  const { error } = await table().delete().eq('id', row.id).is('owner', null);
  if (error) throw error;
}
/** Site o anda bu adresten çekilir. Hizmetteki kayıt şimdi silinemezse günlük iş yeniden dener. */
export async function releaseDomain(owner: string) {
  const { data, error } = await table().update({ owner: null, proved_at: null, live: false }).eq('owner', owner).select('id, name');
  if (error) throw error;
  for (const row of data as Row[]) await drop(row).catch(() => {});
}

/** Günlük bakım: ayarı bozulan adres lexlieu.com adresine döner, düzelen yeniden açılır, bırakılan kayıtlar silinir. */
export async function domainUpkeep(until: number): Promise<boolean> {
  if (!domainsOpen()) return true;
  const { data, error } = await table().select(COLUMNS).order('checked_at', { ascending: true });
  if (error) return ['42P01', 'PGRST205'].includes(error.code);
  let ok = true;
  // Hiç denetlenmemiş ve en uzun süredir bakılmamış olan önce gelir; süre yetmezse kalan ertesi güne kalır.
  const rows = (data as Row[]).sort((a, b) => (a.checked_at ?? '').localeCompare(b.checked_at ?? ''));
  for (const row of rows) {
    if (Date.now() > until) break;
    await (row.owner ? checkDomain(row) : drop(row)).catch(() => { ok = false; });
  }
  return ok;
}
