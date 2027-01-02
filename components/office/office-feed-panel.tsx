'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useQuery } from '@tanstack/react-query';
import { timeZone } from '@/lib/date';
import { fetchAllDashboardCases } from '@/lib/queries';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useFieldErrors } from '@/components/ui/field-errors';

type FeedComment = {
  id: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
};

type FeedPost = {
  id: string;
  postType: 'announcement' | 'short_note' | 'task_reminder' | 'file_link';
  title: string | null;
  body: string;
  caseId: string | null;
  caseTitle: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  author: {
    id: string;
    fullName: string;
    role: 'lawyer' | 'assistant';
  };
  comments: FeedComment[];
};

interface OfficeFeedPanelProps {
  activeRole: 'lawyer' | 'assistant';
}

type FeedFilter = 'all' | FeedPost['postType'];

const when = (value: string) => new Date(value).toLocaleString('tr-TR', { timeZone, dateStyle: 'short', timeStyle: 'short' });

function postTypeLabel(type: FeedPost['postType']) {
  if (type === 'announcement') return 'Duyuru';
  if (type === 'short_note') return 'Kısa Not';
  if (type === 'task_reminder') return 'Görev Hatırlatma';
  return 'Dosya Linki';
}

function postTypeChipClass(type: FeedPost['postType']) {
  if (type === 'announcement') return 'border-blue-200 bg-blue-50 text-blue-700';
  if (type === 'task_reminder') return 'border-amber-200 bg-amber-50 text-amber-700';
  if (type === 'file_link') return 'border-emerald-200 bg-emerald-50 text-emerald-700';
  return 'border-slate-200 bg-slate-50 text-slate-700';
}

function roleLabel(role: 'lawyer' | 'assistant') {
  return role === 'lawyer' ? 'Avukat' : 'Asistan';
}

function getInitials(fullName: string) {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'K';
  if (parts.length === 1) return parts[0].slice(0, 2).toLocaleUpperCase('tr');
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toLocaleUpperCase('tr');
}

