import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { profileStorage } from '@/lib/dashboard/document-storage';
import { personalMember } from '@/lib/security/personal-member';

const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function savedUsage(admin: ReturnType<typeof createAdminClient>, owner: string) {
  const bucket = admin.storage.from('noblerai-private-v1');
  let used = 0, count = 0;
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await bucket.list(owner, {
      limit: 100, offset, sortBy: { column: 'name', order: 'asc' },
    });
    if (error) return null;
    for (const item of data) {
      const entry = /^[a-f0-9]{64}(?:-([1-9]\d{0,5}))?\.json$/.exec(item.name);
      if (!entry) continue;
      const bytes = Number(entry[1] ?? item.metadata?.size);
      if (!Number.isSafeInteger(bytes) || bytes < 0) return null;
      used += bytes;
      count++;
    }
    if (data.length < 100) return { used, count };
  }
}

export async function GET() {
  try {
    const client = await createClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return reply({}, 401);
    const profile = await client.from('profiles').select('role,bureau_id').eq('id', user.id).maybeSingle();
    if (profile.error) return reply({}, 503);
    const actor = profile.data;
    if (actor ? !['lawyer', 'assistant'].includes(actor.role) : !personalMember(user)) return reply({}, 403);
    const admin = createAdminClient();
    const [documents, saved] = await Promise.all([
      actor?.bureau_id ? profileStorage(admin, user.id, actor.bureau_id) : null,
      savedUsage(admin, user.id).catch(() => null),
    ]);
    return reply({ documents, saved });
  } catch {
    return reply({}, 503);
  }
}
