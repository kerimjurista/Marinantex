import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { reply } from '@/lib/personalization/access.server';

const COOKIE = 'site-beta';
const DAYS = 30;
const code = () => process.env.SITE_BETA_CODE?.trim() ?? '';
/** "Web sitem" parolayla mı açılır? Yayındaki sunucuda parola unutulmuşsa bölüm açık değil, kapalı kalır. Herkese açmak için değer "acik" yapılır. */
export const betaLocked = () => (code() ? code() !== 'acik' : Boolean(process.env.VERCEL));

const digest = (text: string) => createHmac('sha256', `${code()}:${process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''}`).update(text).digest();
/** Parola değişince eski izinler de düşer. */
const stamp = (owner: string, until: string) => digest(`izin:${owner}:${until}`).toString('hex');

export const rightCode = (value: string) => Boolean(code()) && timingSafeEqual(digest(`kod:${value.trim()}`), digest(`kod:${code()}`));

/** İzin yalnız parolayı giren hesapta geçerlidir; aynı tarayıcıda başka hesap açılınca yeniden sorulur. */
export async function betaAllowed(owner: string): Promise<boolean> {
  if (!betaLocked()) return true;
  if (!code()) return false;
  const [until, sign] = ((await cookies()).get(COOKIE)?.value ?? '').split('.');
  return Number(until) > Date.now() && /^[a-f0-9]{64}$/.test(sign ?? '') && timingSafeEqual(Buffer.from(sign), Buffer.from(stamp(owner, until)));
}
export async function allowBeta(owner: string) {
  const until = String(Date.now() + DAYS * 86_400_000);
  (await cookies()).set(COOKIE, `${until}.${stamp(owner, until)}`, { httpOnly: true, sameSite: 'strict', secure: true, path: '/', maxAge: DAYS * 86_400 });
}
export const betaRefusal = async (owner: string) => ((await betaAllowed(owner)) ? null : reply({ error: 'Bu bölüm beta aşamasında. Web sitem sayfasını yenileyip parolayla girin.', code: 'SITE_BETA' }, 403));
