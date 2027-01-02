import { isProOrFree } from '@/lib/pro.server';
import { randomUUID } from 'node:crypto';
import { failure, otherAccount, profileOwner, reply, storageMissing } from '@/lib/personalization/access.server';
import { betaRefusal } from '@/lib/site/beta.server';
import { PHOTO_ID, readDraft } from '@/lib/site/draft';
import { postSlug } from '@/lib/site/post';
import { profileSource } from '@/lib/site/store.server';
import { cardName, cardProblems, MAX_TEAM, newCard, readCard, teamCardSchema, type Person, type TeamData, type TeamInvite, type TeamRow } from '@/lib/site/team';

export const dynamic = 'force-dynamic';

type Owner = Extract<Awaited<ReturnType<typeof profileOwner>>, { ok: true }>;
type Saved = { id: string; owner: string; member: string; position: number; card: unknown; card_id: string | null; photo: string | null; declined_at: string | null; slug: string | null; shown: unknown; shown_id: string | null; shown_photo: string | null };
const COLUMNS = 'id, owner, member, position, card, card_id, photo, declined_at, slug, shown, shown_id, shown_photo';
const picture = (id: string | null | undefined) => (id ? `/api/site/team/photo?id=${id}` : null);

/** Asistan kendi kartını yazabilir, ama site açamaz ve ekip kuramaz. */
async function guard(request: Request): Promise<{ owner: Owner; refuse?: undefined } | { refuse: Response; owner?: undefined }> {
  const owner = await profileOwner();
  if (!owner.ok) return { refuse: reply({ error: 'Oturum doğrulanamadı.' }, owner.status) };
  if (owner.role === 'client') return { refuse: reply({ error: 'Bu ekran büro üyeleri içindir.' }, 403) };
  const refuse = otherAccount(request, owner.id) ?? (await betaRefusal(owner.id));
  return refuse ? { refuse } : { owner };
}
type Mate = { id: string; full_name: string | null };
async function mates({ db, bureau }: Owner): Promise<Mate[]> {
  if (!bureau) return [];
  const { data, error } = await db.from('profiles').select('id, full_name, role').eq('bureau_id', bureau).in('role', ['lawyer', 'assistant']);
  if (error) throw error;
  return data as Mate[];
}

async function team(owner: Owner): Promise<TeamData> {
  const { db, id } = owner;
  const manages = owner.role !== 'assistant';
  const [source, own, office, mine, invited] = await Promise.all([
    profileSource(owner),
    manages ? db.from('lawyer_sites').select('draft').eq('owner', id).maybeSingle() : null,
    manages ? mates(owner) : [],
    manages ? db.from('lawyer_site_team').select(COLUMNS).eq('owner', id).order('position', { ascending: true }) : { data: [], error: null },
    db.from('lawyer_site_team').select(COLUMNS).eq('member', id),
  ]);
  if (mine.error ?? invited.error) throw mine.error ?? invited.error;
  const draft = readDraft(own?.data?.draft);
  const start = newCard(source, manages);
  const saved = mine.data as Saved[];
  const others = (invited.data as Saved[]).filter((row) => row.owner !== id);
  const sites = others.length ? await db.from('lawyer_sites').select('owner, office:draft->>office').in('owner', others.map((row) => row.owner)) : { data: [], error: null };
  if (sites.error) throw sites.error;
  const names = new Map((sites.data as unknown as { owner: string; office: string | null }[]).map((row) => [row.owner, row.office]));
  const inside = new Map(office.map((mate) => [mate.id, mate.full_name ?? '']));
  if (manages) inside.set(id, inside.get(id) || owner.name);
  const known = new Set(saved.map((row) => row.member));
  const row = (item: Saved): TeamRow => {
    const card = readCard(item.card);
    return {
      member: item.member, name: inside.get(item.member) || card?.name || 'Ayrılan üye', self: item.member === id, inOffice: inside.has(item.member), invited: true, declined: Boolean(item.declined_at),
      card, cardId: item.card_id, photo: card?.photo ? picture(item.photo) : null, shown: Boolean(item.shown), changed: Boolean(item.shown) && item.shown_id !== item.card_id,
    };
  };
  const visible = saved.filter((item) => item.shown && inside.has(item.member));
  return {
    office: Boolean(owner.bureau) && manages, pro: manages ? await isProOrFree(id) : true, me: id, mail: owner.email ?? '',
    rows: [
      ...saved.map(row),
      ...[...inside].filter(([member]) => !known.has(member)).map(([member, name]): TeamRow => ({ member, name: name || 'Adsız üye', self: member === id, inOffice: true, invited: false, declined: false, card: null, cardId: null, photo: null, shown: false, changed: false })),
    ],
    people: visible.flatMap((item): Person[] => { const card = readCard(item.shown); return card && item.slug ? [{ slug: item.slug, card, photo: card.photo ? picture(item.shown_photo) : null }] : []; }),
    ownerCard: visible.some((item) => item.member === id),
    invites: others.map((item): TeamInvite => { const card = readCard(item.card); return { site: item.owner, office: names.get(item.owner) || 'Büronuz', card, photo: picture(item.photo), shown: Boolean(item.shown) }; }),
    // Avukat sitesinde yazdıklarını kartına bir daha yazmaz.
    start: draft ? { ...start, name: draft.name.trim() || start.name, title: draft.title, bar: draft.bar, registry: draft.registry, start: draft.start, school: draft.school, languages: draft.languages } : start,
  };
}
const answer = async (owner: Owner) => reply(await team(owner));

