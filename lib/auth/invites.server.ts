import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserRole } from '@/types';

/** Kullanılmamış ve süresi geçmemiş davetin rolü. Davet yoksa null; okunamazsa hata fırlatır. */
export async function pendingInviteRole(admin: SupabaseClient, email: string): Promise<UserRole | null> {
  const { data, error } = await admin
    .from('user_invites')
    .select('target_role')
    .eq('email', email.trim().toLowerCase())
    .is('accepted_at', null)
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new Error('invite_lookup_failed');
  return (data?.[0]?.target_role as UserRole | undefined) ?? null;
}

/**
 * Doğrulanmış davetle açılan profili davet eden kişinin bürosuna bağlar, müvekkil kaydını eşler ve
 * daveti kullanılmış sayar. Büro bilgisi yalnız sunucuda, davet kaydından okunur.
 */
export async function acceptInvite(
  admin: SupabaseClient,
  input: { inviteId: string; userId: string; role: UserRole; email: string },
): Promise<boolean> {
  const { data: invite, error } = await admin
    .from('user_invites')
    .select('invited_by, invited_client_id')
    .eq('id', input.inviteId)
    .single();
  if (error || !invite) return false;

  const inviter = invite.invited_by
    ? await admin.from('profiles').select('role, bureau_id').eq('id', invite.invited_by).maybeSingle()
    : null;
  if (inviter?.error) return false;
  const office = inviter?.data;
  const bureauId = office && office.role !== 'client' ? (office.bureau_id as string | null) : null;

  if (bureauId) {
    // Başka bir büroya bağlı profil taşınmaz.
    const linked = await admin.from('profiles').update({ bureau_id: bureauId }).eq('id', input.userId).is('bureau_id', null);
    if (linked.error) return false;
  }

  if (input.role === 'client') {
    const now = new Date().toISOString();
    const update = admin.from('clients').update({ profile_id: input.userId, status: 'active', updated_at: now }).is('deleted_at', null);
    const client = invite.invited_client_id
      ? await update.eq('id', invite.invited_client_id)
      : invite.invited_by
        ? await update.eq('email', input.email).eq('created_by', invite.invited_by).is('profile_id', null)
        : null;
    if (client?.error) return false;
  }

  const accepted = await admin
    .from('user_invites')
    .update({ accepted_at: new Date().toISOString(), accepted_by: input.userId })
    .eq('id', input.inviteId);
  return !accepted.error;
}
