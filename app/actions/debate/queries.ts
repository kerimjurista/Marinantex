'use server';

import { unstable_noStore as noStore } from 'next/cache';
import { createClient } from '@/utils/supabase/server';
import { socialMembers } from '@/lib/social/members.server';
import { author, type Comment, type Debate } from './types';

function mapDebateRecord(raw: Partial<Omit<Debate, 'created_by'>> & {
    id: string;
    vote_count_a?: number;
    vote_count_b?: number;
    is_daily_featured?: boolean;
}, createdBy: Debate['created_by'], userVote: 'A' | 'B' | null, changeCount: number): Debate {
  const votesA = Number(raw?.vote_count_a ?? 0);
  const votesB = Number(raw?.vote_count_b ?? 0);
  const title = raw?.title ?? raw?.topic ?? '';

  return {
    id: raw.id,
    title,
    topic: title,
    description: raw?.description ?? '',
    option_a: raw?.option_a ?? 'Katılıyorum',
    option_b: raw?.option_b ?? 'Katılmıyorum',
    ai_summary: raw?.ai_summary ?? null,
    created_at: raw?.created_at ?? new Date().toISOString(),
    created_by: createdBy,
    stats: {
      a: votesA,
      b: votesB,
      total: votesA + votesB,
    },
    userVote,
    changeCount,
    is_active: Boolean(raw?.is_active),
    is_daily: Boolean(raw?.is_daily_featured),
  };
}

export async function getDailyDebate(): Promise<Debate | null> {
  noStore();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const today = new Date().toISOString().slice(0, 10);

  const dailyQuery = await supabase
    .from('social_debates')
    .select(
      `
      id,
      title,
      description,
      option_a,
      option_b,
      ai_summary,
      is_active,
      is_daily_featured,
      featured_date,
      vote_count_a,
      vote_count_b,
      created_at,
      created_by
    `,
    )
    .eq('is_daily_featured', true)
    .eq('featured_date', today)
    .maybeSingle();

  let rawDebate = dailyQuery.data;

  if (!rawDebate) {
    const { data: candidates } = await supabase
      .from('social_debates')
      .select(
        `
        id,
        title,
        description,
        option_a,
        option_b,
        ai_summary,
        is_active,
        is_daily_featured,
        featured_date,
        vote_count_a,
        vote_count_b,
        created_at,
        created_by
      `,
      )
      .eq('is_active', true)
      .order('created_at', { ascending: false })
      .limit(20);

    rawDebate =
      candidates?.sort(
        (a, b) =>
          Number(b?.vote_count_a ?? 0) + Number(b?.vote_count_b ?? 0) - (Number(a?.vote_count_a ?? 0) + Number(a?.vote_count_b ?? 0)),
      )[0] ?? null;
  }

  if (!rawDebate) return null;

  let userVote: 'A' | 'B' | null = null;
  let changeCount = 0;

  if (user?.id) {
    const { data: voteData } = await supabase
      .from('social_debate_votes')
      .select('choice, change_count')
      .eq('debate_id', rawDebate.id)
      .eq('user_id', user.id)
      .maybeSingle();

    if (voteData) {
      userVote = voteData.choice as 'A' | 'B';
      changeCount = Number(voteData.change_count ?? 0);
    }
  }

  const members = await socialMembers(user?.id ?? '', user ? [rawDebate.created_by] : []);
  return mapDebateRecord(rawDebate, author(members, rawDebate.created_by), userVote, changeCount);
}

