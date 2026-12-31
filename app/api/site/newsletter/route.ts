import { failure, reply, storageMissing } from '@/lib/personalization/access.server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { PHOTO_ID } from '@/lib/site/draft';
import { liveContent, liveSite } from '@/lib/site/live.server';
import { mailOpen, sendMails } from '@/lib/site/mail.server';
import { BATCH, mailingContent, mailingProblem, mailingSchema, newsletterMail, type Mailing, type NewsletterData } from '@/lib/site/newsletter';
import { senderName, sendNext } from '@/lib/site/newsletter.server';
import { postsIn } from '@/lib/site/post';
import { livePosts } from '@/lib/site/posts.server';
import { siteOwner } from '@/lib/site/store.server';
import type { Lang } from '@/lib/site/words';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DAY = 24 * 3_600_000;
type Owner = NonNullable<Awaited<ReturnType<typeof siteOwner>>['owner']>;
type Person = { id: string; email: string; lang: Lang; confirmed_at: string | null; left_at: string | null };

async function overview({ db, id, email }: Owner): Promise<NewsletterData> {
  const [people, mailings, site] = await Promise.all([
    db.from('lawyer_site_subscribers').select('id, email, lang, confirmed_at, left_at').eq('owner', id).order('confirmed_at', { ascending: false }),
    db.from('lawyer_site_mailings').select('id, subject, lang, created_at, finished_at').eq('owner', id).order('created_at', { ascending: false }).limit(20),
    db.from('lawyer_sites').select('address, online').eq('owner', id).maybeSingle(),
  ]);
  const error = people.error ?? mailings.error ?? site.error;
  if (error) throw error;
  const sent = mailings.data as { id: string; subject: string; lang: Lang; created_at: string; finished_at: string | null }[];
  const count = async (mailing: string, state?: string) => {
    const base = db.from('lawyer_site_deliveries').select('subscriber', { count: 'exact', head: true }).eq('mailing', mailing);
    const result = await (state ? base.eq('state', state) : base);
    if (result.error) throw result.error;
    return result.count ?? 0;
  };
  const rows = people.data as Person[];
  const next = (lang: Lang) => {
    const latest = sent.find((row) => row.lang === lang)?.created_at;
    return latest && Date.now() - Date.parse(latest) < DAY ? new Date(Date.parse(latest) + DAY).toISOString() : null;
  };
  return {
    ready: mailOpen(), open: Boolean(site.data?.online && site.data.address), mail: email ?? '',
    subscribers: rows.filter((row) => row.confirmed_at && !row.left_at).map((row) => ({ id: row.id, email: row.email, lang: row.lang, at: row.confirmed_at! })),
    pending: rows.filter((row) => !row.confirmed_at && !row.left_at).length,
    mailings: await Promise.all(sent.map(async (row): Promise<Mailing> => {
      const [total, done, failed] = await Promise.all([count(row.id), count(row.id, 'gitti'), count(row.id, 'hata')]);
      return { id: row.id, subject: row.subject, at: row.created_at, done: Boolean(row.finished_at), total, sent: done, failed };
    })),
    next: { tr: next('tr'), en: next('en') },
  };
}

export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    return reply(await overview(owner));
  } catch (error) {
    if (storageMissing(error as { code?: string })) return reply({ error: 'Hesapta saklama henüz açık değil.', code: 'STORAGE_OFF' }, 503);
    return reply({ error: 'E-bülten bilgileri alınamadı.' }, 503);
  }
}

