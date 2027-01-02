'use client';

import { getMembers } from '@/app/actions/members';
import { createClient } from '@/utils/supabase/client';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { tr } from 'date-fns/locale';
import Link from 'next/link';
import type { Route } from 'next';
import Image from 'next/image';
import { ArrowLeft, CalendarDays, Loader2, MapPin } from 'lucide-react';
import { Toaster } from 'react-hot-toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import CommentSection from '@/components/CommentSection';
import EventLifecycle from '@/components/EventLifecycle';
import ReactionBar from '@/components/ReactionBar';
import AddToCalendarBtn from '@/components/AddToCalendarBtn';

type Reaction = 'woow' | 'doow' | 'adil';
interface Post {
  id: string;
  content: string;
  user_id: string;
  created_at: string;
  image_url: string | null;
  author_name: string | null;
  author_username: string | null;
  author_avatar: string | null;
  is_event: boolean;
  event_date: string | null;
  event_location: { name?: string } | null;
  woow_count: number;
  doow_count: number;
  adil_count: number;
  comment_count: number;
}

export default function PostDetailPage() {
  const id = useParams()?.id as string;
  const supabase = useMemo(() => createClient(), []);
  const [post, setPost] = useState<Post | null>(null);
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      const viewer = auth.user?.id ?? null;
      const [detail, mine] = await Promise.all([
        supabase.from('posts_with_stats').select('*').eq('id', id).maybeSingle().overrideTypes<Post | null, { merge: false }>(),
        viewer
          ? supabase.from('post_reactions').select('reaction_type').eq('post_id', id).eq('user_id', viewer).maybeSingle()
          : null,
      ]);
      if (!active) return;
      setUserId(viewer);
      const author = detail.data && (await getMembers([detail.data.user_id]))[detail.data.user_id];
      if (!active) return;
      setPost(detail.data && { ...detail.data, author_avatar: author?.avatar_url ?? detail.data.author_avatar });
      setReaction((mine?.data?.reaction_type as Reaction | undefined) ?? null);
      setLoading(false);
    }
    load().catch(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [id, supabase]);

  const back = (
    <Link href="/social" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--primary)] hover:underline">
      <ArrowLeft size={16} aria-hidden />
      LexWoow&apos;a dön
    </Link>
  );

  if (loading || !post) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {back}
        <Card>
          <CardContent className="!p-10 text-center text-[var(--secondary)]">
            {loading ? <Loader2 className="mx-auto animate-spin" aria-label="Yükleniyor" /> : 'Paylaşım bulunamadı veya silinmiş.'}
          </CardContent>
        </Card>
      </div>
    );
  }

  const place = post.event_location?.name;
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Toaster position="top-center" />
      {back}
      <Card>
        <CardContent className="space-y-4 !p-5 md:!p-6">
          <div className="flex items-center gap-3">
            <Link
              href={`/profile/${post.user_id}` as Route}
              aria-label={`${post.author_name ?? 'Üye'} profili`}
              className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] font-semibold text-[var(--secondary)]"
            >
              {post.author_avatar ? (
                <Image unoptimized src={post.author_avatar} alt="" fill className="object-cover" />
              ) : (
                (post.author_name?.[0]?.toLocaleUpperCase('tr') ?? '?')
              )}
            </Link>
            <div>
              <p className="font-semibold">{post.author_name ?? 'İsimsiz üye'}</p>
              <p className="text-xs text-[var(--secondary)]">
                {post.author_username && `@${post.author_username} · `}
                {formatDistanceToNow(new Date(post.created_at), { addSuffix: true, locale: tr })}
              </p>
            </div>
          </div>
          <p className="whitespace-pre-wrap leading-relaxed">{post.content}</p>
          {post.image_url && (
            <div className="relative h-64 overflow-hidden rounded-xl border border-[var(--border)] md:h-96">
              <Image unoptimized src={post.image_url} alt="Paylaşımın görseli" fill className="object-cover" />
            </div>
          )}
          {post.is_event && (
            <div className="space-y-3 rounded-xl border border-[var(--border)] p-4 text-sm">
              {post.event_date && (
                <p className="flex items-center gap-2">
                  <CalendarDays size={16} className="text-[var(--primary)]" aria-hidden />
                  {format(new Date(post.event_date), 'd MMMM yyyy, HH:mm', { locale: tr })}
                </p>
              )}
              <p className="flex items-center gap-2">
                <MapPin size={16} className="text-[var(--primary)]" aria-hidden />
                {place ?? 'Yer belirtilmemiş'}
              </p>
              {post.event_date && (
                <div className="grid gap-2 sm:grid-cols-2">
                  <EventLifecycle eventId={post.id} eventDate={post.event_date} />
                  <AddToCalendarBtn eventTitle={post.content.slice(0, 60)} eventDate={post.event_date} locationName={place} />
                </div>
              )}
            </div>
          )}
          <ReactionBar
            targetId={post.id}
            targetType="post"
            initialCounts={{ woow: post.woow_count, doow: post.doow_count, adil: post.adil_count, comment_count: post.comment_count }}
            initialUserReaction={reaction}
            isOwner={userId === post.user_id}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Yorumlar ({post.comment_count})</CardTitle>
        </CardHeader>
        <CardContent>
          <CommentSection postId={post.id} postOwnerId={post.user_id} />
        </CardContent>
      </Card>
    </div>
  );
}
