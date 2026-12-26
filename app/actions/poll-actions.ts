'use server';

import { revalidatePath } from 'next/cache';
import { socialMembers } from '@/lib/social/members.server';
import { createClient } from '@/utils/supabase/server';

type PollVoteResult = {
  success?: boolean;
  status?: 'voted' | 'updated' | 'retracted';
  error?: string;
};

export async function castPollVote(pollId: string, optionId: string): Promise<PollVoteResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: 'Oy kullanmak için giriş yapmalısın.' };

  const { data: poll, error: pollError } = await supabase
    .from('polls')
    .select('id, is_closed, expires_at')
    .eq('id', pollId)
    .maybeSingle();

  if (pollError || !poll) return { error: 'Anket bulunamadı.' };
  if (poll.is_closed) return { error: 'Anket kapatılmış.' };
  if (poll.expires_at && new Date(poll.expires_at).getTime() <= Date.now()) return { error: 'Anket süresi dolmuş.' };

  const { data: option, error: optionError } = await supabase
    .from('poll_options')
    .select('id')
    .eq('id', optionId)
    .eq('poll_id', pollId)
    .maybeSingle();

  if (optionError || !option) return { error: 'Geçersiz seçenek.' };

  const { data: existingVote, error: voteReadError } = await supabase
    .from('poll_votes')
    .select('option_id')
    .eq('poll_id', pollId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (voteReadError) return { error: voteReadError.message };

  try {
    if (existingVote?.option_id === optionId) {
      const { error: deleteError } = await supabase
        .from('poll_votes')
        .delete()
        .eq('poll_id', pollId)
        .eq('user_id', user.id);

      if (deleteError) return { error: deleteError.message };
      revalidatePath('/social');
      return { success: true, status: 'retracted' };
    }

    if (existingVote?.option_id) {
      const { error: updateError } = await supabase
        .from('poll_votes')
        .update({ option_id: optionId, updated_at: new Date().toISOString() })
        .eq('poll_id', pollId)
        .eq('user_id', user.id);

      if (updateError) return { error: updateError.message };
      revalidatePath('/social');
      return { success: true, status: 'updated' };
    }

    const { error: insertError } = await supabase.from('poll_votes').insert({
      poll_id: pollId,
      option_id: optionId,
      user_id: user.id,
    });

    if (insertError) return { error: insertError.message };
    revalidatePath('/social');
    return { success: true, status: 'voted' };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Anket oyu kaydedilemedi.' };
  }
}

export async function getPollVoters(pollId: string, optionId: string) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { success: false, error: 'Giriş yapmalısın.', data: [] };
  const poll = await supabase.from('polls').select('is_anonymous').eq('id', pollId).maybeSingle();
  if (poll.data?.is_anonymous !== false) return { success: false, error: 'Bu anketin oyları gizli.', data: [] };

  const { data, error } = await supabase
    .from('poll_votes')
    .select(
      `
      user_id
    `,
    )
    .eq('poll_id', pollId)
    .eq('option_id', optionId)
    .order('created_at', { ascending: false });

  if (error) return { success: false, error: error.message, data: [] };

  const members = await socialMembers(auth.user.id, data.map((row) => row.user_id));
  const mapped =
    data?.map(row => {
      const profile = members.get(row.user_id);
      return {
        user_id: row.user_id,
        full_name: profile?.full_name ?? null,
        username: profile?.username ?? null,
        avatar_url: profile?.avatar_url ?? null,
      };
    }) ?? [];

  return { success: true, data: mapped };
}

