import { failure, reply, storageMissing } from '@/lib/personalization/access.server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { domainProblem, tidyDomain, type DomainState } from '@/lib/site/domain';
import { checkDomain, claimDomain, domainRow, domainsOpen, releaseDomain } from '@/lib/site/domain.server';
import { siteOpen } from '@/lib/site/live.server';
import { siteOwner, siteStatus } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const HOUR = 3_600_000;
const down = (error: unknown) =>
  storageMissing(error as { code?: string }) ? reply({ ready: false, domain: null } satisfies DomainState) : reply({ error: 'Adres şu anda denetlenemiyor. Biraz sonra yeniden deneyin.' }, 503);

/** Bağlı adresin güncel durumu. Her istekte DNS yeniden okunur. */
export async function GET(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    const ready = siteOpen() && domainsOpen();
    const row = ready ? await domainRow(owner.id) : null;
    if (!row) return reply({ ready, domain: null } satisfies DomainState);
    const rate = await checkDistributedRateLimit({ key: 'site-alan-denetle:' + owner.id, limit: 60, windowMs: HOUR });
    if (!rate.allowed) return reply({ error: 'Çok sık denetlediniz. Bir saat sonra yeniden deneyin.' }, 429);
    return reply({ ready, domain: await checkDomain(row) } satisfies DomainState);
  } catch (error) {
    return down(error);
  }
}

export async function POST(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    if (!siteOpen() || !domainsOpen()) return reply({ error: 'Adres bağlama henüz açık değil.' }, 403);
    const name = tidyDomain(String(((await request.json().catch(() => null)) as { name?: unknown } | null)?.name ?? '').slice(0, 200));
    const status = await siteStatus(owner);
    if (status.blocked !== null) return reply({ error: 'Siteniz yönetici tarafından kapatıldı.' }, 403);
    if (!status.approved || !status.online) return reply({ error: 'Önce sitenizi yayınlayın, sonra adresinizi bağlayın.' }, 409);
    if (!status.pro) return reply({ error: 'Kendi av.tr adresinizi bağlamak Pro üyelikle açılır.', code: 'PRO' }, 403);
    const problem = domainProblem(name, status.approved);
    if (problem) return reply({ error: problem }, 400);
    const current = await domainRow(owner.id);
    if (current?.name === name) return reply({ ready: true, domain: await checkDomain(current) } satisfies DomainState);
    if (current) return reply({ error: `Siteniz ${current.name} adresine bağlı. Başka adres için önce onu kaldırın.` }, 409);
    const rate = await checkDistributedRateLimit({ key: 'site-alan-ekle:' + owner.id, limit: 10, windowMs: HOUR });
    if (!rate.allowed) return reply({ error: 'Çok sık denediniz. Bir saat sonra yeniden deneyin.' }, 429);
    const row = await claimDomain(owner.id, name);
    if (row === 'refused') return reply({ error: 'Bu adres eklenemedi. Adres başka bir web sitesi hizmetinde kullanılıyor olabilir; oradan kaldırıp yeniden deneyin.' }, 409);
    return reply({ ready: true, domain: await checkDomain(row) } satisfies DomainState);
  } catch (error) {
    return down(error);
  }
}

/** Bağlantıyı kaldırır. Adres avukatta kalır, site lexlieu.com adresinde açılır. */
export async function DELETE(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    await releaseDomain(owner.id);
    return reply({ ready: siteOpen() && domainsOpen(), domain: null } satisfies DomainState);
  } catch (error) {
    return failure(error as { code?: string }, 'Bağlantı kaldırılamadı.');
  }
}
