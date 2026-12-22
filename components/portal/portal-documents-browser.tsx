'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fetchPortalWithSessionRefresh } from '@/lib/portal/client-fetch';

interface CaseLite {
  id: string;
  title: string;
}

interface PortalCasesPayload {
  items: CaseLite[];
}

interface PortalDocumentItem {
  id: string;
  caseId: string;
  caseTitle: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  signedUrlPath: string;
}

interface PortalDocumentsPayload {
  items: PortalDocumentItem[];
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

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('tr-TR');
}

export function PortalDocumentsBrowser() {
  const [caseId, setCaseId] = useState<string>('');
  const [typeFilter, setTypeFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [downloadState, setDownloadState] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const badRange = Boolean(fromDate && toDate && fromDate > toDate);
  const invalidRange = badRange ? { 'aria-invalid': true, 'aria-describedby': 'portal-tarih-hata' } : {};

  const casesQuery = useQuery({
    queryKey: ['portal', 'cases', 'for-doc-filter'],
    queryFn: async () => {
      const response = await fetchPortalWithSessionRefresh('/api/portal/cases', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Dosya filtreleri alınamadı.');
      }
      return (await response.json()) as PortalCasesPayload;
    },
  });

  const documentsQuery = useQuery({
    queryKey: ['portal', 'documents', caseId, typeFilter, fromDate, toDate],
    enabled: !badRange,
    queryFn: async () => {
      const params = new URLSearchParams();
      if (caseId) params.set('caseId', caseId);
      if (typeFilter.trim()) params.set('type', typeFilter.trim());
      if (fromDate) params.set('from', new Date(fromDate).toISOString());
      if (toDate) params.set('to', new Date(`${toDate}T23:59:59`).toISOString());
      params.set('limit', '200');

      const response = await fetchPortalWithSessionRefresh(`/api/portal/documents?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? 'Belge listesi alınamadı.');
      }
      return (await response.json()) as PortalDocumentsPayload;
    },
  });

  const cases = useMemo(() => casesQuery.data?.items ?? [], [casesQuery.data?.items]);
  const documents = useMemo(() => documentsQuery.data?.items ?? [], [documentsQuery.data?.items]);

  async function handleDownload(item: PortalDocumentItem) {
    setStatus(null);
    setDownloadState(item.id);
    try {
      const signedResult = await fetchPortalWithSessionRefresh(item.signedUrlPath, { cache: 'no-store' });
      if (!signedResult.ok) {
        throw new Error('İndirme bağlantısı alınamadı.');
      }
      const payload = (await signedResult.json()) as { url?: string };
      if (!payload.url) {
        throw new Error('İndirme bağlantısı alınamadı.');
      }
      window.location.href = payload.url;
    } catch {
      setStatus('Belge indirilemedi. Lütfen tekrar deneyin.');
    } finally {
      setDownloadState(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Belgeler</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1 text-sm">
            <span className="text-slate-600">Dosya</span>
            <select
              className="w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
              value={caseId}
              onChange={(event) => setCaseId(event.target.value)}
            >
              <option value="">Tümü</option>
              {cases.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1 text-sm">
            <span className="text-slate-600">Tür (MIME)</span>
            <Input
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              placeholder="pdf, image, application"
            />
          </label>

          <label className="space-y-1 text-sm">
            <span className="text-slate-600">Başlangıç</span>
            <Input type="date" {...invalidRange} value={fromDate} onChange={(event) => setFromDate(event.target.value)} />
          </label>

          <label className="space-y-1 text-sm">
            <span className="text-slate-600">Bitiş</span>
            <Input type="date" {...invalidRange} value={toDate} onChange={(event) => setToDate(event.target.value)} />
          </label>
        </div>

        {badRange ? (
          <p id="portal-tarih-hata" role="alert" className="text-sm font-medium text-red-700">
            Başlangıç tarihi bitiş tarihinden sonra olamaz.
          </p>
        ) : null}
        {casesQuery.isLoading ? <p className="text-sm text-slate-500">Filtreler yükleniyor...</p> : null}
        {casesQuery.isError ? <p role="alert" className="text-sm text-orange-700">Dosya filtreleri alınamadı.</p> : null}

        {documentsQuery.isLoading ? <p className="text-sm text-slate-500">Belgeler yükleniyor...</p> : null}
        {documentsQuery.isError ? (
          <p role="alert" className="text-sm text-orange-700">
            {documentsQuery.error instanceof Error ? documentsQuery.error.message : 'Belge listesi alınamadı.'}
          </p>
        ) : null}

        {!documentsQuery.isLoading && !documentsQuery.isError ? (
          documents.length === 0 ? (
            <p className="text-sm text-slate-600">Filtreye uygun belge bulunamadı.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {documents.map((item) => (
                <li key={item.id} className="flex items-start justify-between gap-3 rounded-md border border-border p-3">
                  <div>
                    <p className="font-medium text-slate-900">{item.fileName}</p>
                    <p className="mt-1 text-xs text-slate-600">{item.caseTitle}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.mimeType} • {bytesToHumanSize(item.fileSize)} • {formatDate(item.createdAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={downloadState === item.id}
                    onClick={() => handleDownload(item)}
                  >
                    {downloadState === item.id ? 'Hazırlanıyor...' : 'İndir'}
                  </Button>
                </li>
              ))}
            </ul>
          )
        ) : null}

        {status ? <p role="alert" className="text-sm text-orange-700">{status}</p> : null}
      </CardContent>
    </Card>
  );
}
