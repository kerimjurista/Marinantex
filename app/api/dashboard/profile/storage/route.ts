import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { profileStorage } from '@/lib/dashboard/document-storage';
import { personalMember } from '@/lib/security/personal-member';

const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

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
    return reply(await profileStorage(admin, user.id, actor?.bureau_id ?? ''));
  } catch {
    return reply({}, 503);
  }
}
