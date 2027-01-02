import { createAdminClient } from '@/utils/supabase/admin';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { MESSAGE_DAYS, readContact, type ContactError } from './contact';
import type { LiveSite } from './live.server';
import { mailOpen, sendMails } from './mail.server';

const HOUR = 3_600_000;

/** Mesaj sitenin sahibinin Lexlieu hesabına düşer; başka kimse görmez. */
export async function sendContact({ owner, url }: LiveSite, form: FormData, ip: string): Promise<'sent' | ContactError> {
  // Gizli alanı yalnız otomatik doldurucular doldurur.
  if (String(form.get('web') ?? '')) return 'sent';
  const input = readContact(form);
  if (typeof input === 'string') return input;
  const limits = await Promise.all([
    checkDistributedRateLimit({ key: `site-mesaj-ip:${ip || 'yok'}`, limit: 5, windowMs: HOUR }),
    checkDistributedRateLimit({ key: `site-mesaj-site:${owner}`, limit: 100, windowMs: 24 * HOUR }),
  ]);
  if (limits.some(({ allowed }) => !allowed)) return 'often';
  const db = createAdminClient();
  const { data, error } = await db.from('lawyer_site_messages').insert({ owner, ...input }).select('id').single();
  if (error) throw error;
  await tell(db, owner, url, data.id as string).catch(() => console.error('site_message_mail_failed'));
  return 'sent';
}

/** Haber e-postası mesajın metnini ve yazanın adını taşımaz. Saatte en çok bir tane gider. */
async function tell(db: ReturnType<typeof createAdminClient>, owner: string, url: string, id: string) {
  if (!mailOpen() || !(await checkDistributedRateLimit({ key: `site-mesaj-haber:${owner}`, limit: 1, windowMs: HOUR })).allowed) return;
  const to = (await db.auth.admin.getUserById(owner)).data.user?.email;
  if (!to) return;
  const text = `${url.slice(8)} adresindeki sitenizden yeni bir mesaj geldi. Lexlieu’de Web sitem altındaki Mesajlar bölümünden okuyun.`;
  await sendMails([{ to, subject: 'Sitenizden yeni mesaj', text, html: `<p>${text}</p>` }], { sender: 'Lexlieu', key: 'mesaj-' + id });
}

export async function contactUpkeep(): Promise<boolean> {
  const { error } = await createAdminClient().from('lawyer_site_messages').delete().lt('created_at', new Date(Date.now() - MESSAGE_DAYS * 24 * HOUR).toISOString());
  return !error || ['42P01', 'PGRST205'].includes(error.code);
}