export async function GET(request: Request) {
  try {
    const { owner, refuse } = await guard(request);
    if (refuse) return refuse;
    return await answer(owner);
  } catch (error) {
    if (storageMissing(error as { code?: string })) return reply({ error: 'Hesapta saklama henüz açık değil.', code: 'STORAGE_OFF' }, 503);
    return reply({ error: 'Ekip alınamadı.' }, 503);
  }
}

/** Üyenin kendi kartı. Kaydetmek, bilgilerin o büronun sitesinde görünmesini onaylamaktır. */
export async function PUT(request: Request) {
  try {
    const { owner, refuse } = await guard(request);
    if (refuse) return refuse;
    const { db, id } = owner;
    const input = await request.text();
    if (input.length > 20_000) return reply({ error: 'Yazılanlar çok uzun.' }, 413);
    let body: { site?: unknown; card?: unknown } | null = null;
    try {
      body = JSON.parse(input);
    } catch {
      return reply({ error: 'Bilgiler okunamadı.' }, 400);
    }
    const site = String(body?.site);
    const card = teamCardSchema.safeParse(body?.card);
    if (!PHOTO_ID.test(site) || !card.success) return reply({ error: 'Bilgiler geçersiz.' }, 400);
    const problem = cardProblems(card.data)[0];
    if (problem) return reply({ error: problem.text }, 400);
    // Avukat kendi sitesine kendi kartını davet beklemeden ekler.
    if (site === id && owner.role !== 'assistant') {
      const own = await db.from('lawyer_site_team').select('id').eq('owner', id).eq('member', id).maybeSingle();
      if (own.error) return failure(own.error, 'Bilgiler kaydedilemedi.');
      if (!own.data) {
        const made = await db.from('lawyer_site_team').insert({ owner: id, member: id, position: -1 });
        if (made.error && made.error.code !== '23505') return failure(made.error, 'Bilgiler kaydedilemedi.');
      }
    }
    const row = await db.from('lawyer_site_team').select('id, photo').eq('owner', site).eq('member', id).maybeSingle();
    if (row.error) return failure(row.error, 'Bilgiler kaydedilemedi.');
    if (!row.data) return reply({ error: 'Bu davet geri çekilmiş.' }, 404);
    const photo = card.data.photo && Boolean(row.data.photo);
    const { error } = await db.from('lawyer_site_team')
      .update({ card: { ...card.data, photo }, card_id: randomUUID(), declined_at: null, ...(photo ? {} : { photo: null, image: null }) })
      .eq('id', row.data.id);
    return error ? failure(error, 'Bilgiler kaydedilemedi.') : await answer(owner);
  } catch {
    return reply({ error: 'Bilgiler kaydedilemedi.' }, 503);
  }
}

