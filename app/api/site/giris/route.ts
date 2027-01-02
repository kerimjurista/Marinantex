import { z } from 'zod';
import { profileOwner, reply } from '@/lib/personalization/access.server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { allowBeta, rightCode } from '@/lib/site/beta.server';

export const dynamic = 'force-dynamic';

const HOUR = 3_600_000;
const body = z.object({ code: z.string().min(1).max(60) });

/** Beta aşamasındaki "Web sitem" bölümünün parolası. */
export async function POST(request: Request) {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: owner.status === 401 ? 'Önce hesabınıza giriş yapın.' : 'Oturum doğrulanamadı.' }, owner.status);
    const parsed = body.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return reply({ error: 'Parolayı yazın.' }, 400);
    const ip = (request.headers.get('x-vercel-forwarded-for') ?? 'yerel').split(',')[0].trim();
    // Parola kısadır; deneme sayısı hem hesapta hem ağda sınırlıdır.
    for (const [key, limit] of [[`site-beta:u:${owner.id}`, 5], [`site-beta:ip:${ip}`, 10]] as const)
      if (!(await checkDistributedRateLimit({ key, limit, windowMs: HOUR })).allowed) return reply({ error: 'Çok fazla deneme yapıldı. Bir saat sonra yeniden deneyin.' }, 429);
    if (!rightCode(parsed.data.code)) return reply({ error: 'Parola yanlış.' }, 403);
    await allowBeta(owner.id);
    return reply({ ok: true });
  } catch {
    return reply({ error: 'Parola denetlenemedi. Tekrar deneyin.' }, 503);
  }
}
