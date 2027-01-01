'use client';

import { displayPortalText } from '@/lib/portal/display-text';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ClientEditDialog } from '@/components/dashboard/client-edit-dialog';
import { MoveToTrash } from '@/components/dashboard/move-to-trash';
import type { Route } from 'next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

import { Skeleton } from '@/components/ui/skeleton';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Badge } from '@/components/ui/badge';
import { formatDateTimeTR, formatDateTR } from '@/lib/date';

type ClientDetail = {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  partyType: 'plaintiff' | 'defendant' | 'consultant' | null;
  fileNo: string | null;
  publicRefCode: string | null;
  status: 'active' | 'invited' | 'inactive';
  profileId: string | null;
  createdAt: string;
  updatedAt: string;
};

type LinkedCase = {
  id: string;
  title: string;
  status: 'open' | 'in_progress' | 'closed' | 'archived';
  fileNo: string | null;
  updatedAt: string;
};

type ClientMessage = {
  id: string;
  publicRefCode: string;
  body: string;
  caseId: string | null;
  fromClient: boolean;
  status: 'pending' | 'sent' | 'failed';
  createdAt: string;
  deliveries: Array<{
    id: string;
    channel: 'in_app' | 'email' | 'whatsapp';
    status: 'pending' | 'sent' | 'failed';
    errorMessage: string | null;
  }>;
};

function partyTypeLabel(value: ClientDetail['partyType']) {
  if (value === 'plaintiff') return 'Davacı';
  if (value === 'defendant') return 'Davalı';
  if (value === 'consultant') return 'Danışan';
  return '-';
}