export async function POST(request: Request) {
  try {
    const { owner, refuse } = await guard(request);
    if (refuse) return refuse;
    const { db, id } = owner;
    const body = (await request.json().catch(() => null)) as { action?: unknown; member?: unknown; site?: unknown; cardId?: unknown; members?: unknown } | null;
    const table = () => db.from('lawyer_site_team');
    const failed = (error: { code?: string }) => failure(error, 'İşlem yapılamadı.');

    if (body?.action === 'decline') {
      // Üye onayını dilediği an, bürodan ayrılmış olsa da geri çeker; bilgileri siteden aynı anda kalkar.
      const site = String(body.site);
      if (!PHOTO_ID.test(site)) return reply({ error: 'Davet bulunamadı.' }, 400);
      const { error } = await table()
        .update({ card: null, card_id: null, photo: null, image: null, shown: null, shown_id: null, shown_photo: null, shown_image: null, declined_at: new Date().toISOString() })
        .eq('owner', site).eq('member', id);
      return error ? failed(error) : await answer(owner);
    }

    if (owner.role === 'assistant') return reply({ error: 'Ekibi site sahibi avukat düzenler.' }, 403);
    if (body?.action === 'order') {
      const members = Array.isArray(body.members) ? body.members.filter((member): member is string => typeof member === 'string' && PHOTO_ID.test(member)).slice(0, MAX_TEAM + 1) : [];
      const done = await Promise.all(members.map((member, position) => table().update({ position }).eq('owner', id).eq('member', member)));
      const error = done.find((result) => result.error)?.error;
      return error ? failed(error) : await answer(owner);
    }
    const member = String(body?.member);
    if (!PHOTO_ID.test(member)) return reply({ error: 'Üye bulunamadı.' }, 400);
    if (body?.action === 'remove') {
      const { error } = await table().delete().eq('owner', id).eq('member', member);
      return error ? failed(error) : await answer(owner);
    }
    if (member !== id && !(await mates(owner)).some((mate) => mate.id === member)) return reply({ error: 'Bu kişi artık büronuzda değil.' }, 403);
    const all = await table().select('member, position, slug').eq('owner', id);
    if (all.error) return failed(all.error);
    const rows = all.data as { member: string; position: number; slug: string | null }[];
    if (body?.action === 'invite') {
      const site = await db.from('lawyer_sites').select('owner').eq('owner', id).maybeSingle();
      if (site.error) return failed(site.error);
      if (!site.data) return reply({ error: 'Önce Site bölümünde büronuzun bilgilerini kaydedin.' }, 409);
      if (rows.length >= MAX_TEAM) return reply({ error: `Ekibe en çok ${MAX_TEAM} kişi eklenebilir.` }, 409);
      // Daha önce reddeden üye yeniden davet edilebilir; eski bilgileri geri gelmez.
      const known = rows.some((row) => row.member === member);
      const { error } = known
        ? await table().update({ declined_at: null }).eq('owner', id).eq('member', member)
        : await table().insert({ owner: id, member, position: Math.max(-1, ...rows.map((row) => row.position)) + 1 });
      return error && error.code !== '23505' ? failed(error) : await answer(owner);
    }
    if (body?.action === 'show') {
      const row = await table().select('card, card_id, photo, image, slug').eq('owner', id).eq('member', member).maybeSingle();
      if (row.error) return failed(row.error);
      const card = readCard(row.data?.card);
      if (!row.data || !card) return reply({ error: 'Üye bilgilerini henüz onaylamadı.' }, 409);
      if (row.data.card_id !== body.cardId) return reply({ error: 'Üye bilgilerini az önce değiştirdi. Yeni hâline bakıp yeniden ekleyin.', code: 'CHANGED', team: await team(owner) }, 409);
      const slug = row.data.slug ?? postSlug(card.name, new Set(rows.flatMap((item) => item.slug ?? [])));
      const { data, error } = await table()
        .update({ slug, shown: row.data.card, shown_id: row.data.card_id, shown_photo: row.data.photo, shown_image: row.data.image })
        .eq('owner', id).eq('member', member).eq('card_id', row.data.card_id).select('id');
      if (error) return failed(error);
      return data.length ? await answer(owner) : reply({ error: `${cardName(card)} bilgilerini az önce değiştirdi. Sayfayı yenileyin.`, code: 'CHANGED' }, 409);
    }
    if (body?.action === 'hide') {
      const { error } = await table().update({ shown: null, shown_id: null, shown_photo: null, shown_image: null }).eq('owner', id).eq('member', member);
      return error ? failed(error) : await answer(owner);
    }
    return reply({ error: 'İşlem tanınmadı.' }, 400);
  } catch {
    return reply({ error: 'İşlem yapılamadı.' }, 503);
  }
}