export async function getDebateFeed(page = 0, limit = 10, search?: string): Promise<Debate[]> {
  noStore();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const safePage = Math.max(0, page);
  const safeLimit = Math.max(1, Math.min(limit, 50));
  const from = safePage * safeLimit;
  const to = from + safeLimit - 1;

  const rpcResult = await supabase.rpc('get_debate_feed', {
    p_user_id: user?.id ?? null,
    p_limit: safeLimit,
    p_offset: from,
    p_search: search?.trim() ? search.trim() : null,
  });

  if (!rpcResult.error && Array.isArray(rpcResult.data) && rpcResult.data.length > 0) {
    const members = await socialMembers(user?.id ?? '', user ? rpcResult.data.map((row) => row.created_by_data?.id) : []);
    return rpcResult.data.map((row) => ({
      id: row.id,
      title: row.title,
      topic: row.title,
      description: row.description ?? '',
      option_a: row.option_a ?? 'Katılıyorum',
      option_b: row.option_b ?? 'Katılmıyorum',
      ai_summary: row.ai_summary ?? null,
      created_at: row.created_at,
      created_by: members.get(row.created_by_data?.id) ?? row.created_by_data ?? null,
      stats: {
        a: Number(row.stats_a ?? 0),
        b: Number(row.stats_b ?? 0),
        total: Number(row.stats_a ?? 0) + Number(row.stats_b ?? 0),
      },
      userVote: (row.user_vote as 'A' | 'B' | null) ?? null,
      changeCount: Number(row.user_change_count ?? 0),
      is_active: Boolean(row.is_active),
    }));
  }

  let query = supabase
    .from('social_debates')
    .select(
      `
      id,
      title,
      description,
      option_a,
      option_b,
      ai_summary,
      is_active,
      vote_count_a,
      vote_count_b,
      created_at,
      created_by
    `,
    )
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .range(from, to);

  if (search?.trim()) {
    const q = search.trim();
    query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,category.ilike.%${q}%`);
  }

  const { data: debates, error } = await query;
  if (error || !debates?.length) return [];

  const voteMap = new Map<string, { choice: 'A' | 'B'; change_count: number }>();
  if (user?.id) {
    const ids = debates.map((d) => d.id);
    const { data: votes } = await supabase
      .from('social_debate_votes')
      .select('debate_id, choice, change_count')
      .eq('user_id', user.id)
      .in('debate_id', ids);

    for (const vote of votes ?? []) {
      voteMap.set(vote.debate_id, vote as { choice: 'A' | 'B'; change_count: number });
    }
  }

  const members = await socialMembers(user?.id ?? '', user ? debates.map((row) => row.created_by) : []);
  return debates.map((row) => {
    const vote = voteMap.get(row.id);
    return mapDebateRecord(row, author(members, row.created_by), vote?.choice ?? null, Number(vote?.change_count ?? 0));
  });
}

export async function getDebateComments(debateId: string): Promise<Comment[]> {
  noStore();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data, error } = await supabase
    .from('social_debate_comments')
    .select(
      `
      id,
      debate_id,
      user_id,
      content,
      side,
      persuasion_count,
      created_at
    `,
    )
    .eq('debate_id', debateId)
    .order('persuasion_count', { ascending: false })
    .order('created_at', { ascending: false });

  if (error || !data) return [];

  const members = await socialMembers(user?.id ?? '', user ? data.map((row) => row.user_id) : []);
  const comments: Comment[] = data.map((row) => ({ ...row, profiles: author(members, row.user_id) }));
  const voteStatusByComment = new Map<string, 1 | -1>();

  if (user?.id && comments.length > 0) {
    const { data: votes } = await supabase
      .from('social_comment_votes')
      .select('comment_id, vote_type')
      .eq('user_id', user.id)
      .in(
        'comment_id',
        comments.map((c) => c.id),
      );

    for (const vote of votes ?? []) {
      voteStatusByComment.set(vote.comment_id, vote.vote_type as 1 | -1);
    }
  }

  return comments.map((comment) => ({
    ...comment,
    score: Number(comment.persuasion_count ?? 0),
    userVoteStatus: voteStatusByComment.get(comment.id) ?? 0,
  })) as Comment[];
}

export async function generateSmartTitles(topic: string): Promise<string[]> {
  const seed = topic.trim();
  if (seed.length < 3) return [];

  return [
    `${seed} gerçekten adaletli bir düzen sağlar mı?`,
    `${seed} toplum için fırsat mı risk mi?`,
    `${seed} sınırlandırılmalı mı yoksa teşvik edilmeli mi?`,
    `${seed} konusunda en doğru yaklaşım nedir?`,
  ];
}

