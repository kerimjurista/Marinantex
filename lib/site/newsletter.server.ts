import { randomUUID } from 'node:crypto';
import { createAdminClient } from '@/utils/supabase/admin';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { shortTitle, PHOTO_ID, type SiteDraft } from './draft';
import type { LiveSite } from './live.server';
import { mailOpen, sendMails } from './mail.server';
import { confirmMail, consentText, mailingContentSchema, MAX_SUBSCRIBERS, newsletterMail, PENDING_DAYS, PROOF_DAYS, readEmail, type Mail } from './newsletter';
import type { Lang } from './words';

const HOUR = 3_600_000;
export const senderName = ({ title, name }: Pick<SiteDraft, 'title' | 'name'>) => `${shortTitle(title)} ${name.trim()}`;
type Subscriber = { id: string; email: string; lang: Lang; asked_at: string; confirm: string | null; confirmed_at: string | null; left_at: string | null; token: string };
const table = () => createAdminClient().from('lawyer_site_subscribers');

export type Asked = 'sent' | 'email' | 'consent' | 'often' | 'full' | 'down';
/** Aboneliği başlatmaz, yalnız onay e-postası yollar. Adresin zaten abone olup olmadığı ekranda söylenmez. */
export async function askSubscription({ owner, draft }: LiveSite, address: string, form: FormData, lang: Lang, ip: string): Promise<Asked> {
  // Gizli alanı yalnız otomatik doldurucular doldurur.
  if (String(form.get('web') ?? '')) return 'sent';
  const email = readEmail(form.get('eposta'));
  if (!email) return 'email';
  if (form.get('onay') !== 'evet') return 'consent';
  if (!mailOpen()) return 'down';
  const limits = await Promise.all([
    checkDistributedRateLimit({ key: `site-abone-ip:${ip || 'yok'}`, limit: 10, windowMs: HOUR }),
    checkDistributedRateLimit({ key: `site-abone-site:${owner}`, limit: 60, windowMs: HOUR }),
  ]);
  if (limits.some(({ allowed }) => !allowed)) return 'often';
  // Başkasının adresini yazarak onu e-postaya boğmak mümkün olmasın: bir adrese günde en çok üç onay isteği gider.
  if (!(await checkDistributedRateLimit({ key: `site-abone-adres:${email}`, limit: 3, windowMs: 24 * HOUR })).allowed) return 'sent';

  const found = await table().select('id, email, lang, asked_at, confirm, confirmed_at, left_at, token').eq('owner', owner).eq('email', email).maybeSingle();
  if (found.error) throw found.error;
  const known = found.data as Subscriber | null;
  if (known?.confirmed_at && !known.left_at) return 'sent';
  if (!known) {
    const { count, error } = await table().select('id', { count: 'exact', head: true }).eq('owner', owner);
    if (error) throw error;
    if ((count ?? 0) >= MAX_SUBSCRIBERS) return 'full';
  }
  const confirm = randomUUID();
  const sender = senderName(draft);
  const now = new Date().toISOString();
  // Ayrılmış kişi yeniden isterse onayı baştan alınır; önceki onayı geçerli sayılmaz.
  const row = { lang, consent: consentText(sender, lang), asked_at: now, confirm, confirmed_at: null, left_at: null, token: randomUUID() };
  const saved = known ? await table().update(row).eq('id', known.id) : await table().insert({ owner, email, ...row });
  if (saved.error && saved.error.code !== '23505') throw saved.error;
  if (saved.error) return 'sent';
  const result = await sendMails([confirmMail({ to: email, sender, address, lang, confirm })], { sender, key: `onay-${confirm}` });
  return result === 'ok' ? 'sent' : 'down';
}

export async function confirmSubscription(owner: string, key: string): Promise<boolean> {
  if (!PHOTO_ID.test(key)) return false;
  const { data, error } = await table().select('id, asked_at').eq('owner', owner).eq('confirm', key).maybeSingle();
  if (error) throw error;
  if (!data || Date.now() - Date.parse(data.asked_at as string) > PENDING_DAYS * 24 * HOUR) return false;
  const done = await table().update({ confirmed_at: new Date().toISOString(), confirm: null }).eq('id', data.id).eq('confirm', key).select('id');
  if (done.error) throw done.error;
  return done.data.length > 0;
}

/** Site kapanmış veya avukat e-bülteni kapatmış olsa da çalışır; eski e-postadaki bağlantı hiçbir zaman boşa çıkmaz. */
export async function leaveNewsletter(key: string): Promise<boolean> {
  if (!PHOTO_ID.test(key)) return false;
  const { data, error } = await table().select('id, left_at').eq('token', key).maybeSingle();
  if (error) throw error;
  if (!data) return false;
  if (data.left_at) return true;
  const done = await table().update({ left_at: new Date().toISOString(), confirm: null }).eq('id', data.id);
  if (done.error) throw done.error;
  return true;
}

