'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { UserAvatar } from '@/components/personalization/user-avatar';
import { PresenceChip } from '@/components/personalization/presence';
import type { TeamCard } from '@/lib/personalization/team.server';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useFieldErrors } from '@/components/ui/field-errors';
import { timeZone } from '@/lib/date';

interface OfficeTeamPanelProps {
  activeRole: 'lawyer' | 'assistant';
  initialThreadId?: string;
}

type TeamMember = {
  id: string;
  fullName: string;
  role: 'lawyer' | 'assistant';
  isCurrentUser: boolean;
} & Partial<TeamCard>;

type TeamThread = {
  id: string;
  title: string | null;
  thread_type: 'direct' | 'group' | 'role' | 'broadcast';
  target_role: 'lawyer' | 'assistant' | null;
  last_message_at: string;
  member_names?: string[];
  unread_count?: number;
};

type TeamMessage = {
  id: string;
  sender_id: string;
  body: string;
  metadata?: Record<string, unknown> | null;
  created_at: string;
};

type ParsedNewsBridgeMessage = {
  title: string;
  source: string;
  categoryPriority: string;
  publishedAt: string;
  workspaces: string;
  tags: string;
  summaryPoints: string[];
  actionPoints: string[];
  impactPoints: string[];
  sourceUrl: string;
  newsId: string;
};

function normalizeWhitespace(text: string) {
  return text.replace(/\s+/g, ' ').trim();
}

/** Eski iletiler Türkçe harfsiz başlıklarla kayıtlı; ikisi de okunur. */
function parseLineValue(line: string, ...prefixes: string[]) {
  const prefix = prefixes.find((item) => line.startsWith(item));
  return prefix ? normalizeWhitespace(line.slice(prefix.length)) : '';
}

function parseNewsBridgeMessage(message: TeamMessage): ParsedNewsBridgeMessage | null {
  const isFromMetadata = message.metadata?.origin === 'dashboard_news_share';
  const lines = message.body
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return null;
  }

  const hasBridgeMarker = ['[Haber paylaşımı]', '[Haber Koprusu]', '[Haber Paylasimi]'].includes(lines[0]);
  if (!hasBridgeMarker && !isFromMetadata) {
    return null;
  }

  const parsed: ParsedNewsBridgeMessage = {
    title: '',
    source: '',
    categoryPriority: '',
    publishedAt: '',
    workspaces: '',
    tags: '',
    summaryPoints: [],
    actionPoints: [],
    impactPoints: [],
    sourceUrl: '',
    newsId: '',
  };

  let section: 'summary' | 'actions' | 'impact' | null = null;

  for (const line of lines) {
    if (line === 'Özet:' || line === 'Ozet:') {
      section = 'summary';
      continue;
    }
    if (line === 'Önerilen adımlar:' || line === 'Önerilen Aksiyonlar:') {
      section = 'actions';
      continue;
    }
    if (line === 'Etkilenebilecek dosyalar:' || line === 'Etkilenebilecek Dosyalar:') {
      section = 'impact';
      continue;
    }
    if (line.startsWith('- ')) {
      const item = normalizeWhitespace(line.slice(2));
      if (!item) continue;
      if (section === 'summary') parsed.summaryPoints.push(item);
      else if (section === 'actions') parsed.actionPoints.push(item);
      else if (section === 'impact') parsed.impactPoints.push(item);
      continue;
    }

    section = null;
    parsed.title = parseLineValue(line, 'Başlık: ') || parsed.title;
    parsed.categoryPriority = parseLineValue(line, 'Kategori / Önem: ', 'Kategori / Oncelik: ') || parsed.categoryPriority;
    parsed.source = parseLineValue(line, 'Kaynak: ') || parsed.source;
    parsed.publishedAt = parseLineValue(line, 'Yayın: ', 'Yayin: ') || parsed.publishedAt;
    parsed.workspaces = parseLineValue(line, 'Çalışma alanları: ', 'Calisma Alanlari: ') || parsed.workspaces;
    parsed.tags = parseLineValue(line, 'Etiketler: ') || parsed.tags;
    parsed.sourceUrl = parseLineValue(line, 'Kaynak bağlantısı: ') || parsed.sourceUrl;
    parsed.newsId = parseLineValue(line, 'News kaydı: ') || parsed.newsId;
  }

  if (!parsed.title && !parsed.sourceUrl && parsed.summaryPoints.length === 0) {
    return null;
  }

  return parsed;
}

