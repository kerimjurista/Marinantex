import { createAdminClient } from '@/utils/supabase/admin';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import type { LiveSite } from './live.server';
import { mailOpen, sendMails } from './mail.server';
import { readEmail } from './newsletter';
import { MAX_REPORT, REASONS, REPORT_DAYS, type Reason, type ReportError } from './report';

const HOUR = 3_600_000;
const table = () => createAdminClient().from('lawyer_site_reports');

/** Bildirim yalnız Lexlieu'ye gider; site sahibi görmez. */
export async function sendReport({ owner, url }: LiveSite, form: FormData, ip: string): Promise<'sent' | ReportError> {
  // Gizli alanı yalnız otomatik doldurucular doldurur.
  if (String(form.get('web') ?? '')) return 'sent';
  const reason = String(form.get('neden') ?? '') as Reason;
  if (!Object.hasOwn(REASONS, reason)) return 'reason';
  const message = String(form.get('aciklama') ?? '').replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').trim();
  if (message.length < 10 || message.length > MAX_REPORT) return 'message';
  const typed = String(form.get('eposta') ?? '').trim();
  const email = typed ? readEmail(typed) : null;
  if (typed && !email) return 'email';
  const limits = await Promise.all([
    checkDistributedRateLimit({ key: `site-bildir-ip:${ip || 'yok'}`, limit: 5, windowMs: HOUR }),
    checkDistributedRateLimit({ key: `site-bildir-site:${owner}`, limit: 30, windowMs: HOUR }),
  ]);
  if (limits.some(({ allowed }) => !allowed)) return 'often';
  const { data, error } = await table().insert({ owner, address: url.slice(8), reason, message, email }).select('id').single();
  if (error) throw error;
  // Haber e-postası bildirimin metnini taşımaz; metin yalnız yönetici ekranında okunur.
  const to = process.env.SITE_REPORT_TO?.trim();
  if (to && mailOpen()) {
    const text = `${url.slice(8)} sitesi hakkında yeni bir bildirim var: ${REASONS[reason].tr}. Lexlieu’de Site onayları ekranından inceleyin.`;
    await sendMails([{ to, subject: 'Avukat sitesi hakkında bildirim', text, html: `<p>${text}</p>` }], { sender: 'Lexlieu', key: 'bildirim-' + data.id });
  }
  return 'sent';
}

export async function reportUpkeep(): Promise<boolean> {
  const { error } = await table().delete().lt('closed_at', new Date(Date.now() - REPORT_DAYS * 24 * HOUR).toISOString());
  return !error || ['42P01', 'PGRST205'].includes(error.code);
}
