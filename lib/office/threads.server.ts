import type { createAdminClient } from '@/utils/supabase/admin';

type Admin = ReturnType<typeof createAdminClient>;

/**
 * Sohbet tablolarının satır kuralları birbirine döndüğü için kullanıcı istemcisi 42P17 hatası verir.
 * Bu yüzden sorgular sunucu istemcisiyle yapılır; her adres önce bu üyelik denetiminden geçer.
 */
export async function isThreadMember(admin: Admin, input: { threadId: string; userId: string }) {
  const { data, error } = await admin
    .from('office_thread_members')
    .select('thread_id')
    .eq('thread_id', input.threadId)
    .eq('user_id', input.userId)
    .maybeSingle();
  return !error && Boolean(data);
}

/** Aynı kişiyle veya aynı rolle ikinci bir sohbet açılmasın diye üyeleri birebir aynı olan sohbeti bulur. */
export async function findSameThread(
  admin: Admin,
  input: { userId: string; type: string; targetRole: string | null; memberIds: string[] },
) {
  const mine = await admin.from('office_thread_members').select('thread_id').eq('user_id', input.userId);
  if (mine.error || !mine.data.length) return null;
  let query = admin
    .from('office_threads')
    .select('id, office_thread_members(user_id)')
    .in('id', mine.data.map((row) => row.thread_id))
    .eq('thread_type', input.type)
    .eq('is_archived', false);
  if (input.targetRole) query = query.eq('target_role', input.targetRole);
  const { data } = await query
    .order('last_message_at', { ascending: false })
    .returns<{ id: string; office_thread_members: { user_id: string }[] }[]>();
  const wanted = [...input.memberIds].sort().join();
  return data?.find((row) => row.office_thread_members.map((member) => member.user_id).sort().join() === wanted)?.id ?? null;
}