export function ClientDetailWorkspace({ clientId }: { clientId: string }) {
  const [messageBody, setMessageBody] = useState('');
  const [messageCaseId, setMessageCaseId] = useState('');
  const [sendEmailAlso, setSendEmailAlso] = useState(true);
  const [actionMessage, setActionMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [trashMessage, setTrashMessage] = useState('');
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isLoading, isError, error, isFetching, refetch } = useQuery<
    { client: ClientDetail; linkedCases: LinkedCase[]; canDelete: boolean; emailAvailable: boolean },
    Error
  >({
    queryKey: ['dashboard', 'client-detail', clientId],
    queryFn: async () => {
      const response = await fetch(`/api/dashboard/clients/${clientId}`, { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as {
        client?: ClientDetail;
        linkedCases?: LinkedCase[];
        canDelete?: boolean;
        emailAvailable?: boolean;
        error?: string;
      };

      if (!response.ok || !payload.client) {
        throw new Error(payload.error ?? 'Müvekkil detayı alınamadı.');
      }

      return {
        client: payload.client,
        linkedCases: payload.linkedCases ?? [],
        canDelete: payload.canDelete === true,
        emailAvailable: payload.emailAvailable ?? false,
      };
    },
    staleTime: 0,
  });

  const {
    data: messagePayload,
    isLoading: messageLoading,
    isError: messageIsError,
    refetch: refetchMessages,
  } = useQuery<{ messages: ClientMessage[] }, Error>({
    queryKey: ['dashboard', 'client-detail', clientId, 'messages'],
    queryFn: async () => {
      const response = await fetch(`/api/dashboard/clients/${clientId}/messages`, { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as { messages?: ClientMessage[]; error?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? 'Mesaj geçmişi alınamadı.');
      }

      return {
        messages: payload.messages ?? [],
      };
    },
    // Müvekkilin portaldan yazdığı yanıt sayfa açılınca hemen görünür.
    staleTime: 0,
  });

  const emailAvailable = data?.emailAvailable ?? false;
  const messages = useMemo(() => messagePayload?.messages ?? [], [messagePayload]);

  // Dosya listesindeki "Mesaj" doğrudan mesaj alanını açar; alan veri gelince oluşur.
  const loaded = Boolean(data);
  useEffect(() => {
    if (loaded && window.location.hash === '#mesaj') document.getElementById('message-body')?.focus();
  }, [loaded]);

  const problems = useFieldErrors();
  async function sendMessage() {
    if (problems.check({ message: !messageBody.trim() && 'Mesaj metni boş olamaz.' })) return;

    setIsSending(true);
    setActionMessage(null);

    try {
      const response = await fetch(`/api/dashboard/clients/${clientId}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: messageBody.trim(),
          caseId: messageCaseId.trim() || undefined,
          sendEmailAlso: emailAvailable && sendEmailAlso,
        }),
      });

      const payload = (await response.json()) as {
        message?: { status?: 'pending' | 'sent' | 'failed'; emailError?: string | null };
        error?: string;
      };

      if (!response.ok) {
        setActionMessage({ error: true, text: payload.error ?? 'Mesaj gönderilemedi.' });
        return;
      }

      const status = payload.message?.status ?? 'pending';
      setActionMessage({
        error: status === 'failed',
        text: status === 'failed'
          ? `Mesaj kaydedildi ama e-posta gönderilemedi: ${payload.message?.emailError ?? 'Nedeni bilinmiyor.'}`
          : status !== 'sent'
            ? 'Mesaj beklemeye alındı.'
            : data?.client.profileId
              ? 'Mesaj gönderildi. Müvekkil portalda görür.'
              : 'Mesaj kaydedildi. Müvekkil portal hesabını açınca görür.',
      });

      setMessageBody('');
      setMessageCaseId('');
      await refetchMessages();
    } catch {
      setActionMessage({ error: true, text: 'Mesaj gönderilemedi. Bağlantınızı kontrol edip yeniden deneyin.' });
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold text-slate-900">Müvekkil Bilgileri</h1>
        <Link href={'/dashboard/clients' as Route} className="py-2 text-sm font-medium text-blue-700 hover:underline">
          Listeye Dön
        </Link>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-60 w-full" />
        </div>
      ) : isError && !data ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
          {error instanceof TypeError ? 'Müvekkil açılamadı. Bağlantınızı kontrol edip yeniden deneyin.' : error.message}
          <Button type="button" variant="outline" disabled={isFetching} onClick={() => void refetch()}>Tekrar dene</Button>
        </div>
      ) : data ? (
        <>
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{data.client.fullName}</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => { setTrashMessage(''); setEditing(true); }}>
                    Bilgileri düzenle
                  </Button>
                  {data.canDelete && (
                    <MoveToTrash
                      target={{ kind: 'client', id: clientId, name: data.client.fullName }}
                      onDone={(message, moved) => {
                        if (!moved) return setTrashMessage(message);
                        void queryClient.invalidateQueries({ queryKey: ['dashboard'], refetchType: 'none' });
                        router.push('/dashboard/trash?tur=muvekkiller' as Route);
                      }}
                    />
                  )}
                </div>
              </div>
              {trashMessage && <p role="status" className="text-sm font-medium text-slate-900">{trashMessage}</p>}
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-3 text-sm">
              <div>
                <p className="text-xs text-slate-500">E-Posta</p>
                <p className="break-words font-medium text-slate-800">{data.client.email ?? '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Telefon</p>
                <p className="break-words font-medium text-slate-800">{data.client.phone ?? '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Taraf Tipi</p>
                <p className="break-words font-medium text-slate-800">{partyTypeLabel(data.client.partyType)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Dosya No</p>
                <p className="break-words font-medium text-slate-800">{data.client.fileNo ?? '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Referans Kodu</p>
                <p className="break-words font-medium text-slate-800">{data.client.publicRefCode ?? '-'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Durum</p>
                <Badge variant={data.client.status === 'active' ? 'blue' : data.client.status === 'invited' ? 'orange' : 'muted'}>
                  {data.client.status === 'active' ? 'Aktif' : data.client.status === 'invited' ? 'Davet bekliyor' : data.client.status === 'inactive' ? 'Pasif' : 'Diğer'}
                </Badge>
              </div>
            </CardContent>
          </Card>
          {editing && (
            <ClientEditDialog
              client={data.client}
              close={() => setEditing(false)}
              onSaved={() => {
                setEditing(false);
                setTrashMessage('Müvekkil bilgileri kaydedildi.');
                void refetch();
                void queryClient.invalidateQueries({ queryKey: ['dashboard'], refetchType: 'none' });
              }}
            />
          )}

          <div id="mesaj" className="grid scroll-mt-24 gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Bağlı Dosyalar</CardTitle>
                  <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
                    Yenile
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {data.linkedCases.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Bağlı dosya bulunamadı.{' '}
                    <Link href={('/dashboard/cases?openCase=1&clientId=' + encodeURIComponent(clientId)) as Route} className="underline">Dosya ekle</Link>
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {data.linkedCases.map((item) => (
                      <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-medium text-slate-900">{item.title}</p>
                            <p className="text-xs text-slate-600">Dosya No: {item.fileNo ?? '-'}</p>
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
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Mesaj Gönder</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <label htmlFor="message-case" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Dosya seçimi (isteğe bağlı)</label>
                  <select id="message-case" className="w-full rounded-lg border bg-transparent p-2" value={messageCaseId} onChange={event=>setMessageCaseId(event.target.value)}><option value="">Dosya seçilmedi</option>{data.linkedCases.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select>
                </div>
                <div>
                  <label htmlFor="message-body" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">Mesaj</label>
                  <textarea id="message-body" maxLength={5000} {...problems.field('message')}
                    value={messageBody}
                    onChange={(event) => setMessageBody(event.target.value)}
                    className="min-h-[130px] w-full rounded-md border border-input px-3 py-2 text-sm"
                    placeholder="Müvekkile iletilecek mesajı yazın..."
                  />
                  {problems.message('message')}
                </div>
                <p className="text-xs text-slate-600">{data.client.profileId ? 'Müvekkil mesajı portalın Mesajlar sayfasında görür ve oradan yanıtlar.' : 'Müvekkilin henüz portal hesabı yok. Mesajı, davet bağlantısıyla hesabını açınca görür.'}</p>
                {emailAvailable ? <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="checkbox" checked={sendEmailAlso} onChange={(event) => setSendEmailAlso(event.target.checked)} />
                  E-posta olarak da gönder
                </label> : null}
                {actionMessage ? <p role={actionMessage.error ? 'alert' : 'status'} className={'text-sm ' + (actionMessage.error ? 'text-red-700' : 'text-slate-700')}>{actionMessage.text}</p> : null}
                <div className="flex justify-end">
                  <Button type="button" disabled={isSending} onClick={sendMessage}>
                    {isSending ? 'Gönderiliyor...' : 'Mesaj Gönder'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle>Mesaj Geçmişi</CardTitle>
                <Button type="button" size="sm" variant="outline" onClick={() => refetchMessages()}>
                  Yenile
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {messageLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-16 w-full" />
                  <Skeleton className="h-16 w-full" />
                </div>
              ) : messageIsError && !messagePayload ? (
                <p role="alert" className="text-sm text-red-700">Mesaj geçmişi açılamadı. “Yenile” ile yeniden deneyin.</p>
              ) : messages.length === 0 ? (
                <p className="text-sm text-slate-500">Henüz mesaj yok.</p>
              ) : (
                <ul className="space-y-3">
                  {messages.map((message) => (
                    <li key={message.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        {message.fromClient ? (
                          <Badge variant="success">Müvekkil yazdı</Badge>
                        ) : (
                          <Badge variant={message.status === 'sent' ? 'blue' : message.status === 'failed' ? 'orange' : 'muted'}>
                            {message.status === 'sent' ? 'Gönderildi' : message.status === 'failed' ? 'Başarısız' : 'Beklemede'}
                          </Badge>
                        )}
                        <span className="text-xs text-slate-500">{message.publicRefCode}</span>
                        <span className="text-xs text-slate-500" suppressHydrationWarning>
                          {formatDateTimeTR(message.createdAt)}
                        </span>
                        {message.caseId ? (
                          <Link href={`/dashboard/cases/${message.caseId}` as Route} className="text-xs font-medium text-blue-700 hover:underline">
                            Dosyaya git
                          </Link>
                        ) : null}
                      </div>
                      <p className="whitespace-pre-wrap text-sm text-slate-800">{displayPortalText(message.body)}</p>
                      <div className="mt-2 flex flex-wrap gap-1 text-[11px] text-slate-600">
                        {message.deliveries.map((delivery) => (
                          <span key={delivery.id} className="rounded-full border border-slate-200 bg-white px-2 py-0.5">
                            {{ in_app: 'Uygulama', email: 'E-posta', whatsapp: 'WhatsApp' }[delivery.channel]}: {{ sent: 'gönderildi', failed: 'başarısız', pending: 'beklemede' }[delivery.status]}
                          </span>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      ) : null}
    </div>
  );
}


