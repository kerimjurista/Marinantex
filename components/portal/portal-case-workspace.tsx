'use client';

import { displayPortalText } from '@/lib/portal/display-text';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { formatDateTR } from '@/lib/date';
import { fetchPortalWithSessionRefresh } from '@/lib/portal/client-fetch';

interface PortalCaseWorkspaceProps {
  caseId: string;
}

interface PortalCaseDetailPayload {
  case: {
    id: string;
    title: string;
    status: 'open' | 'in_progress' | 'closed' | 'archived';
    fileNo: string | null;
    updatedAt: string;
  };
}

interface PortalTimelinePayload {
  items: Array<{
    id: string;
    source: 'timeline_event' | 'case_update';
    eventType: string;
    title: string;
    description: string | null;
    createdAt: string;
  }>;
}

interface PortalDocumentsPayload {
  items: Array<{
    id: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    createdAt: string;
    signedUrlPath: string;
    versionCount: number;
  }>;
}

interface PortalMessagesPayload {
  items: Array<{
    id: string;
    body: string;
    createdAt: string;
    isOwnMessage: boolean;
    attachments?: Array<{
      id: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      downloadPath: string;
    }>;
  }>;
}

function getStatusLabel(status: 'open' | 'in_progress' | 'closed' | 'archived') {
  if (status === 'open') return 'Açık';
  if (status === 'in_progress') return 'İlerliyor';
  if (status === 'closed') return 'Kapalı';
  return 'Arşiv';
}

