import { randomInt } from 'node:crypto';
import { failure, reply } from '@/lib/personalization/access.server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { identityOf, sameIdentity } from '@/lib/site/address';
import { draftProblems, readDraft } from '@/lib/site/draft';
import { tellRequest } from '@/lib/site/check-mail.server';
import { openFor, siteOwner, siteStatus } from '@/lib/site/store.server';

export const dynamic = 'force-dynamic';

/** Kayıtlı taslaktaki kimlik ve baro bilgilerini onaya gönderir. */
export async function POST(request: Request) {
  try {
    const { owner, refuse } = await siteOwner(request);
    if (refuse) return refuse;
    if (!openFor(owner.email)) return reply({ error: 'Siteler henüz ziyaretçilere açık değil.' }, 403);
    const { db, id } = owner;
    const revision = Number(((await request.json().catch(() => null)) as { revision?: unknown } | null)?.revision);
    const current = await db.from('lawyer_sites').select('draft, revision').eq('owner', id).maybeSingle();
    if (current.error) return failure(current.error, 'Onaya gönderilemedi.');
    const draft = readDraft(current.data?.draft);
    if (!draft || current.data?.revision !== revision) return reply({ error: 'Taslak başka bir sekmede değişti.', code: 'STALE' }, 409);
    const problem = draftProblems(draft)[0];
    if (problem) return reply({ error: problem.text }, 400);
    const identity = identityOf(draft);
    const status = await siteStatus(owner);
    if (status.blocked !== null) return reply({ error: 'Siteniz yönetici tarafından kapatıldı.', code: 'BLOCKED' }, 403);
    // Aynı istek yinelenirse kod değişmez; telefonda söylenen kod geçerli kalır.
    if ((status.pending && sameIdentity(status.pending.identity, identity)) || (!status.pending && status.approved && sameIdentity(status.approved, identity))) return reply({ status });
    const rate = await checkDistributedRateLimit({ key: 'site-check:' + id, limit: 5, windowMs: 3_600_000 });
    if (!rate.allowed) return reply({ error: 'Çok sık gönderdiniz. Bir saat sonra yeniden deneyin.' }, 429);
    const sentAt = new Date().toISOString();
    const { error } = await db.from('lawyer_site_checks').upsert(
      { owner: id, request: identity, code: String(randomInt(100_000, 1_000_000)), sent_at: sentAt, note: null },
      { onConflict: 'owner' },
    );
    if (error) return failure(error, 'Onaya gönderilemedi.');
    await tellRequest(id, sentAt);
    return reply({ status: await siteStatus(owner) });
  } catch {
    return reply({ error: 'Onaya gönderilemedi.' }, 503);
  }
}