export function OfficeFeedPanel({ activeRole }: OfficeFeedPanelProps) {
  const [items, setItems] = useState<FeedPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const problems = useFieldErrors();

  const [postType, setPostType] = useState<FeedPost['postType']>('short_note');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postCaseId, setPostCaseId] = useState('');

  const [commentDraftByPostId, setCommentDraftByPostId] = useState<Record<string, string>>({});
  const [expandedCommentsByPostId, setExpandedCommentsByPostId] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<FeedFilter>('all');

  const cases = useQuery({
    queryKey: ['office', 'feed', 'cases'],
    queryFn: () => fetchAllDashboardCases({ sortBy: 'updated_desc' }),
    staleTime: 120000,
  });

  const canPublishAnnouncement = activeRole === 'lawyer';

  const sortedItems = useMemo(
    () => [...items].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [items],
  );

  const filteredItems = useMemo(() => {
    if (filter === 'all') return sortedItems;
    return sortedItems.filter((item) => item.postType === filter);
  }, [sortedItems, filter]);

  const loadFeed = useCallback(async () => {
    setIsLoading(true);

    try {
      const response = await fetch('/api/office/feed/posts', { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as { items?: FeedPost[]; error?: string };

      if (!response.ok || !payload.items) {
        setLoadError(payload.error ?? 'Ana akış yüklenemedi.');
        return;
      }
      setLoadError('');

      const nextItems = payload.items ?? [];
      setItems(nextItems);

      setExpandedCommentsByPostId((prev) => {
        const next = { ...prev };
        for (const post of nextItems) {
          if (typeof next[post.id] === 'undefined') {
            next[post.id] = post.comments.length > 0; // yorum varsa açık başlasın
          }
        }
        return next;
      });
    } catch {
      setLoadError('Ana akış yüklenemedi. Bağlantınızı kontrol edin.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  async function submitPost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmitting) return;
    if (problems.check({ dosya: postType === 'file_link' && !postCaseId && 'Paylaşılacak dosyayı seçin.', post: !postBody.trim() && 'Gönderi metnini yazın.' })) return;

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const response = await fetch('/api/office/feed/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postType,
          title: postTitle.trim() || undefined,
          body: postBody.trim(),
          caseId: postCaseId || undefined,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        problems.check({ post: payload.error ?? 'Gönderi paylaşılamadı.' });
        return;
      }

      setPostTitle('');
      setPostBody('');
      setPostCaseId('');
      // Yeni gönderi, başka türe süzülmüş listede gizli kalmaz.
      if (filter !== postType) setFilter('all');
      await loadFeed();
      setStatusMessage('Gönderi paylaşıldı.');
    } catch {
      setStatusMessage('Gönderi paylaşılırken ağ hatası oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function submitComment(postId: string) {
    if (isSubmitting) return;
    const draft = commentDraftByPostId[postId] ?? '';
    if (problems.check({ ['comment-' + postId]: !draft.trim() && 'Yorumunuzu yazın.' })) return;

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const response = await fetch('/api/office/feed/comments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          postId,
          body: draft.trim(),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        problems.check({ ['comment-' + postId]: payload.error ?? 'Yorum kaydedilemedi.' });
        return;
      }

      setCommentDraftByPostId((previous) => ({
        ...previous,
        [postId]: '',
      }));

      setExpandedCommentsByPostId((previous) => ({
        ...previous,
        [postId]: true,
      }));

      await loadFeed();
    } catch {
      setStatusMessage('Yorum gönderilirken ağ hatası oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  }

  function toggleComments(postId: string) {
    setExpandedCommentsByPostId((previous) => ({
      ...previous,
      [postId]: !previous[postId],
    }));
  }

  const filterButtons: Array<{ key: FeedFilter; label: string }> = [
    { key: 'all', label: 'Tümü' },
    { key: 'announcement', label: 'Duyuru' },
    { key: 'short_note', label: 'Not' },
    { key: 'task_reminder', label: 'Görev' },
    { key: 'file_link', label: 'Dosya' },
  ];

  return (
    <div className="space-y-4">
      {/* Üst Composer + Toolbar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-slate-900">Ofis Ana Akış</p>
            <p className="text-xs text-slate-500">
              Ekip içi duyuru, kısa not, görev hatırlatma ve dosya paylaşımları
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">
              {activeRole === 'lawyer' ? 'Avukat' : 'Asistan'}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadFeed()}
              disabled={isLoading || isSubmitting}
            >
              Yenile
            </Button>
          </div>
        </div>

        <form noValidate onSubmit={submitPost} className="space-y-3">
          <div className="grid gap-2 md:grid-cols-3">
            <select aria-label="Paylaşım türü"
              value={postType}
              onChange={(event) => setPostType(event.target.value as FeedPost['postType'])}
              className="h-10 rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="short_note">Kısa Not</option>
              <option value="task_reminder">Görev Hatırlatma</option>
              <option value="file_link">Dosya Linki</option>
              <option value="announcement" disabled={!canPublishAnnouncement}>
                Duyuru {canPublishAnnouncement ? '' : '(avukat yetkisi gerekir)'}
              </option>
            </select>

            <Input aria-label="Başlık"
              maxLength={180}
              value={postTitle}
              onChange={(event) => setPostTitle(event.target.value)}
              placeholder="Başlık (opsiyonel)"
            />

            <select aria-label="Dosya" {...problems.field('dosya')}
              value={postCaseId}
              onChange={(event) => setPostCaseId(event.target.value)}
              className="h-10 min-w-0 rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="">{postType === 'file_link' ? 'Dosya seçin' : 'Dosya (isteğe bağlı)'}</option>
              {(cases.data ?? []).map((item) => (
                <option key={item.id} value={item.id}>{[item.caseCode, item.title].filter(Boolean).join(' · ')}</option>
              ))}
            </select>
          </div>

          {problems.message('dosya')}
          {cases.isError && (
            <p role="alert" className="text-sm text-red-700">
              Dosya listesi alınamadı. <button type="button" className="min-h-[44px] underline" onClick={() => void cases.refetch()}>Dosyaları yeniden yükle</button>
            </p>
          )}

          <Textarea aria-label="Ekip ile paylaşmak istediğiniz notu yazın" {...problems.field('post')}
            maxLength={4000}
            value={postBody}
            onChange={(event) => setPostBody(event.target.value)}
            placeholder="Ekip ile paylaşmak istediğiniz notu yazın..."
            className="min-h-[110px]"
          />
          {problems.message('post')}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {filterButtons.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  aria-pressed={filter === item.key}
                  onClick={() => setFilter(item.key)}
                  className={
                    filter === item.key
                      ? 'rounded-full border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700'
                      : 'rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50'
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Paylaşılıyor...' : 'Paylaş'}
            </Button>
          </div>
        </form>
      </div>

      {statusMessage ? (
        <div role="status" className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">
          {statusMessage}
        </div>
      ) : null}

      <div>
        <div className="space-y-3">
          {loadError && (
            <p role="alert" className="text-sm text-red-700">
              {items.length ? 'Ana akış yenilenemedi; son okunan hâli görünüyor.' : loadError}{' '}
              <button type="button" className="min-h-[44px] underline" onClick={() => void loadFeed()}>Tekrar dene</button>
            </p>
          )}
          {loadError && !items.length ? null : isLoading && filteredItems.length === 0 ? (
            <p className="text-sm text-slate-500">Ana akış yükleniyor...</p>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
              {filter === 'all'
                ? 'Henüz gönderi yok. İlk gönderiyi paylaşabilirsiniz.'
                : 'Bu filtrede henüz gönderi bulunmuyor.'}
            </div>
          ) : (
            <ul className="space-y-3">
              {filteredItems.map((post) => {
                const isCommentsExpanded = expandedCommentsByPostId[post.id] ?? false;

                return (
                  <li key={post.id} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                    {/* Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                          {getInitials(post.author.fullName)}
                        </div>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-semibold text-slate-900">{post.author.fullName}</p>
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
                              {roleLabel(post.author.role)}
                            </span>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[11px] ${postTypeChipClass(post.postType)}`}
                            >
                              {postTypeLabel(post.postType)}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span>{when(post.createdAt)}</span>
                            {post.updatedAt !== post.createdAt ? <span>• Düzenlendi</span> : null}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* İçerik */}
                    <div className="mt-3">
                      {post.title ? (
                        <p className="text-sm font-semibold text-slate-900">{post.title}</p>
                      ) : null}

                      <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{post.body}</p>

                      {post.caseId ? (
                        <div className="mt-3 inline-flex items-center rounded-md border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs text-blue-700">
                          <span className="mr-1">Bağlı Dosya:</span>
                          <Link href={`/dashboard/cases/${post.caseId}` as Route} className="font-medium underline">
                            {post.caseTitle ?? 'Dosyayı aç'}
                          </Link>
                        </div>
                      ) : null}
                    </div>

                    {/* Aksiyon Bar */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-expanded={isCommentsExpanded}
                          onClick={() => toggleComments(post.id)}
                          className="inline-flex items-center rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                        >
                          {isCommentsExpanded ? 'Yorumları Gizle' : 'Yorumları Göster'}
                        </button>
                      </div>

                      <span className="text-xs text-slate-500">{post.comments.length} yorum</span>
                    </div>

                    {/* Yorumlar */}
                    {isCommentsExpanded ? (
                      <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                            Yorumlar ({post.comments.length})
                          </p>
                        </div>

                        {post.comments.length === 0 ? (
                          <p className="text-xs text-slate-500">Henüz yorum yok.</p>
                        ) : (
                          <ul className="space-y-2">
                            {post.comments.map((comment) => (
                              <li key={comment.id} className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs">
                                <div className="mb-1 flex items-center justify-between gap-2">
                                  <p className="font-medium text-slate-700">{comment.authorName}</p>
                                  <span className="text-[11px] text-slate-400">
                                    {when(comment.createdAt)}
                                  </span>
                                </div>
                                <p className="whitespace-pre-wrap break-words text-slate-700">{comment.body}</p>
                              </li>
                            ))}
                          </ul>
                        )}

                        <form noValidate onSubmit={(event) => { event.preventDefault(); void submitComment(post.id); }} className="flex items-center gap-2 pt-1">
                          <Input aria-label="Yorum yazın" {...problems.field('comment-' + post.id)}
                            maxLength={1500}
                            value={commentDraftByPostId[post.id] ?? ''}
                            onChange={(event) =>
                              setCommentDraftByPostId((previous) => ({
                                ...previous,
                                [post.id]: event.target.value,
                              }))
                            }
                            placeholder="Yorum yazın..."
                            disabled={isSubmitting}
                          />
                          <Button
                            type="submit"
                            size="sm"
                            className="shrink-0"
                            disabled={isSubmitting}
                          >
                            Yorumla
                          </Button>
                        </form>
                        {problems.message('comment-' + post.id)}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}