function bytesToHumanSize(input: number) {
  if (!Number.isFinite(input) || input <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = input;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

export function PortalCaseWorkspace({ caseId }: PortalCaseWorkspaceProps) {
  const [downloadState, setDownloadState] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ['portal', 'case', caseId, 'detail'],
    queryFn: async () => {
      const response = await fetchPortalWithSessionRefresh(`/api/portal/cases/${caseId}`, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Dosya detayı alınamadı.');
      }
      return (await response.json()) as PortalCaseDetailPayload;
    },
  });

  const timelineQuery = useQuery({
    queryKey: ['portal', 'case', caseId, 'timeline'],
    queryFn: async () => {
      const response = await fetchPortalWithSessionRefresh(`/api/portal/cases/${caseId}/timeline?limit=10`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error('Timeline alınamadı.');
      }
      return (await response.json()) as PortalTimelinePayload;
    },
  });

  const documentsQuery = useQuery({
    queryKey: ['portal', 'case', caseId, 'documents'],
    queryFn: async () => {
      const response = await fetchPortalWithSessionRefresh(`/api/portal/cases/${caseId}/documents?limit=10`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error('Belge listesi alınamadı.');
      }
      return (await response.json()) as PortalDocumentsPayload;
    },
  });

  const messagesQuery = useQuery({
    queryKey: ['portal', 'case', caseId, 'messages'],
    queryFn: async () => {
      const response = await fetchPortalWithSessionRefresh(`/api/portal/cases/${caseId}/messages?limit=20`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new Error('Mesaj geçmişi alınamadı.');
      }
      return (await response.json()) as PortalMessagesPayload;
    },
  });

  const caseDetail = detailQuery.data?.case ?? null;
  const timelineItems = timelineQuery.data?.items ?? [];
  const documents = documentsQuery.data?.items ?? [];
  const messages = messagesQuery.data?.items ?? [];

  async function handleDownload(path: string, stateKey: string) {
    setDownloadError(null);
    setDownloadState(stateKey);
    try {
      const signedResult = await fetchPortalWithSessionRefresh(path, { cache: 'no-store' });
      if (!signedResult.ok) {
        throw new Error('İndirme bağlantısı alınamadı.');
      }

      if (path.startsWith('/api/portal/messages/')) {
        const blob = await signedResult.blob();
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = '';
        anchor.click();
        URL.revokeObjectURL(url);
        return;
      }

      const payload = (await signedResult.json()) as { url?: string };
      if (!payload.url) {
        throw new Error('İndirme bağlantısı alınamadı.');
      }
      window.location.href = payload.url;
    } catch {
      setDownloadError('Dosya indirilemedi. Lütfen tekrar deneyin.');
    } finally {
      setDownloadState(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-3">
            <span>{caseDetail?.title ?? 'Dosya Detayı'}</span>
            {caseDetail ? (
              <Badge variant={caseDetail.status === 'in_progress' ? 'orange' : 'blue'}>{getStatusLabel(caseDetail.status)}</Badge>
            ) : null}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm text-slate-700">
          {detailQuery.isLoading ? <Skeleton className="h-10 w-full" /> : null}
          {detailQuery.isError ? <p className="text-orange-700">Dosya detayı şu an alınamıyor.</p> : null}
          {!detailQuery.isLoading && !detailQuery.isError ? (
            <>
              <p>Dosya Kimliği: {caseDetail?.id ?? caseId}</p>
              <p>Dosya Numarası: {caseDetail?.fileNo ?? '-'}</p>
              {caseDetail?.updatedAt ? <p suppressHydrationWarning>Son Güncelleme: {formatDateTR(caseDetail.updatedAt)}</p> : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          {timelineQuery.isLoading ? <p className="text-sm text-slate-500">Timeline yükleniyor...</p> : null}
          {timelineQuery.isError ? <p className="text-sm text-orange-700">Timeline bilgisi alınamadı.</p> : null}
          {!timelineQuery.isLoading && !timelineQuery.isError ? (
            timelineItems.length === 0 ? (
              <p className="text-sm text-slate-600">Müvekkile açık timeline kaydı bulunmuyor.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {timelineItems.map((item) => (
                  <li key={item.id} className="rounded-md border border-border p-3">
                    <p className="font-medium text-slate-900">{item.title}</p>
                    {item.description ? <p className="mt-1 text-slate-700">{displayPortalText(item.description)}</p> : null}
                    <p className="mt-1 text-xs text-slate-500" suppressHydrationWarning>
                      {formatDateTR(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Belgeler</CardTitle>
        </CardHeader>
        <CardContent>
          {documentsQuery.isLoading ? <p className="text-sm text-slate-500">Belge listesi yükleniyor...</p> : null}
          {documentsQuery.isError ? <p className="text-sm text-orange-700">Belge listesi alınamadı.</p> : null}
          {!documentsQuery.isLoading && !documentsQuery.isError ? (
            documents.length === 0 ? (
              <p className="text-sm text-slate-600">Bu dosyada görüntülenebilir belge bulunmuyor.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {documents.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 rounded-md border border-border p-3">
                    <div>
                      <p className="font-medium text-slate-900">{item.fileName}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.mimeType} • {bytesToHumanSize(item.fileSize)} • v{Math.max(item.versionCount, 1)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={downloadState === item.id}
                      onClick={() => handleDownload(item.signedUrlPath, item.id)}
                    >
                      {downloadState === item.id ? 'Hazırlanıyor...' : 'İndir'}
                    </Button>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Son Mesajlar</CardTitle>
        </CardHeader>
        <CardContent>
          {messagesQuery.isLoading ? <p className="text-sm text-slate-500">Mesajlar yükleniyor...</p> : null}
          {messagesQuery.isError ? <p className="text-sm text-orange-700">Mesaj geçmişi alınamadı.</p> : null}
          {!messagesQuery.isLoading && !messagesQuery.isError ? (
            messages.length === 0 ? (
              <p className="text-sm text-slate-600">Henüz mesaj bulunmuyor.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {messages.map((item) => (
                  <li key={item.id} className="rounded-md border border-border p-3">
                    <p className="text-slate-800">{displayPortalText(item.body)}</p>
                    {item.attachments?.length ? (
                      <ul className="mt-2 space-y-1 text-xs">
                        {item.attachments.map((attachment) => (
                          <li key={attachment.id} className="flex items-center justify-between rounded border border-border px-2 py-1">
                            <span className="text-slate-600">
                              {attachment.fileName} • {bytesToHumanSize(attachment.fileSize)}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              disabled={downloadState === `${item.id}:${attachment.id}`}
                              onClick={() =>
                                handleDownload(attachment.downloadPath, `${item.id}:${attachment.id}`)
                              }
                            >
                              {downloadState === `${item.id}:${attachment.id}` ? 'Hazırlanıyor...' : 'Eki İndir'}
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="mt-1 text-xs text-slate-500" suppressHydrationWarning>
                      {item.isOwnMessage ? 'Siz' : 'Ofis'} • {formatDateTR(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            )
          ) : null}
        </CardContent>
      </Card>

      {downloadError ? <p className="text-sm text-orange-700">{downloadError}</p> : null}
    </div>
  );
}