type Notice = { text: string; error?: boolean; tasks?: boolean };
const LISTED = 100;

/** Duyurunun ilk satırı kaynağı belirten bir işarettir; ekranda ve görev adında yazılmaz. */
function readableBody(message: TeamMessage) {
  const news = parseNewsBridgeMessage(message);
  if (news?.title) return news.title;
  const announcement = message.body.match(/^\[Ofis Duyurusu\]\nBaşlık: (.*)\nKapsam: .*\n\n?([\s\S]*)$/);
  return announcement ? announcement[1] + '\n' + announcement[2] : message.body;
}

const when = (value: string) => new Date(value).toLocaleString('tr-TR', { timeZone, dateStyle: 'short', timeStyle: 'short' });

async function read<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init }).catch(() => null);
  const payload = await response?.json().catch(() => null);
  if (!response?.ok || !payload) throw new Error(payload?.error ?? 'Bağlantı kurulamadı. Tekrar deneyin.');
  return payload as T;
}
const post = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function MemberAvatar({ name, member, size }: { name: string; member?: TeamMember; size?: number }) {
  return <UserAvatar name={name} color={member?.avatarColor} version={member?.avatarVersion} userId={member?.id} size={size} />;
}

export function OfficeTeamPanel({ activeRole, initialThreadId }: OfficeTeamPanelProps) {
  const canBroadcast = activeRole === 'lawyer';
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [threads, setThreads] = useState<TeamThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  /** Ekrandaki mesajların sohbeti; yüklenirken "mesaj yok" yazılmasın diye tutulur. */
  const [shownThreadId, setShownThreadId] = useState<string | null>(null);
  const [limit, setLimit] = useState(LISTED);
  // Yarım kalan yanıt kendi sohbetinde kalır; başka kişiye gönderilmez.
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const messageDraft = (selectedThreadId && drafts[selectedThreadId]) || '';
  const [loadError, setLoadError] = useState('');
  const [composeMode, setComposeMode] = useState<'person' | 'role' | 'all'>('person');
  const [targetMemberId, setTargetMemberId] = useState('');
  const [targetRole, setTargetRole] = useState<'assistant' | 'lawyer'>('assistant');
  const [newMessage, setNewMessage] = useState('');
  const [broadcastTitle, setBroadcastTitle] = useState('Ofis Duyurusu');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const problems = useFieldErrors();
  const initialThreadAppliedRef = useRef(false);
  const messageTurn = useRef(0);
  const messageBoxRef = useRef<HTMLDivElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);
  const composeRef = useRef<HTMLFormElement>(null);
  const lastMessageId = messages.at(-1)?.id;

  const selectedThread = useMemo(
    () => threads.find((item) => item.id === selectedThreadId) ?? null,
    [threads, selectedThreadId],
  );

  const selectableMembers = useMemo(
    () => members.filter((item) => !item.isCurrentUser),
    [members],
  );

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((member) => {
      map.set(member.id, member.fullName);
    });
    return map;
  }, [members]);

  const currentMember = useMemo(
    () => members.find((item) => item.isCurrentUser) ?? null,
    [members],
  );

  const getThreadDisplayName = (thread: TeamThread) => {
    if (thread.thread_type === 'direct') {
      const names = (thread.member_names ?? []).filter((name) => name.trim().length > 0);
      return names.length > 0 ? names.join(', ') : 'Kişisel Sohbet';
    }

    if (thread.title?.trim()) {
      // Bu başlıklar sohbeti bulmak için aranıyor; kayıt değişmez, yalnızca görünüm düzelir.
      return thread.title
        .replace('Ofis Duyurulari', 'Ofis Duyuruları')
        .replace('Tum Ofis', 'Tüm Ofis')
        .replace('Haber Paylasimlari', 'Haber Paylaşımları');
    }

    if (thread.thread_type === 'role') {
      return thread.target_role === 'assistant' ? 'Asistanlar Sohbeti' : 'Avukatlar Sohbeti';
    }

    if (thread.thread_type === 'broadcast') {
      return 'Ofis Yayın Sohbeti';
    }

    return 'Grup Sohbeti';
  };

  const getThreadTypeLabel = (thread: TeamThread) => {
    if (thread.thread_type === 'direct') return 'Kişisel';
    if (thread.thread_type === 'role') return thread.target_role === 'assistant' ? '#Asistanlar' : '#Avukatlar';
    if (thread.thread_type === 'broadcast') return 'Duyuru';
    return 'Grup';
  };

  const loadThreads = useCallback(async (selectNewest = false) => {
    const payload = await read<{ threads?: TeamThread[] }>('/api/office/team/threads');
    const nextThreads = payload.threads ?? [];
    setThreads(nextThreads);

    if (nextThreads.length === 0) {
      setSelectedThreadId(null);
      setMessages([]);
      return;
    }

    if (
      !initialThreadAppliedRef.current &&
      initialThreadId &&
      nextThreads.some((item) => item.id === initialThreadId)
    ) {
      setSelectedThreadId(initialThreadId);
      initialThreadAppliedRef.current = true;
      return;
    }

    setSelectedThreadId(current =>
      selectNewest || !current || !nextThreads.some(item => item.id === current)
        ? nextThreads[0].id
        : current
    );
  }, [initialThreadId]);

  const loadMembers = useCallback(async () => {
    const payload = await read<{ members?: TeamMember[] }>('/api/office/team/members');
    const nextMembers = payload.members ?? [];
    setMembers(nextMembers);

    if (nextMembers.some((item) => !item.isCurrentUser)) {
      const firstOther = nextMembers.find((item) => !item.isCurrentUser);
      setTargetMemberId(current => current || firstOther?.id || '');
    }
  }, []);

  const loadMessages = useCallback(async (threadId: string) => {
    const turn = ++messageTurn.current;
    const payload = await read<{ messages?: TeamMessage[] }>(`/api/office/team/messages?threadId=${encodeURIComponent(threadId)}&limit=${limit}`);

    // Başka sohbete geçildiyse geciken yanıt ekrandaki mesajların yerine yazılmaz.
    if (turn !== messageTurn.current) return;
    setMessages(payload.messages ?? []);
    setShownThreadId(threadId);
    setLoadError('');
    await loadThreads();
  }, [loadThreads, limit]);

  const reload = useCallback(async () => {
    setIsLoading(true);
    try {
      await Promise.all([loadMembers(), selectedThreadId ? loadMessages(selectedThreadId) : loadThreads()]);
      setLoadError('');
    } catch (problem) {
      setLoadError((problem as Error).message);
    } finally {
      setIsLoading(false);
    }
  }, [loadMembers, loadMessages, loadThreads, selectedThreadId]);

  useEffect(() => {
    async function bootstrap() {
      setIsLoading(true);
      try {
        await Promise.all([loadMembers(), loadThreads(true)]);
      } finally {
        setIsLoading(false);
      }
    }

    bootstrap().catch((problem: Error) => setLoadError(problem.message));
  }, [loadMembers, loadThreads]);

  useEffect(() => {
    if (!selectedThreadId) {
      return;
    }

    loadMessages(selectedThreadId).catch((problem: Error) => setLoadError(problem.message));
  }, [selectedThreadId, loadMessages]);

  // Karşı tarafın yazdıkları, sayfa açıkken yenilemeden görünür.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void (selectedThreadId ? loadMessages(selectedThreadId) : loadThreads()).catch(() => undefined);
    }, 20000);
    return () => window.clearInterval(timer);
  }, [selectedThreadId, loadMessages, loadThreads]);

  useEffect(() => {
    const box = messageBoxRef.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [lastMessageId, shownThreadId]);

  // Bildirim mesaj kutusunun önünde durur; okunacak kadar kalıp kapanır. Hata kendiliğinden kapanmaz.
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function openThread(threadId: string) {
    setLimit(LISTED);
    setSelectedThreadId(threadId);
    // Telefonda mesajlar listenin altındadır; seçim ekranı oraya götürür.
    if (!window.matchMedia('(min-width: 1280px)').matches) threadRef.current?.scrollIntoView({ block: 'start' });
  }

  /** Gönderilen mesajdan sonra ekranı yeniler; yenilenemezse gönderim başarısız sayılmaz. */
  async function showThread(threadId: string) {
    setSelectedThreadId(threadId);
    await loadMessages(threadId).catch((problem: Error) => setLoadError(problem.message));
  }

  async function handleCreateConversation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setNotice(null);
    if (
      problems.check({
        member: composeMode === 'person' && !targetMemberId && 'Bir ekip üyesi seçin.',
        first: !newMessage.trim() && 'Gönderilecek mesajı yazın.',
      })
    )
      return;
    setIsSubmitting(true);

    try {

      if (composeMode === 'all') {
        const { threadId } = await read<{ threadId?: string }>('/api/office/team/broadcast', post({
          title: broadcastTitle.trim() || 'Ofis Duyurusu',
          body: newMessage.trim(),
          targetScope: 'all',
        }));
        setNewMessage('');
        if (threadId) await showThread(threadId);
        setNotice({ text: 'Duyuru tüm ofise gönderildi.' });
        return;
      }

      const { threadId } = await read<{ threadId: string }>('/api/office/team/threads', post({
        threadType: composeMode === 'person' ? 'direct' : 'role',
        memberIds: composeMode === 'person' ? [targetMemberId] : undefined,
        targetRole: composeMode === 'role' ? targetRole : undefined,
        initialMessage: newMessage.trim(),
      }));
      setNewMessage('');
      await showThread(threadId);
      setNotice({ text: 'Mesaj gönderildi.' });
    } catch (problem) {
      problems.check({ first: (problem as Error).message });
    } finally {
      setIsSubmitting(false);
    }
  }

  function prepareDirectMessage(memberId: string) {
    setComposeMode('person');
    setTargetMemberId(memberId);
    composeRef.current?.scrollIntoView({ block: 'nearest' });
    composeRef.current?.querySelector('textarea')?.focus({ preventScroll: true });
  }

  async function handleSendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedThreadId || isSubmitting || problems.check({ reply: !messageDraft.trim() && 'Mesajınızı yazın.' })) return;

    setIsSubmitting(true);
    setNotice(null);

    try {
      await read('/api/office/team/messages', post({ threadId: selectedThreadId, body: messageDraft.trim() }));
      setDrafts((all) => ({ ...all, [selectedThreadId]: '' }));
      await loadMessages(selectedThreadId).catch((problem: Error) => setLoadError(problem.message));
    } catch (problem) {
      problems.check({ reply: (problem as Error).message });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleConvertMessageToTask(message: TeamMessage) {
    if (!selectedThreadId) {
      return;
    }

    setNotice(null);
    setIsSubmitting(true);

    try {
      const text = readableBody(message).trim();
      const titleSource = text.split('\n')[0].trim();
      const title = titleSource.length > 80 ? `${titleSource.slice(0, 77)}...` : titleSource;

      await read('/api/office/team/tasks', post({
        messageId: message.id,
        threadId: selectedThreadId,
        title: title.length < 3 ? 'Mesajdan oluşturulan görev' : title,
        description: message.body,
        priority: 'normal',
        assignedTo: currentMember?.id,
      }));
      setNotice({ text: 'Görevlerinize eklendi.', tasks: true });
    } catch (problem) {
      setNotice({ error: true, text: (problem as Error).message });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Ekip Mesajlaşma Merkezi</CardTitle>
              <p className="mt-1 text-sm text-slate-500">Bir kişiye, bir role veya tüm ofise yazın</p>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600">
                {activeRole === 'lawyer' ? 'Avukat' : 'Asistan'}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void reload()}
                disabled={isLoading || isSubmitting}
              >
                Yenile
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {loadError && (
            <p role="alert" className="text-sm text-red-700">
              {loadError} <button type="button" className="min-h-[44px] underline" onClick={() => void reload()}>Tekrar dene</button>
            </p>
          )}
          {/* ANA DÜZEN: SOL / ORTA / SAĞ */}
          <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)_360px]">
            {/* SOL PANEL: SOHBETLER */}
            <div className="rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2.5">
                <div>
                  <p className="text-sm font-medium text-slate-800">Sohbetler</p>
                  <p className="text-xs text-slate-500">Tüm konuşmalar</p>
                </div>
                <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600">
                  {threads.length}
                </span>
              </div>

              <ul className="max-h-[680px] space-y-1.5 overflow-y-auto p-2">
                {isLoading && threads.length === 0 ? (
                  <li className="rounded-md border border-slate-200 bg-white p-3 text-sm text-slate-500">Yükleniyor...</li>
                ) : threads.length === 0 ? (
                  <li className="rounded-md border border-dashed border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
                    Henüz sohbet yok.
                  </li>
                ) : (
                  threads.map((thread) => {
                    const isSelected = selectedThreadId === thread.id;
                    const threadName = getThreadDisplayName(thread);

                    return (
                      <li key={thread.id}>
                        <button
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => openThread(thread.id)}
                          className={
                            isSelected
                              ? 'w-full rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-left text-sm shadow-sm'
                              : 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-left text-sm hover:bg-slate-50'
                          }
                        >
                          <div className="flex items-start gap-2">
                            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-[11px] font-semibold text-slate-600">
                              {thread.thread_type === 'direct'
                                ? 'K'
                                : thread.thread_type === 'role'
                                  ? '#'
                                  : thread.thread_type === 'broadcast'
                                    ? '📣'
                                    : 'G'}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="truncate font-medium text-slate-800">{threadName}</p>
                                {(thread.unread_count ?? 0) > 0 ? (
                                  <span className="rounded-full bg-blue-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                                    {thread.unread_count}
                                  </span>
                                ) : null}
                              </div>

                              <div className="mt-1 flex items-center justify-between gap-2">
                                <span className="text-xs text-slate-500">{getThreadTypeLabel(thread)}</span>
                                <span className="text-[11px] text-slate-400">
                                  {when(thread.last_message_at)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            </div>

            {/* ORTA PANEL: MESAJLAR */}
            <div ref={threadRef} className="flex h-[min(680px,80dvh)] scroll-mt-24 flex-col rounded-xl border border-slate-200 bg-white">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-800">
                    {selectedThread ? getThreadDisplayName(selectedThread) : 'Mesajlar'}
                  </p>
                  <p className="text-xs text-slate-500">
                    {selectedThread ? `${getThreadTypeLabel(selectedThread)} ${shownThreadId === selectedThreadId ? ` · ${messages.length} mesaj` : ''}` : 'Bir sohbet seçin'}
                  </p>
                </div>

                {selectedThread ? (
                  <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600">
                    {getThreadTypeLabel(selectedThread)}
                  </span>
                ) : null}
              </div>

              <div ref={messageBoxRef} className="flex-1 overflow-y-auto p-3">
                {!selectedThreadId ? (
                  <div className="flex h-full items-center justify-center">
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">
                      <p className="text-sm font-medium text-slate-700">Sohbet seçin</p>
                      <p className="mt-1 text-xs text-slate-500">
                        Sol panelden bir konuşma seçerek mesajları görüntüleyin.
                      </p>
                    </div>
                  </div>
                ) : shownThreadId !== selectedThreadId ? (
                  <p className="p-3 text-sm text-slate-500">{loadError ? 'Mesajlar yüklenemedi.' : 'Mesajlar yükleniyor...'}</p>
                ) : messages.length === 0 ? (
                  <div className="flex h-full items-center justify-center">
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center">
                      <p className="text-sm font-medium text-slate-700">Henüz mesaj yok</p>
                      <p className="mt-1 text-xs text-slate-500">Aşağıdan ilk mesajı gönderin.</p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {messages.length >= limit && limit < 1000 && (
                      <div className="text-center">
                        <Button type="button" size="sm" variant="outline" onClick={() => setLimit(Math.min(1000, limit + 300))}>Daha eski mesajlar</Button>
                      </div>
                    )}
                    {messages.map((message) => {
                      const senderName = memberNameById.get(message.sender_id) ?? 'Kullanıcı';
                      const isOwnMessage = currentMember?.id === message.sender_id;
                      const newsBridge = parseNewsBridgeMessage(message);

                      return (
                        <div key={message.id} className={`flex ${isOwnMessage ? 'justify-end' : 'justify-start'}`}>
                          <div className={`max-w-[86%] ${isOwnMessage ? 'items-end' : 'items-start'} flex flex-col`}>
                            <div
                              className={
                                isOwnMessage
                                  ? 'rounded-2xl rounded-br-md border border-blue-200 bg-blue-50 px-3 py-2 shadow-sm'
                                  : 'rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3 py-2 shadow-sm'
                              }
                            >
                              <div className="mb-1 flex items-center gap-2">
                                <MemberAvatar name={senderName} member={members.find((item) => item.id === message.sender_id)} size={24} />
                                <p className="text-xs font-medium text-slate-800">{senderName}</p>
                              </div>

                              {newsBridge ? (
                                <div className="space-y-2">
                                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-emerald-700">Haber paylaşımı</p>
                                      {newsBridge.categoryPriority ? (
                                        <span className="rounded-full border border-emerald-300 bg-white px-2 py-0.5 text-[10px] text-emerald-700">
                                          {newsBridge.categoryPriority}
                                        </span>
                                      ) : null}
                                    </div>
                                    <p className="mt-1 text-sm font-semibold leading-5 text-slate-900">{newsBridge.title || 'Haber Paylaşımı'}</p>
                                    <p className="mt-1 text-xs text-slate-600">
                                      {newsBridge.source || 'Kaynak belirtilmedi'}
                                      {newsBridge.publishedAt ? ` | ${newsBridge.publishedAt}` : ''}
                                    </p>
                                  </div>

                                  {newsBridge.summaryPoints.length > 0 ? (
                                    <div>
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Özet</p>
                                      <ul className="mt-1 space-y-1 text-sm text-slate-700">
                                        {newsBridge.summaryPoints.slice(0, 3).map((point, index) => (
                                          <li key={`${message.id}-summary-${index}`} className="rounded-lg bg-slate-50 px-2 py-1">
                                            {point}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  ) : null}

                                  {newsBridge.actionPoints.length > 0 ? (
                                    <div>
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Önerilen adımlar</p>
                                      <ul className="mt-1 space-y-1 text-xs text-slate-700">
                                        {newsBridge.actionPoints.slice(0, 3).map((point, index) => (
                                          <li key={`${message.id}-action-${index}`} className="rounded-md border border-slate-200 bg-white px-2 py-1">
                                            {point}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  ) : null}

                                  {newsBridge.impactPoints.length > 0 ? (
                                    <div>
                                      <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Etkilenebilecek dosyalar</p>
                                      <ul className="mt-1 space-y-1 text-xs text-slate-700">
                                        {newsBridge.impactPoints.slice(0, 3).map((point, index) => (
                                          <li key={`${message.id}-impact-${index}`} className="rounded-md border border-slate-200 bg-white px-2 py-1">
                                            {point}
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  ) : null}

                                  <div className="flex flex-wrap gap-2 text-xs">
                                    {newsBridge.workspaces ? (
                                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                                        Alanlar: {newsBridge.workspaces}
                                      </span>
                                    ) : null}
                                    {newsBridge.tags ? (
                                      <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-slate-600">
                                        Etiketler: {newsBridge.tags}
                                      </span>
                                    ) : null}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2">
                                    {/^https?:\/\//i.test(newsBridge.sourceUrl) ? (
                                      <a
                                        href={newsBridge.sourceUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                      >
                                        Kaynağa Git
                                      </a>
                                    ) : null}
                                  </div>
                                </div>
                              ) : (
                                <p className="whitespace-pre-wrap break-words text-sm text-slate-700">{readableBody(message)}</p>
                              )}

                              <div className="mt-1 text-right">
                                <span className="text-[11px] text-slate-400">
                                  {when(message.created_at)}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleConvertMessageToTask(message)}
                              className="mt-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                              disabled={isSubmitting}
                            >
                              Göreve Çevir
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <form onSubmit={handleSendMessage} className="border-t border-slate-200 p-3">
                <div className="flex items-center gap-2">
                  <Input aria-label="Mesaj" {...problems.field('reply')}
                    maxLength={4000}
                    value={messageDraft}
                    onChange={(event) => selectedThreadId && setDrafts((all) => ({ ...all, [selectedThreadId]: event.target.value }))}
                    placeholder={selectedThreadId ? 'Seçili sohbete mesaj yazın...' : 'Önce sohbet seçin'}
                    disabled={!selectedThreadId || isSubmitting}
                  />
                  <Button type="submit" className="shrink-0" disabled={!selectedThreadId || isSubmitting}>
                    Gönder
                  </Button>
                </div>
                {problems.message('reply')}
              </form>
            </div>

            {/* SAĞ PANEL: YENİ SOHBET + EKİP + BİLGİ */}
            <div className="space-y-4">
              <form ref={composeRef} noValidate onSubmit={handleCreateConversation} className="scroll-mt-24 space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-slate-800">Yeni Sohbet / Duyuru</p>
                    <p className="text-xs text-slate-500">Kişi, rol veya tüm ofise gönderim</p>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600">
                    {canBroadcast ? 'Duyuru yapabilirsiniz' : 'Duyuruyu avukat yapar'}
                  </span>
                </div>

                <div className="grid gap-3">
                  <select aria-label="Gönderim şekli"
                    value={composeMode}
                    onChange={(event) => setComposeMode(event.target.value as 'person' | 'role' | 'all')}
                    className="h-10 rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="person">Kişiye Mesaj</option>
                    <option value="role">Role Mesaj</option>
                    <option value="all" disabled={!canBroadcast}>
                      Tüm Ofise Duyuru {canBroadcast ? '' : '(avukat yetkisi gerekir)'}
                    </option>
                  </select>

                  {composeMode === 'person' ? (
                    <select aria-label="Alıcı" {...problems.field('member')}
                      value={targetMemberId}
                      onChange={(event) => setTargetMemberId(event.target.value)}
                      className="h-10 rounded-md border border-input bg-white px-3 text-sm"
                    >
                      {selectableMembers.length === 0 ? <option value="">Ekip üyesi bulunamadı</option> : null}
                      {selectableMembers.map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.fullName} ({member.role === 'assistant' ? 'Asistan' : 'Avukat'})
                        </option>
                      ))}
                    </select>
                  ) : composeMode === 'role' ? (
                    <select aria-label="Alıcı rolü"
                      value={targetRole}
                      onChange={(event) => setTargetRole(event.target.value as 'assistant' | 'lawyer')}
                      className="h-10 rounded-md border border-input bg-white px-3 text-sm"
                    >
                      <option value="assistant">Asistanlar</option>
                      <option value="lawyer">Avukatlar</option>
                    </select>
                  ) : (
                    <Input aria-label="Duyuru başlığı"
                      maxLength={180}
                      value={broadcastTitle}
                      onChange={(event) => setBroadcastTitle(event.target.value)}
                      placeholder="Duyuru başlığı"
                    />
                  )}

                  {composeMode === 'person' && problems.message('member')}

                  <Textarea aria-label="Mesaj metni" {...problems.field('first')}
                    maxLength={composeMode === 'all' ? 3700 : 4000}
                    value={newMessage}
                    onChange={(event) => setNewMessage(event.target.value)}
                    placeholder={composeMode === 'all' ? 'Tüm ofise duyuru mesajı...' : 'İlk mesajınızı yazın...'}
                    required
                  />
                  {problems.message('first')}

                  <Button type="submit" disabled={isSubmitting || isLoading} className="w-full">
                    {isSubmitting ? 'Gönderiliyor...' : composeMode === 'all' ? 'Duyuruyu Gönder' : 'Mesajı Gönder'}
                  </Button>
                </div>
              </form>

              <div className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-sm font-medium text-slate-800">Ekibim</p>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600">
                    {selectableMembers.length} üye
                  </span>
                </div>

                {selectableMembers.length === 0 ? (
                  <p className="text-xs text-slate-500">Görüntülenecek başka ekip üyesi bulunamadı.</p>
                ) : (
                  <ul className="max-h-[300px] space-y-2 overflow-y-auto pr-1">
                    {selectableMembers.map((member) => (
                      <li key={member.id} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <div className="relative shrink-0">
                                <MemberAvatar name={member.fullName} member={member} />
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-slate-900">{member.title} {member.fullName}</p>
                                <p className="text-xs text-slate-600">
                                  {member.role === 'assistant' ? 'Asistan' : 'Avukat'}
                                </p>
                                {member.presence && <PresenceChip presence={member.presence} className="text-slate-700" />}
                                {member.about && <p className="break-words text-xs text-slate-600">{member.about}</p>}
                              </div>
                            </div>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => prepareDirectMessage(member.id)}
                            className="shrink-0"
                          >
                            Mesaj yaz
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

            </div>
          </div>
        </CardContent>
      </Card>
      <div role={notice?.error ? 'alert' : 'status'} className="move-notice">
        {notice && (
          <div data-error={notice.error || undefined}>
            <span>{notice.text}</span>
            {notice.tasks && <Link href="/dashboard/tasks" className="py-2 font-semibold underline">Görevleri aç</Link>}
            <button type="button" onClick={() => setNotice(null)}>Kapat</button>
          </div>
        )}
      </div>
    </div>
  );
}
