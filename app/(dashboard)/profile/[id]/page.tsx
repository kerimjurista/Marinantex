'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Check, Loader2, Lock, MessageCircle, UserPlus } from 'lucide-react';
import toast, { Toaster } from 'react-hot-toast';
import ChatDialog from '@/components/chat copy/ChatDialog';
import PostList from '@/components/PostList';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { createClient } from '@/utils/supabase/client';

interface Member {
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
  biography: string | null;
  university: string | null;
  is_social_private: boolean;
  is_academic_private: boolean;
}
type FollowStatus = 'none' | 'pending' | 'accepted';

export default function MemberProfilePage() {
  const memberId = useParams<{ id: string }>()?.id ?? '';
  const supabase = useMemo(() => createClient(), []);
  const [member, setMember] = useState<Member | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [follow, setFollow] = useState<FollowStatus>('none');
  const [loading, setLoading] = useState(true);
  const [chatOpen, setChatOpen] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: auth } = await supabase.auth.getUser();
      const viewer = auth.user?.id ?? null;
      const [profile, following] = await Promise.all([
        supabase
          .from('profiles')
          .select('full_name, username, avatar_url, biography, university, is_social_private, is_academic_private')
          .eq('id', memberId)
          .maybeSingle()
          .overrideTypes<Member | null, { merge: false }>(),
        viewer && viewer !== memberId
          ? supabase
              .from('follows')
              .select('status')
              .eq('follower_id', viewer)
              .eq('following_id', memberId)
              .maybeSingle()
          : null,
      ]);
      let found = profile.data;
      if (!found) {
        // Başka bürodaki üyenin profil satırı kapalıdır; paylaşımında görünen adı yeterlidir.
        const { data: post } = await supabase
          .from('posts_with_stats')
          .select('author_name, author_username, author_avatar')
          .eq('user_id', memberId)
          .limit(1)
          .maybeSingle();
        if (post) {
          found = {
            full_name: post.author_name,
            username: post.author_username,
            avatar_url: post.author_avatar,
            biography: null,
            university: null,
            is_social_private: false,
            is_academic_private: false,
          };
        }
      }
      if (!active) return;
      setViewerId(viewer);
      setMember(found);
      setFollow((following?.data?.status as FollowStatus | undefined) ?? 'none');
      setLoading(false);
    }
    load().catch(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [memberId, supabase]);

  const back = (
    <Link
      href="/social"
      className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--primary)] hover:underline"
    >
      <ArrowLeft size={16} aria-hidden />
      LexWoow&apos;a dön
    </Link>
  );

  if (loading || !member) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        {back}
        <Card>
          <CardContent className="!p-10 text-center text-[var(--secondary)]">
            {loading ? <Loader2 className="mx-auto animate-spin" aria-label="Yükleniyor" /> : 'Üye bulunamadı.'}
          </CardContent>
        </Card>
      </div>
    );
  }

  const name = member.full_name ?? 'İsimsiz üye';
  const isOwner = viewerId === memberId;
  const locked = member.is_social_private && !isOwner && follow !== 'accepted';

  async function toggleFollow() {
    if (!viewerId || !member) return;
    if (follow === 'none') {
      const status = member.is_social_private || member.is_academic_private ? 'pending' : 'accepted';
      const { error } = await supabase
        .from('follows')
        .insert({ follower_id: viewerId, following_id: memberId, status });
      if (error) toast.error('Takip edilemedi.');
      else setFollow(status);
      return;
    }
    const { error } = await supabase.from('follows').delete().eq('follower_id', viewerId).eq('following_id', memberId);
    if (error) toast.error('Takip bırakılamadı.');
    else setFollow('none');
  }

  const followLabel = { none: 'Takip et', pending: 'İstek gönderildi', accepted: 'Takiptesin' }[follow];
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {createPortal(
        <div className="lex-layer">
          <Toaster position="top-center" />
          {viewerId && (
            <ChatDialog
              isOpen={chatOpen}
              onClose={() => setChatOpen(false)}
              recipientId={memberId}
              recipientName={name}
              recipientAvatar={member.avatar_url ?? undefined}
              currentUser={{ id: viewerId }}
            />
          )}
        </div>,
        document.body,
      )}
      {back}
      <Card>
        <CardContent className="flex flex-wrap items-center gap-4 !p-5 md:!p-6">
          <div className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border)] text-2xl font-semibold text-[var(--secondary)]">
            {member.avatar_url ? (
              <Image unoptimized src={member.avatar_url} alt="" fill className="object-cover" />
            ) : (
              name[0].toLocaleUpperCase('tr')
            )}
          </div>
          <div className="min-w-0 flex-1 basis-52">
            <h2 className="font-serif text-2xl">{name}</h2>
            {member.username && <p className="text-sm text-[var(--secondary)]">@{member.username}</p>}
            {member.biography && <p className="mt-2 text-sm leading-relaxed">{member.biography}</p>}
            {member.university && (isOwner || !member.is_academic_private || follow === 'accepted') && (
              <p className="mt-1 text-sm text-[var(--secondary)]">{member.university}</p>
            )}
          </div>
          {isOwner ? (
            <Link href="/dashboard/profile" className="text-sm font-semibold text-[var(--primary)] underline">
              Profilimi düzenle
            </Link>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={toggleFollow}>
                {follow === 'none' ? <UserPlus size={16} aria-hidden /> : <Check size={16} aria-hidden />}
                {followLabel}
              </Button>
              <Button onClick={() => setChatOpen(true)}>
                <MessageCircle size={16} aria-hidden />
                Mesaj gönder
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      {locked ? (
        <Card>
          <CardContent className="!p-10 text-center text-sm text-[var(--secondary)]">
            <Lock className="mx-auto mb-3" size={24} aria-hidden />
            Bu üye paylaşımlarını yalnızca takipçilerine açıyor.
          </CardContent>
        </Card>
      ) : (
        <PostList userId={memberId} />
      )}
    </div>
  );
}