/** `test`: yalnız avukatın kendi adresine. `send`: bütün abonelere. `next`: başlamış gönderimin sıradaki grubu. */
export async function POST(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const { db, id } = owner;
    const body = (await request.json().catch(() => null)) as { action?: unknown; id?: unknown; mailing?: unknown } | null;
    const key = String(body?.id);
    if (!PHOTO_ID.test(key)) return reply({ error: 'Bülten bulunamadı.' }, 400);
    if (!mailOpen()) return reply({ error: 'E-posta gönderim hizmeti henüz bağlı değil.' }, 503);
    if (body?.action === 'next') return reply({ progress: await sendNext(id, key), data: await overview(owner) });

    const input = mailingSchema.safeParse(body?.mailing);
    if (!input.success) return reply({ error: 'Bülten bilgileri geçersiz.' }, 400);
    const problem = mailingProblem(input.data);
    if (problem) return reply({ error: problem }, 400);
    const { lang, subject, intro } = input.data;
    const saved = await db.from('lawyer_sites').select('address').eq('owner', id).maybeSingle();
    if (saved.error) return failure(saved.error, 'Bülten gönderilemedi.');
    const address = saved.data?.address as string | null | undefined;
    const site = address ? await liveSite(address) : null;
    if (!address || !site) return reply({ error: 'E-bülten yalnız yayındaki bir siteden gönderilir.' }, 409);
    if (!site.pro) return reply({ error: 'E-bülten göndermek Pro üyelikle açılır.', code: 'PRO' }, 403);
    if (lang === 'en' && !site.draft.en.on) return reply({ error: 'İngilizce sürüm yayında değil.' }, 409);
    const live = postsIn(await livePosts(site), lang, site.draft.areas);
    const posts = input.data.posts.flatMap((slug) => live.find((post) => post.id === slug) ?? []);
    if (posts.length !== input.data.posts.length) return reply({ error: 'Seçtiğiniz bir yazı artık yayında değil. Seçimi yenileyin.' }, 409);
    const content = mailingContent(liveContent(site.draft, lang), senderName(site.draft), site, intro, posts);

    if (body?.action === 'test') {
      if (!owner.email) return reply({ error: 'Hesabınızda e-posta adresi yok.' }, 409);
      const rate = await checkDistributedRateLimit({ key: 'site-bulten-deneme:' + id, limit: 10, windowMs: 3_600_000 });
      if (!rate.allowed) return reply({ error: 'Çok sık denediniz. Bir saat sonra yeniden deneyin.' }, 429);
      // Denemedeki çıkış bağlantısı bir aboneliğe bağlı değildir.
      const mail = newsletterMail(content, { to: owner.email, subject, lang, token: key });
      const result = await sendMails([mail], { sender: content.from, replyTo: content.replyTo, key: `deneme-${key}` });
      return result === 'ok' ? reply({ ok: true }) : reply({ error: 'Deneme e-postası gönderilemedi. Biraz sonra yeniden deneyin.' }, 503);
    }
    if (body?.action !== 'send') return reply({ error: 'İşlem tanınmadı.' }, 400);

    const existing = await db.from('lawyer_site_mailings').select('id').eq('owner', id).eq('id', key).maybeSingle();
    if (existing.error) return failure(existing.error, 'Bülten gönderilemedi.');
    // Yanıtı yolda kalan "Gönder" ikinci bir bülten başlatmaz.
    if (existing.data) return reply({ progress: await sendNext(id, key), data: await overview(owner) });
    const before = await overview(owner);
    if (before.next[lang]) return reply({ error: 'Günde en çok bir bülten gönderilebilir.' }, 409);
    const people = before.subscribers.filter((person) => person.lang === lang).map((person) => person.id).sort();
    if (!people.length) return reply({ error: lang === 'en' ? 'İngilizce bültenin henüz abonesi yok.' : 'Henüz aboneniz yok.' }, 409);
    // Alıcılar yazılana kadar gönderim başlamaz; yarıda kalırsa kayıt geri alınır.
    const made = await db.from('lawyer_site_mailings').insert({ id: key, owner: id, lang, subject, content, busy_until: new Date(Date.now() + 30_000).toISOString() });
    if (made.error) return failure(made.error, 'Bülten gönderilemedi.');
    const listed = await db.from('lawyer_site_deliveries').insert(people.map((subscriber, at) => ({ mailing: key, subscriber, batch: Math.floor(at / BATCH) })));
    if (listed.error) {
      await db.from('lawyer_site_mailings').delete().eq('owner', id).eq('id', key);
      return failure(listed.error, 'Bülten gönderilemedi.');
    }
    await db.from('lawyer_site_mailings').update({ busy_until: null }).eq('id', key);
    return reply({ progress: await sendNext(id, key), data: await overview(owner) });
  } catch {
    return reply({ error: 'Bülten gönderilemedi. Sayfayı yenileyip gönderim durumuna bakın.' }, 503);
  }
}

/** Avukat, isteyen bir abonenin kaydını bütünüyle siler. */
export async function DELETE(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const id = new URL(request.url).searchParams.get('id') ?? '';
    if (!PHOTO_ID.test(id)) return reply({ error: 'Abone bulunamadı.' }, 400);
    const { error } = await owner.db.from('lawyer_site_subscribers').delete().eq('owner', owner.id).eq('id', id);
    return error ? failure(error, 'Abone silinemedi.') : reply(await overview(owner));
  } catch {
    return reply({ error: 'Abone silinemedi.' }, 503);
  }
}
