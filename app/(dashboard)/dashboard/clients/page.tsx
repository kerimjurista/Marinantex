'use client';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { InviteLink } from '@/components/dashboard/invite-link';
import { searchText } from '@/lib/dashboard/search-text';
import { ClientCaseSelect } from '@/components/dashboard/client-case-select';
import { useFieldErrors } from '@/components/ui/field-errors';

import { useEffect, useMemo, useRef, useState } from 'react';
import { MoveToTrash, TrashLink } from '@/components/dashboard/move-to-trash';
import { useRouter, useSearchParams } from 'next/navigation';
import {useGuest, WorkspaceLink as Link} from '@/components/guest/context';
import type { Route } from 'next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { formatDateTR } from '@/lib/date';

const USERNAME_PATTERN = /^[a-z0-9._]+$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CLIENTS_PER_PAGE = 25;

type ClientItem = {
  id: string;
  fullName: string;
  email: string | null;
  fileNo: string | null;
  publicRefCode: string | null;
  status: 'active' | 'invited' | 'inactive';
  createdAt: string;
  updatedAt: string;
  caseCount: number;
  openCaseCount: number;
  hasPortalAccount?: boolean;
};

type ClientInviteItem = {
  id: string;
  fullName: string | null;
  username: string | null;
  tcIdentity: string | null;
  contactName: string | null;
  phone: string | null;
  partyType: 'plaintiff' | 'defendant' | 'consultant' | null;
  email: string;
  targetRole: 'client';
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
  invitedClientId?: string | null;
  inviteUrl?: string | null;
};

type ActionNote = { text: string; error?: boolean };

type ClientDraftStatus = 'draft' | 'approved' | 'archived';