type MailingRow = { id: string; subject: string; lang: Lang; content: unknown; round: number; busy_until: string | null; finished_at: string | null; created_at: string };
export type Progress = 'done' | 'more' | 'busy' | 'limit' | 'refused' | 'down';
/** Sıradaki grubu gönderir. Yarım kalırsa aynı grup aynı anahtarla yinelenir. */
export async function sendNext(owner: string, id: string): Promise<Progress> {
  const db = createAdminClient();
  const found = await db.from('lawyer_site_mailings').select('id, subject, lang, content, round, busy_until, finished_at, created_at').eq('owner', owner).eq('id', id).maybeSingle();
  if (found.error) throw found.error;
  const mailing = found.data as MailingRow | null;
  if (!mailing || mailing.finished_at) return 'done';
  if (mailing.busy_until && Date.parse(mailing.busy_until) > Date.now()) return 'busy';
  const claim = await db.from('lawyer_site_mailings').update({ round: mailing.round + 1, busy_until: new Date(Date.now() + 60_000).toISOString() }).eq('id', id).eq('round', mailing.round).select('id');
  if (claim.error) throw claim.error;
  if (!claim.data.length) return 'busy';
  const release = (patch: Record<string, unknown> = {}) => db.from('lawyer_site_mailings').update({ busy_until: null, ...patch }).eq('id', id);
  const waiting = await db.from('lawyer_site_deliveries').select('subscriber, batch').eq('mailing', id).eq('state', 'bekliyor').order('batch', { ascending: true });
  if (waiting.error) throw waiting.error;
  const rows = waiting.data as { subscriber: string; batch: number }[];
  const content = mailingContentSchema.safeParse(mailing.content);
  if (!rows.length || !content.success) {
    await release({ finished_at: new Date().toISOString() });
    return 'done';
  }
  const batch = rows[0].batch;
  const people = rows.filter((row) => row.batch === batch).map((row) => row.subscriber);
  const { data, error } = await table().select('id, email, token, confirmed_at, left_at').in('id', people).order('id', { ascending: true });
  if (error) throw error;
  const active = (data as Subscriber[]).filter((person) => person.confirmed_at && !person.left_at);
  const mark = async (state: 'gitti' | 'atlandi' | 'hata', ids: string[]) => {
    if (!ids.length) return;
    const done = await db.from('lawyer_site_deliveries').update({ state }).eq('mailing', id).in('subscriber', ids);
    if (done.error) throw done.error;
  };
  await mark('atlandi', people.filter((person) => !active.some((item) => item.id === person)));
  if (active.length) {
    const mails: Mail[] = active.map(({ email, token }) => newsletterMail(content.data, { to: email, subject: mailing.subject, lang: mailing.lang, token }));
    const result = await sendMails(mails, { sender: content.data.from, replyTo: content.data.replyTo, key: `bulten-${id}-${batch}` });
    if (result === 'limit' || result === 'down') {
      await release();
      return result;
    }
    await mark(result === 'ok' ? 'gitti' : 'hata', active.map((person) => person.id));
    if (result === 'refused') {
      await release(rows.length === people.length ? { finished_at: new Date().toISOString() } : {});
      return 'refused';
    }
  }
  const last = rows.length === people.length;
  await release(last ? { finished_at: new Date().toISOString() } : {});
  return last ? 'done' : 'more';
}

/** Günlük bakım: yarım kalan gönderimleri sürdürür, süresi dolan kayıtları siler. */
export async function newsletterUpkeep(until = Date.now() + 40_000): Promise<boolean> {
  const day = 24 * HOUR;
  const before = (days: number) => new Date(Date.now() - days * day).toISOString();
  const pending = await table().delete().is('confirmed_at', null).is('left_at', null).lt('asked_at', before(PENDING_DAYS));
  const left = await table().delete().lt('left_at', before(PROOF_DAYS));
  // Tablo henüz kurulmamışsa yapılacak iş de yoktur.
  if (pending.error) return ['42P01', 'PGRST205'].includes(pending.error.code);
  const open = await createAdminClient().from('lawyer_site_mailings').select('id, owner').is('finished_at', null).order('created_at', { ascending: true });
  if (left.error ?? open.error) return false;
  if (!mailOpen()) return true;
  for (const { id, owner } of open.data as { id: string; owner: string }[]) {
    let state: Progress = 'more';
    while (state === 'more' && Date.now() < until) state = await sendNext(owner, id);
    if (state === 'limit') break;
  }
  return true;
}