type ClientDraftItem = {
  id: string;
  action: 'translate_for_client_draft' | 'save_client_draft';
  status: ClientDraftStatus;
  title: string | null;
  content: string;
  contentPreview: string;
  caseId: string | null;
  caseTitle: string | null;
  clientId: string | null;
  clientName: string | null;
  ownerUserId: string;
  ownerName: string | null;
  sourceMessageId: string | null;
  sourceSavedOutputId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export default function ClientsPage() {
  const guest=useGuest();
  const request=guest?.request ?? fetch;
  const [query, setQuery] = useState('');
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteFullName, setInviteFullName] = useState('');
  const [inviteUsername, setInviteUsername] = useState('');
  const [inviteContactName, setInviteContactName] = useState('');
  const [invitePhone, setInvitePhone] = useState('');
  const [invitePartyType, setInvitePartyType] = useState<'' | 'plaintiff' | 'defendant' | 'consultant'>('');
  const [inviteFileNo, setInviteFileNo] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteDays, setInviteDays] = useState(7);
  const [actionMessage, setActionMessage] = useState<ActionNote | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [isSubmittingInvite, setIsSubmittingInvite] = useState(false);
  const [linkedCasesModal, setLinkedCasesModal] = useState<{ clientId: string; fullName: string } | null>(null);
  const [linkedCases, setLinkedCases] = useState<
    Array<{ id: string; title: string; status: string; fileNo: string | null; updatedAt: string; publicRefCode: string }>
  >([]);
  const [isLoadingLinkedCases, setIsLoadingLinkedCases] = useState(false);
  const [linkedCasesError, setLinkedCasesError] = useState<string | null>(null);
  const [messageModalClient, setMessageModalClient] = useState<{ clientId: string; fullName: string; hasPortalAccount: boolean } | null>(null);
  const [messageBody, setMessageBody] = useState('');
  const [messageCaseId, setMessageCaseId] = useState('');
  const [sendAsEmail, setSendAsEmail] = useState(true);
  const [messageAction, setMessageAction] = useState<ActionNote | null>(null);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const [draftStatusFilter, setDraftStatusFilter] = useState<ClientDraftStatus | 'all'>('all');
  const [draftActionMessage, setDraftActionMessage] = useState<string | null>(null);
  const [isUpdatingDraftId, setIsUpdatingDraftId] = useState<string | null>(null);
  const [clientsPage, setClientsPage] = useState(1);
  const [trashMessage, setTrashMessage] = useState('');

  const normalizedInviteUsername = inviteUsername.trim().toLowerCase();
  const normalizedInviteEmail = inviteEmail.trim().toLowerCase();
  const isInviteUsernameProvided = normalizedInviteUsername.length > 0;
  const isInviteUsernameLengthValid = normalizedInviteUsername.length >= 3;
  const isInviteUsernameFormatValid = USERNAME_PATTERN.test(normalizedInviteUsername);
  const isInviteEmailValid = !!guest || EMAIL_PATTERN.test(normalizedInviteEmail);
  const isInviteUsernameValid =
    !isInviteUsernameProvided || (isInviteUsernameLengthValid && isInviteUsernameFormatValid);

  const { data, isLoading, isError, refetch, isFetching } = useQuery<
    {
      canDelete: boolean;
      clients: ClientItem[];
      invites: ClientInviteItem[];
      emailAvailable: boolean;
      activeCaseCount?: number;
    },
    Error
  >({
    queryKey: ['dashboard', 'clients'],
    queryFn: async () => {
      const response = await request('/api/dashboard/clients', { cache: 'no-store' });
      const payload = (await response.json().catch(() => null)) as {
        canDelete?: boolean;
        clients?: ClientItem[];
        invites?: ClientInviteItem[];
        emailAvailable?: boolean;
        activeCaseCount?: number;
      } | null;

      if (!response.ok || !payload?.clients) {
        throw new Error('Müvekkil listesi alınamadı.');
      }

      return {
        canDelete: payload.canDelete === true,
        clients: payload.clients ?? [],
        invites: payload.invites ?? [],
        emailAvailable: payload.emailAvailable ?? false,
        activeCaseCount: payload.activeCaseCount,
      };
    },
    // Dosya açarken eklenen veya düzenlenen müvekkil, sayfa açılınca hemen görünür.
    staleTime: 0,
  });
  const queryClient = useQueryClient();
  /** Listeyi yeniler; müvekkili gösteren öteki sayfalar da açılınca yeniden okur. */
  function refresh() {
    void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'assistant', refetchType: 'none' });
    return refetch();
  }

  const {
    data: draftsPayload,
    isLoading: draftsLoading,
    isError: draftsIsError,
    refetch: refetchDrafts,
    isFetching: draftsIsFetching,
  } = useQuery<
    {
      drafts: ClientDraftItem[];
      summary: { total: number; draft: number; approved: number; archived: number };
      viewerRole: 'lawyer' | 'assistant';
    },
    Error
  >({
    queryKey: ['dashboard', 'clients', 'drafts'],enabled:!guest,
    queryFn: async () => {
      // Durum süzgeci ekranda uygulanır; böylece sayılar seçilen duruma göre sıfırlanmaz.
      const response = await request('/api/dashboard/clients/drafts?limit=200', {
        cache: 'no-store',
      });
      const payload = (await response.json()) as {
        drafts?: ClientDraftItem[];
        summary?: { total: number; draft: number; approved: number; archived: number };
        viewerRole?: 'lawyer' | 'assistant';
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Müvekkil taslakları alınamadı.');
      }
      return {
        drafts: payload.drafts ?? [],
        summary: payload.summary ?? { total: 0, draft: 0, approved: 0, archived: 0 },
        viewerRole: payload.viewerRole ?? 'assistant',
      };
    },
  });

  const clients = useMemo(()=>data?.clients ?? [],[data]);
  // Yeni daveti olan e-postanın süresi dolmuş eski daveti listede tekrar etmez (liste yeniden eskiye sıralı).
  const invites = useMemo(() => (data?.invites ?? []).filter((item, index, all) => item.acceptedAt || all.findIndex((other) => other.email === item.email) === index), [data]);
  const emailAvailable = data?.emailAvailable ?? false;
  const clientDrafts = (draftsPayload?.drafts ?? []).filter((draft) => draftStatusFilter === 'all' || draft.status === draftStatusFilter);
  const draftSummary = draftsPayload?.summary ?? { total: 0, draft: 0, approved: 0, archived: 0 };
  const viewerRole = draftsPayload?.viewerRole ?? 'assistant';

  const stats = useMemo(() => {
    const activeCases = clients.reduce((acc, item) => acc + item.openCaseCount, 0);
    return {
      totalClients: clients.length,
      activeCases: data?.activeCaseCount ?? activeCases,
    };
  }, [clients, data]);

  const filteredClients = useMemo(() => {
    const normalized = searchText(query.trim());
    if (!normalized) {
      return clients;
    }

    return clients.filter((item) => {
      const haystack = searchText(`${item.fullName} ${item.email ?? ''} ${item.fileNo ?? ''} ${item.publicRefCode ?? ''}`);
      return haystack.includes(normalized);
    });
  }, [clients, query]);

  const totalClientPages = Math.max(1, Math.ceil(filteredClients.length / CLIENTS_PER_PAGE));

  useEffect(() => {
    setClientsPage(1);
  }, [query]);

  useEffect(() => {
    setClientsPage((current) => {
      if (current > totalClientPages) {
        return totalClientPages;
      }
      return current;
    });
  }, [totalClientPages]);

  // Ahtapottaki "Müvekkil ekle" bağlantısı.
  const router = useRouter();
  const openInvite = useSearchParams()?.get('openInvite') === '1';
  useEffect(() => {
    if (!openInvite) return;
    setInviteModalOpen(true);
    setActionMessage(null);
    setInviteUrl(null);
    // İşaret adreste kalırsa bağlantıya ikinci tıklama pencereyi açmaz.
    if (guest) window.history.replaceState(null, '', '/dashboard/clients');
    else router.replace('/dashboard/clients', { scroll: false });
  }, [openInvite, guest, router]);

  const paginatedClients = useMemo(() => {
    const start = (clientsPage - 1) * CLIENTS_PER_PAGE;
    return filteredClients.slice(start, start + CLIENTS_PER_PAGE);
  }, [clientsPage, filteredClients]);

  async function updateDraftStatus(draftId: string, status: ClientDraftStatus) {
    setIsUpdatingDraftId(draftId);
    setDraftActionMessage(null);

    try {
      const response = await request('/api/dashboard/clients/drafts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          draftId,
          status,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setDraftActionMessage(payload.error ?? 'Taslak durumu güncellenemedi.');
        return;
      }
      setDraftActionMessage(
        status === 'approved'
          ? 'Avukat taslağı onayladı.'
          : status === 'archived'
            ? 'Taslak arşivlendi.'
            : 'Taslak yeniden düzenleme moduna alındı.',
      );
      await refetchDrafts();
    } catch {
      setDraftActionMessage('Taslak durumu güncellenirken ağ hatası oluştu.');
    } finally {
      setIsUpdatingDraftId(null);
    }
  }

  const linkedCasesRequest = useRef(0);
  async function openClientCases(clientId: string, fullName: string) {
    // Geç gelen yanıt, bu arada açılan başka müvekkilin penceresine yazılmaz.
    const version = ++linkedCasesRequest.current;
    setLinkedCasesModal({ clientId, fullName });
    setLinkedCases([]);
    setIsLoadingLinkedCases(true);
    setLinkedCasesError(null);

    try {
      const response = await request(`/api/dashboard/clients/${clientId}/cases`, { cache: 'no-store' });
      const payload = (await response.json()) as {
        items?: Array<{ id: string; title: string; status: string; fileNo: string | null; updatedAt: string; publicRefCode: string }>;
        error?: string;
      };
      if (version !== linkedCasesRequest.current) return;

      if (!response.ok) {
        setLinkedCasesError(payload.error ?? 'Müvekkil dosyaları alınamadı.');
        return;
      }

      setLinkedCases(payload.items ?? []);
    } catch {
      if (version === linkedCasesRequest.current) setLinkedCasesError('Dosyalar açılamadı. Bağlantınızı kontrol edip yeniden deneyin.');
    } finally {
      if (version === linkedCasesRequest.current) setIsLoadingLinkedCases(false);
    }
  }

  const problems = useFieldErrors();
  function closeLinkedCases() {
    linkedCasesRequest.current++;
    setLinkedCasesModal(null);
    setLinkedCases([]);
    setLinkedCasesError(null);
  }
  function closeMessage() {
    problems.check();
    setMessageModalClient(null);
    setMessageBody('');
    setMessageCaseId('');
    setSendAsEmail(true);
    setMessageAction(null);
  }
  async function submitClientMessage() {
    if (!messageModalClient) return;
    if (problems.check({ message: !messageBody.trim() && 'Mesaj metni boş olamaz.' })) return;

    setIsSendingMessage(true);
    setMessageAction(null);

    try {
      const response = await request(`/api/dashboard/clients/${messageModalClient.clientId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: messageBody.trim(),
          caseId: messageCaseId.trim() || undefined,
          sendEmailAlso: emailAvailable && sendAsEmail,
        }),
      });

      const payload = (await response.json()) as {
        message?: { status?: 'pending' | 'sent' | 'failed'; emailError?: string | null };
        error?: string;
      };

      if (!response.ok) {
        setMessageAction({ error: true, text: payload.error ?? 'Mesaj gönderilemedi.' });
        return;
      }

      const status = payload.message?.status ?? 'pending';
      setMessageAction({
        error: status === 'failed',
        text: status === 'failed'
          ? `Mesaj kaydedildi ama e-posta gönderilemedi: ${payload.message?.emailError ?? 'Nedeni bilinmiyor.'}`
          : status !== 'sent'
            ? 'Mesaj beklemeye alındı.'
            : messageModalClient.hasPortalAccount
              ? 'Mesaj gönderildi. Müvekkil portalda görür.'
              : 'Mesaj kaydedildi. Müvekkil portal hesabını açınca görür.',
      });
      setMessageBody('');
      setMessageCaseId('');
    } catch {
      setMessageAction({ error: true, text: 'Mesaj gönderilemedi. Bağlantınızı kontrol edip yeniden deneyin.' });
    } finally {
      setIsSendingMessage(false);
    }
  }

  async function submitClientInvite() {
    if (
      problems.check({
        name: inviteFullName.trim().length < 3 && 'Ad soyad en az 3 karakter olmalı.',
        username: !isInviteUsernameValid && 'Kullanıcı adı sadece a-z, 0-9, . ve _ içerebilir; girildiyse en az 3 karakter olmalı.',
        email: !isInviteEmailValid && 'Geçerli bir e-posta girin.',
      })
    ) return;

    setIsSubmittingInvite(true);
    setActionMessage(null);
    setInviteUrl(null);

    try {
      const response = await request('/api/dashboard/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: inviteFullName.trim(),
          username: normalizedInviteUsername || undefined,
          contactName: inviteContactName.trim() || undefined,
          phone: invitePhone.trim() || undefined,
          partyType: invitePartyType || undefined,
          fileNo: inviteFileNo.trim() || undefined,
          email: normalizedInviteEmail,
          expiresInDays: inviteDays,
        }),
      });

      const payload = (await response.json()) as { error?: string; inviteUrl?: string };
      if (!response.ok) {
        setActionMessage({ error: true, text: payload.error ?? 'Müvekkil daveti oluşturulamadı.' });
        return;
      }

      if (guest) {
        setInviteModalOpen(false);
        setTrashMessage('Örnek müvekkil kaydedildi.');
      } else setActionMessage({ text: 'Müvekkil daveti oluşturuldu.' });
      setInviteUrl(payload.inviteUrl ?? null);
      setInviteFullName('');
      setInviteUsername('');
      setInviteContactName('');
      setInvitePhone('');
      setInvitePartyType('');
      setInviteFileNo('');
      setInviteEmail('');
      setInviteDays(7);
      setQuery('');
      await refresh();
    } catch {
      setActionMessage({ error: true, text: 'Davet oluşturulamadı. Bağlantınızı kontrol edip yeniden deneyin.' });
    } finally {
      setIsSubmittingInvite(false);
    }
  }

  function closeInviteModal() {
    problems.check();
    setInviteModalOpen(false);
    setInviteFullName('');
    setInviteUsername('');
    setInviteContactName('');
    setInvitePhone('');
    setInvitePartyType('');
    setInviteFileNo('');
    setInviteEmail('');
    setInviteDays(7);
    setActionMessage(null);
    setInviteUrl(null);
  }

  return (
    <div className="space-y-4 text-[var(--text)]">
      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <CardTitle>Müvekkil Yönetimi</CardTitle>
              <p className="text-sm text-slate-500">Müvekkil kayıtlarını ve ilgili dosyaları inceleyin.</p>
              <div className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white p-1">
                <Link href={'/dashboard/clients' as Route}>
                  <span className="inline-flex h-8 items-center rounded-full bg-slate-900 px-3 text-xs font-semibold text-white">
                    Müvekkiller
                  </span>
                </Link>
                <Link href={'/dashboard/cases' as Route}>
                  <span className="inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">
                    Dosyalar
                  </span>
                </Link>
              </div>
            </div>
            <div className="min-w-[260px] space-y-1">
              <Button
                type="button"
                onClick={() => {
                  setInviteModalOpen(true);
                  setActionMessage(null);
                  setInviteUrl(null);
                }}
                className="h-12 w-full justify-center rounded-xl border border-blue-700 bg-gradient-to-r from-blue-600 to-blue-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:from-blue-700 hover:to-blue-800"
              >
                <span className="inline-flex items-center gap-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/20 text-sm font-bold">+</span>
                  Yeni Müvekkil Ekle
                </span>
              </Button>
              {!guest && <TrashLink tab="muvekkiller" className="h-11 w-full rounded-xl" />}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              <p className="text-xs text-slate-500">Toplam Müvekkil</p>
              <p className="text-xl font-semibold text-slate-900">{isLoading ? '...' : stats.totalClients}</p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
              <p className="text-xs text-blue-700">Aktif Dosya</p>
              <p className="text-xl font-semibold text-blue-900">{isLoading ? '...' : stats.activeCases}</p>
            </div>

          </div>

          <p role="status" className={trashMessage ? 'text-sm font-medium text-slate-900' : 'sr-only'}>{trashMessage}</p>

          <Input aria-label="Müvekkil ara"
            placeholder="Ad, e-posta veya dosya no ara"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />

          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : isError && !data ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
              Müvekkiller açılamadı. Bağlantınızı kontrol edip yeniden deneyin.
              <Button type="button" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Tekrar dene</Button>
            </div>
          ) : (
            <>
              {isError && (
                <p role="alert" className="text-sm text-red-700">
                  Liste yenilenemedi; son okunan hâli görünüyor.{' '}
                  <button type="button" className="py-2 font-semibold underline" onClick={() => void refetch()}>Tekrar dene</button>
                </p>
              )}
              <div className="overflow-x-auto rounded-md border border-border">
                <table className="card-table min-w-full text-sm">
                  <thead className="bg-slate-50 text-left">
                    <tr>
                      <th className="px-4 py-3">Müvekkil</th>
                      <th className="px-4 py-3">Dosya</th>
                      <th className="px-4 py-3">Referans</th>
                      <th className="px-4 py-3">Durum</th>
                      <th className="px-4 py-3">Son Güncelleme</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredClients.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-8 text-center text-sm text-slate-500">
                          {clients.length === 0
                            ? <>Henüz müvekkil yok. <button type="button" className="inline-block py-2 underline" onClick={()=>setInviteModalOpen(true)}>Müvekkil ekle</button></>
                            : <>Bu aramaya uyan müvekkil yok. <button type="button" className="inline-block py-2 underline" onClick={()=>setQuery('')}>Aramayı temizle</button></>}
                        </td>
                      </tr>
                    ) : (
                      paginatedClients.map((item) => (
                        <tr key={item.id} className="border-t border-border hover:bg-slate-50/60">
                          <td className="px-4 py-3">
                            <Link href={`/dashboard/clients/${item.id}` as Route} className="inline-block py-1 font-medium text-blue-700 [overflow-wrap:anywhere] hover:underline">
                              {item.fullName}
                            </Link>
                            {item.email&&item.email!=='-'&&<p className="text-xs text-slate-500 [overflow-wrap:anywhere]">{item.email}</p>}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1">
                              <Badge variant="blue">Toplam: {item.caseCount}</Badge>
                              <Badge variant={item.openCaseCount > 0 ? 'orange' : 'muted'}>
                                Açık: {item.openCaseCount}
                              </Badge>
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => openClientCases(item.id, item.fullName)}
                              >
                                Dosyaları gör
                              </Button>
                              {!guest&&<Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setMessageModalClient({ clientId: item.id, fullName: item.fullName, hasPortalAccount: item.hasPortalAccount === true });
                                  setMessageAction(null);
                                  setMessageBody('');
                                  setMessageCaseId('');
                                  setSendAsEmail(true);
                                }}
                              >
                                Mesaj gönder
                              </Button>}
                              {!guest && data?.canDelete && <MoveToTrash
                                target={{ kind: 'client', id: item.id, name: item.fullName }}
                                onDone={(message) => { setTrashMessage(message); void refresh(); }}
                              />}
                            </div>
                          </td>
                          <td className="card-hide px-4 py-3">
                            <div className="space-y-1 text-xs text-slate-600">
                              <p>Müvekkil kodu · {item.publicRefCode ?? '-'}</p>
                              <p>Dosya No: {item.fileNo || '-'}</p>
                            </div>
                          </td>
                          <td data-label="Durum" className="px-4 py-3">
                            <div className="flex flex-col items-start gap-1">
                              <Badge variant={item.status === 'invited' ? 'orange' : item.status === 'inactive' ? 'muted' : 'blue'}>
                                {item.status === 'invited' ? 'Davet bekliyor' : item.status === 'inactive' ? 'Pasif' : 'Aktif müvekkil'}
                              </Badge>

                            </div>
                          </td>
                          <td className="card-hide px-4 py-3 text-slate-600" suppressHydrationWarning>
                            {formatDateTR(item.updatedAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {filteredClients.length > 0 ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                  <span>
                    Gösterilen: {paginatedClients.length} / {filteredClients.length}
                  </span>
                  {totalClientPages > 1 ? <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={clientsPage <= 1}
                      onClick={() => setClientsPage((current) => Math.max(1, current - 1))}
                    >
                      Önceki
                    </Button>
                    <span>
                      Sayfa {clientsPage} / {totalClientPages}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={clientsPage >= totalClientPages}
                      onClick={() => setClientsPage((current) => Math.min(totalClientPages, current + 1))}
                    >
                      Sonraki
                    </Button>
                  </div> : null}
                </div>
              ) : null}
              {invites.length>0&&<details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">Müvekkil davetleri · {invites.length}</summary>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Son Müvekkil Davetleri</p>
                  <Button type="button" variant="outline" size="sm" disabled={isFetching} onClick={() => refetch()}>
                    Yenile
                  </Button>
                </div>
                {invites.length === 0 ? (
                  <p className="text-xs text-slate-500">Henüz müvekkil daveti oluşturulmadı.</p>
                ) : (
                  <ul className="max-h-[480px] space-y-2 overflow-y-auto text-xs">
                    {invites.map((invite) => (
                      <li
                        key={invite.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2"
                      >
                        <div>
                          <p className="font-medium text-slate-700">{invite.fullName ?? invite.email}</p>
                          <p className="text-slate-600">
                            {invite.username ? `@${invite.username} - ${invite.email}` : invite.email}
                          </p>
                          {invite.tcIdentity || invite.contactName || invite.phone || invite.partyType ? (
                            <p className="text-slate-500">
                              {invite.tcIdentity ? `TC/VKN: ${invite.tcIdentity}` : null}
                              {invite.tcIdentity && (invite.contactName || invite.phone || invite.partyType)
                                ? ' - '
                                : null}
                              {invite.contactName ? `İletişim: ${invite.contactName}` : null}
                              {invite.contactName && (invite.phone || invite.partyType) ? ' - ' : null}
                              {invite.phone ? `Tel: ${invite.phone}` : null}
                              {invite.phone && invite.partyType ? ' - ' : null}
                              {invite.partyType
                                ? invite.partyType === 'plaintiff'
                                  ? 'Davacı'
                                  : invite.partyType === 'defendant'
                                    ? 'Davalı'
                                    : 'Danışan'
                                : null}
                            </p>
                          ) : null}
                          <p className="text-slate-500" suppressHydrationWarning>
                            Oluşturma: {formatDateTR(invite.createdAt)} - Son: {formatDateTR(invite.expiresAt)}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {invite.inviteUrl ? <InviteLink path={invite.inviteUrl} /> : null}
                          {!guest && !invite.acceptedAt && !invite.inviteUrl ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setInviteFullName(invite.fullName ?? '');
                                setInviteEmail(invite.email);
                                setActionMessage(null);
                                setInviteUrl(null);
                                setInviteModalOpen(true);
                              }}
                            >
                              Yeniden davet et
                            </Button>
                          ) : null}
                          <Badge variant={invite.acceptedAt ? 'blue' : invite.inviteUrl || guest ? 'orange' : 'muted'}>
                            {invite.acceptedAt ? 'Kabul edildi' : invite.inviteUrl || guest ? 'Beklemede' : 'Süresi doldu'}
                          </Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </details>}

              {!guest&&(draftSummary.total>0||draftStatusFilter!=='all'||draftsIsError)&&<div className="rounded-md border border-blue-200 bg-blue-50 p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-blue-700">
                      Müvekkil Taslakları (AI)
                    </p>
                    <p className="text-xs text-blue-700/80">
                      Gönderim için avukat onayı gerekir.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select aria-label="Taslak durumu"
                      value={draftStatusFilter}
                      onChange={(event) => setDraftStatusFilter(event.target.value as ClientDraftStatus | 'all')}
                      className="h-8 rounded-md border border-blue-200 bg-white px-2 text-xs text-slate-700"
                    >
                      <option value="all">Tüm durumlar</option>
                      <option value="draft">Taslak</option>
                      <option value="approved">Onaylı</option>
                      <option value="archived">Arşiv</option>
                    </select>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={draftsIsFetching}
                      onClick={() => refetchDrafts()}
                    >
                      Yenile
                    </Button>
                  </div>
                </div>

                <div className="mb-2 flex flex-wrap gap-2 text-xs">
                  <Badge variant="blue">Toplam: {draftSummary.total}</Badge>
                  <Badge variant="orange">Taslak: {draftSummary.draft}</Badge>
                  <Badge variant="blue">Onaylı: {draftSummary.approved}</Badge>
                  <Badge variant="muted">Arşiv: {draftSummary.archived}</Badge>
                </div>

                {draftActionMessage ? <p className="mb-2 text-xs text-blue-800">{draftActionMessage}</p> : null}

                {draftsLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-16 w-full" />
                    <Skeleton className="h-16 w-full" />
                  </div>
                ) : draftsIsError ? (
                  <p role="alert" className="text-xs text-red-700">Taslaklar açılamadı. “Yenile” ile yeniden deneyin.</p>
                ) : clientDrafts.length === 0 ? (
                  <p className="text-xs text-blue-800/80">Bu filtrede gösterilecek taslak bulunmuyor.</p>
                ) : (
                  <ul className="max-h-[640px] space-y-2 overflow-y-auto text-xs">
                    {clientDrafts.map((draft) => (
                      <li key={draft.id} className="rounded-md border border-blue-100 bg-white px-3 py-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-medium text-slate-900">{draft.title ?? 'Müvekkil Taslağı'}</p>
                            <p className="text-slate-600">
                              {draft.clientName ?? 'Müvekkil bağlanmamış'}{' '}
                              {draft.caseTitle ? ` - ${draft.caseTitle}` : ''}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge
                              variant={
                                draft.status === 'approved' ? 'blue' : draft.status === 'archived' ? 'muted' : 'orange'
                              }
                            >
                              {draft.status === 'approved'
                                ? 'Onaylı'
                                : draft.status === 'archived'
                                  ? 'Arşiv'
                                  : 'Taslak'}
                            </Badge>
                            <Badge variant="muted">
                              {draft.action === 'translate_for_client_draft' ? 'Sadeleştirme' : 'Kayıt'}
                            </Badge>
                          </div>
                        </div>

                        <p className="mt-1 whitespace-pre-wrap text-slate-700">{draft.contentPreview}{draft.content.length > draft.contentPreview.length && '…'}</p>
                        {draft.content.length > draft.contentPreview.length && (
                          <details className="mt-1">
                            <summary className="cursor-pointer py-1 font-semibold text-slate-800">Tamamını oku</summary>
                            <p className="whitespace-pre-wrap text-slate-700">{draft.content}</p>
                          </details>
                        )}
                        <div className="mt-1 text-[11px] text-slate-500" suppressHydrationWarning>
                          Oluşturma: {formatDateTR(draft.createdAt)} - Güncelleme: {formatDateTR(draft.updatedAt)}
                        </div>
                        {draft.ownerName && <div className="mt-1 text-[11px] text-slate-500">Oluşturan: {draft.ownerName}</div>}

                        <div className="mt-2 flex flex-wrap gap-2">
                          {viewerRole === 'lawyer' && draft.status !== 'approved' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isUpdatingDraftId === draft.id}
                              onClick={() => updateDraftStatus(draft.id, 'approved')}
                            >
                              Avukat Onayı Ver
                            </Button>
                          )}
                          {draft.status === 'approved' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isUpdatingDraftId === draft.id}
                              onClick={() => updateDraftStatus(draft.id, 'draft')}
                            >
                              Tekrar Taslak
                            </Button>
                          )}
                          {draft.status !== 'archived' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={isUpdatingDraftId === draft.id}
                              onClick={() => updateDraftStatus(draft.id, 'archived')}
                            >
                              Arşivle
                            </Button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>}
            </>
          )}
        </CardContent>
      </Card>

      {inviteModalOpen ? (
        <WorkspaceDialog label="Müvekkil ekle" close={closeInviteModal} busy={isSubmittingInvite} keepInput={Boolean(inviteFullName.trim() || inviteEmail.trim())}>
              <form noValidate onSubmit={(event) => { event.preventDefault(); if (!isSubmittingInvite) void submitClientInvite(); }} className="max-h-[90dvh] overflow-auto w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl">
                {guest?<h2>Kurgusal müvekkil ekle</h2>:<><h2 className="text-base font-semibold text-slate-900">Müvekkil Daveti Oluştur</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Müvekkil kaydı açılır ve portal için davet bağlantısı hazırlanır.
                </p>

                </>}<div className="mt-3 space-y-3">
                  <div>
                    <label htmlFor="invite-full-name" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                      Ad Soyad
                    </label>
                    <Input id="invite-full-name" autoFocus maxLength={120} {...problems.field('name')}
                      value={inviteFullName}
                      onChange={(event) => setInviteFullName(event.target.value)}
                      placeholder="Örn. Ayşe Yılmaz"
                    />
                    {problems.message('name')}
                  </div>
                  {!guest&&<><div>
                    <label htmlFor="invite-username" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                      Kullanıcı Adı (Opsiyonel)
                    </label>
                    <Input id="invite-username" maxLength={40} {...problems.field('username')}
                      value={inviteUsername}
                      onChange={(event) => setInviteUsername(event.target.value.toLowerCase())}
                      placeholder="ayseyilmaz"
                    />
                    {problems.message('username') ?? (isInviteUsernameProvided && !isInviteUsernameValid ? (
                      <p className="mt-1 text-xs text-orange-600">Sadece a-z, 0-9, . ve _ kullanın; minimum 3 karakter.</p>
                    ) : null)}
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">

                    <div>
                      <label htmlFor="invite-contact-name" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                        İletişim Kişisi (Opsiyonel)
                      </label>
                      <Input id="invite-contact-name" maxLength={120}
                        value={inviteContactName}
                        onChange={(event) => setInviteContactName(event.target.value)}
                        placeholder="Örn. Mehmet Kaya"
                      />
                    </div>
                    <div>
                      <label htmlFor="invite-phone" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                        Telefon (Opsiyonel)
                      </label>
                      <Input id="invite-phone" type="tel" maxLength={40}
                        value={invitePhone}
                        onChange={(event) => setInvitePhone(event.target.value)}
                        placeholder="05xx xxx xx xx"
                      />
                    </div>
                    <div>
                      <label htmlFor="invite-file-no" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                        Dosya No (Opsiyonel)
                      </label>
                      <Input id="invite-file-no" maxLength={64}
                        value={inviteFileNo}
                        onChange={(event) => setInviteFileNo(event.target.value)}
                        placeholder="Örn. 2026/145"
                      />
                    </div>
                    <div>
                      <label htmlFor="invite-party-type" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                        Taraf Tipi (Opsiyonel)
                      </label>
                      <select id="invite-party-type"
                        value={invitePartyType}
                        onChange={(event) =>
                          setInvitePartyType(event.target.value as '' | 'plaintiff' | 'defendant' | 'consultant')
                        }
                        className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                      >
                        <option value="">Belirtilmedi</option>
                        <option value="plaintiff">Davacı</option>
                        <option value="defendant">Davalı</option>
                        <option value="consultant">Danışan</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="invite-email" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">E-Posta</label>
                    <Input id="invite-email" {...problems.field('email')}
                      type="email"
                      autoComplete="off" maxLength={254}
                      value={inviteEmail}
                      onChange={(event) => setInviteEmail(event.target.value)}
                      placeholder="ornek@domain.com"
                    />
                    {problems.message('email') ?? (inviteEmail.trim().length > 0 && !isInviteEmailValid ? (
                      <p className="mt-1 text-xs text-orange-600">Geçerli bir e-posta formatı girin.</p>
                    ) : null)}
                  </div>
                  <div>
                    <label htmlFor="invite-days" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                      Geçerlilik (Gün)
                    </label>
                    <select id="invite-days"
                      value={inviteDays}
                      onChange={(event) => setInviteDays(Number(event.target.value))}
                      className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                    >
                      <option value={3}>3 gün</option>
                      <option value={7}>7 gün</option>
                      <option value={14}>14 gün</option>
                      <option value={30}>30 gün</option>
                    </select>
                  </div>
                </>}</div>

                {actionMessage ? <p role={actionMessage.error ? 'alert' : 'status'} className={'mt-3 text-sm ' + (actionMessage.error ? 'text-red-700' : 'text-slate-700')}>{actionMessage.text}</p> : null}
                {inviteUrl ? (
                  <div className="mt-2 rounded-md border border-blue-200 bg-blue-50 p-2 text-xs text-blue-700">
                    <p className="mb-1">E-posta otomatik gönderilmez. Bağlantıyı kopyalayıp müvekkile iletin.</p>
                    <InviteLink path={inviteUrl} />
                  </div>
                ) : null}

                <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap justify-end gap-2 border-t bg-white py-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeInviteModal}
                  >
                    Kapat
                  </Button>
                  <Button
                    type="submit"
                    className="bg-gradient-to-r from-blue-700 to-slate-900 text-white hover:from-blue-800 hover:to-slate-950"
                    disabled={isSubmittingInvite}
                  >
                    {isSubmittingInvite ? 'Kaydediliyor…' : guest ? 'Kaydet' : 'Davet Oluştur'}
                  </Button>
                </div>
              </form>
        </WorkspaceDialog>
      ) : null}

      {linkedCasesModal ? (
        <WorkspaceDialog label="Bağlı dosyalar" close={closeLinkedCases}>
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">{linkedCasesModal.fullName} - Bağlı Dosyalar</h2>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeLinkedCases}
              >
                Kapat
              </Button>
            </div>

            {isLoadingLinkedCases ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : linkedCasesError ? (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
                {linkedCasesError}
                <Button type="button" variant="outline" size="sm" onClick={() => void openClientCases(linkedCasesModal.clientId, linkedCasesModal.fullName)}>Tekrar dene</Button>
              </div>
            ) : linkedCases.length === 0 ? (
              <p className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                Bu müvekkile bağlı dosya bulunamadı.
              </p>
            ) : (
              <ul className="max-h-[360px] space-y-2 overflow-y-auto">
                {linkedCases.map((item) => (
                  <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-slate-900">{item.title}</p>
                        <p className="text-xs text-slate-600">
                          {[item.publicRefCode && `Ref: ${item.publicRefCode}`, `Dosya No: ${item.fileNo || '-'}`].filter(Boolean).join(' · ')}
                        </p>
                        <p className="text-xs text-slate-500" suppressHydrationWarning>
                          Son güncelleme: {formatDateTR(item.updatedAt)}
                        </p>
                      </div>
                      <Link
                        href={`/dashboard/cases/${item.id}` as Route}
                        className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-white px-3 text-xs font-medium text-slate-700 hover:bg-muted"
                      >
                        Dosyaya Git
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </WorkspaceDialog>
      ) : null}

      {messageModalClient ? (
        <WorkspaceDialog label="Mesaj gönder" close={closeMessage} busy={isSendingMessage} keepInput={Boolean(messageBody.trim())}>
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-4 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">{messageModalClient.fullName} - Mesaj Gönder</h2>
            <p className="mt-1 text-xs text-slate-600">{messageModalClient.hasPortalAccount ? 'Müvekkil mesajı portalın Mesajlar sayfasında görür ve oradan yanıtlar.' : 'Müvekkilin henüz portal hesabı yok. Mesajı, davet bağlantısıyla hesabını açınca görür.'}{emailAvailable ? ' İsterseniz e-posta olarak da gönderilir.' : ''}</p>

            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="message-case-id" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Dosya (isteğe bağlı)</label>
                <ClientCaseSelect id="message-case-id" clientId={messageModalClient.clientId} value={messageCaseId} onChange={setMessageCaseId} request={request} />
              </div>
              <div>
                <label htmlFor="message-body" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Mesaj</label>
                <textarea id="message-body" maxLength={5000} {...problems.field('message')}
                  value={messageBody}
                  onChange={(event) => setMessageBody(event.target.value)}
                  className="min-h-[120px] w-full rounded-md border border-input px-3 py-2 text-sm"
                  placeholder="Müvekkile iletilecek mesaj..."
                />
                {problems.message('message')}
              </div>
              {emailAvailable ? <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={sendAsEmail} onChange={(event) => setSendAsEmail(event.target.checked)} />
                E-posta olarak da gönder
              </label> : null}
            </div>

            {messageAction ? <p role={messageAction.error ? 'alert' : 'status'} className={'mt-2 text-sm ' + (messageAction.error ? 'text-red-700' : 'text-slate-700')}>{messageAction.text}</p> : null}

            <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap justify-end gap-2 border-t bg-white py-3">
              <Button
                type="button"
                variant="outline"
                onClick={closeMessage}
              >
                Kapat
              </Button>
              <Button type="button" disabled={isSendingMessage} onClick={submitClientMessage}>
                {isSendingMessage ? 'Gönderiliyor...' : 'Mesaj Gönder'}
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      ) : null}
    </div>
  );
}



