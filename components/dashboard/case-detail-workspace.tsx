'use client';

import { createClient } from '@/utils/supabase/client';
import { uploadDocumentParts, DOCUMENT_BUCKET, uploadLimit } from '@/lib/dashboard/document-parts';
import { DocumentToolLink } from '@/lib/arac-sihirbazi/ui/document-tool-link';
import { BulkUploadDialog } from '@/components/tools/udf/bulk-upload-dialog';
import { UyapImportDialog } from '@/components/tools/udf/uyap-import-dialog';
import { DocumentTrash, useDocumentTrash } from './document-trash';
import { TrashLink } from './move-to-trash';
import {OfficeFile,NewCaseDocument,type OfficeFields} from './office-file';
import {OfficeCaseActions} from './office-case-actions';
import { displayPortalText } from '@/lib/portal/display-text';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import { openInNoblerai } from '@/lib/hukuk-ai/case-documents';
import { formatDateTR } from '@/lib/date';
import { PetitionWizard } from '@/components/dashboard/petition-wizard';

interface CaseDetailWorkspaceProps {
  caseId: string;
}

type CaseDetailData = {
  case: OfficeFields & {
    id: string;
    title: string;
    status: 'open' | 'in_progress' | 'closed' | 'archived';
    fileNo: string | null;
    caseCode: string | null;
    tags: string[];
    overviewNotes: string;
    overviewNotesUpdatedAt: string | null;
    updatedAt: string;
    createdAt: string;
    linkedClients: Array<{
      id: string;
      fullName: string;
      email: string | null;
      fileNo: string | null;
      publicRefCode: string;
      relationId: string;
      relationPublicRefCode: string;
      relationNote: string | null;
      linkedAt: string;
    }>;
  };
  aiSummary: {
    id: string;
    summaryText: string | null;
    status: 'placeholder' | 'generating' | 'ready' | 'failed';
    lastGeneratedAt: string | null;
    updatedAt: string | null;
  } | null;
};

type CaseDocument = {
  id: string;
  publicRefCode: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: string | null;
  createdAt: string;
  clientVisible: boolean;
};

type TimelineEvent = {
  id: string;
  eventType: 'note' | 'document_upload' | 'message_sent' | 'status_change' | 'reminder' | 'user_action';
  title: string;
  description: string | null;
  metadata: Record<string, unknown>;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
};

function statusLabel(status: CaseDetailData['case']['status']) {
  if (status === 'open') return 'Açık';
  if (status === 'in_progress') return 'İlerliyor';
  if (status === 'closed') return 'Kapalı';
  return 'Arşiv';
}

function statusVariant(status: CaseDetailData['case']['status']) {
  if (status === 'open') return 'blue' as const;
  if (status === 'in_progress') return 'orange' as const;
  return 'muted' as const;
}

export function CaseDetailWorkspace({ caseId }: CaseDetailWorkspaceProps) {
  const [overviewDraft, setOverviewDraft] = useState('');
  const [overviewAction, setOverviewAction] = useState<string | null>(null);
  const [isSavingOverview, setIsSavingOverview] = useState(false);

  const [uploadAction, setUploadAction] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [bulkUpload, setBulkUpload] = useState(false);
  const [uyapImport, setUyapImport] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const trash = useDocumentTrash(caseId);
  const trashCount = trash.data?.items.length ?? 0;

  const [timelineType, setTimelineType] = useState<TimelineEvent['eventType']>('note');
  const [timelineTitle, setTimelineTitle] = useState('');
  const [timelineDescription, setTimelineDescription] = useState('');
  const [editingTimelineEventId, setEditingTimelineEventId] = useState<string | null>(null);
  const [timelineAction, setTimelineAction] = useState<string | null>(null);
  const [isTimelineSubmitting, setIsTimelineSubmitting] = useState(false);

  const [summaryAction, setSummaryAction] = useState<string | null>(null);
  const [isRegeneratingSummary, setIsRegeneratingSummary] = useState(false);

  const { data, isLoading, isError, error, refetch } = useQuery<CaseDetailData, Error>({
    queryKey: ['dashboard', 'case-detail', caseId],
    queryFn: async () => {
      const response = await fetch(`/api/dashboard/cases/detail?caseId=${encodeURIComponent(caseId)}`, { cache: 'no-store' });
      const payload = (await response.json()) as CaseDetailData & { error?: string };

      if (!response.ok || !payload.case) {
        throw new Error(payload.error ?? 'Dosya detayı alınamadı.');
      }

      return payload;
    },
  });

  const {
    data: documentPayload,
    isLoading: documentsLoading,
    isError: documentsError,
    error: documentsErrorMessage,
    refetch: refetchDocuments,
  } = useQuery<{ items: CaseDocument[] }, Error>({
    queryKey: ['dashboard', 'case-detail', caseId, 'documents'],
    queryFn: async () => {
      const response = await fetch(`/api/dashboard/cases/documents?caseId=${encodeURIComponent(caseId)}`, { cache: 'no-store' });
      const payload = (await response.json()) as { items?: CaseDocument[]; error?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? 'Belge listesi alınamadı.');
      }

      return { items: payload.items ?? [] };
    },
  });

  const {
    data: timelinePayload,
    isLoading: timelineLoading,
    isError: timelineIsError,
    error: timelineError,
    refetch: refetchTimeline,
  } = useQuery<{ items: TimelineEvent[] }, Error>({
    queryKey: ['dashboard', 'case-detail', caseId, 'timeline'],
    queryFn: async () => {
      const response = await fetch(`/api/dashboard/cases/timeline?caseId=${encodeURIComponent(caseId)}`, { cache: 'no-store' });
      const payload = (await response.json()) as { items?: TimelineEvent[]; error?: string };

      if (!response.ok) {
        throw new Error(payload.error ?? 'Zaman Çizelgesi alınamadı.');
      }

      return { items: payload.items ?? [] };
    },
  });

  const {
    data: summaryPayload,
    isLoading: summaryLoading,
    isError: summaryIsError,
    error: summaryError,
    refetch: refetchSummary,
  } = useQuery<
    {
      summary: {
        id: string | null;
        status: 'placeholder' | 'generating' | 'ready' | 'failed';
        summaryText: string;
        sourceSnapshot: Record<string, unknown>;
        lastGeneratedAt: string | null;
        updatedAt: string | null;
      };
    },
    Error
  >({
    queryKey: ['dashboard', 'case-detail', caseId, 'ai-summary'],
    queryFn: async () => {
      const response = await fetch(`/api/dashboard/cases/ai-summary?caseId=${encodeURIComponent(caseId)}`, { cache: 'no-store' });
      const payload = (await response.json()) as {
        summary?: {
          id: string | null;
          status: 'placeholder' | 'generating' | 'ready' | 'failed';
          summaryText: string;
          sourceSnapshot: Record<string, unknown>;
          lastGeneratedAt: string | null;
          updatedAt: string | null;
        };
        error?: string;
      };

      if (!response.ok || !payload.summary) {
        throw new Error(payload.error ?? 'AI dosya özeti alınamadı.');
      }

      return { summary: payload.summary };
    },
  });

  const documents = documentPayload?.items ?? [];
  const overviewCaseId = data?.case?.id;
  const overviewNotes = data?.case?.overviewNotes;
  const timelineItems = timelinePayload?.items ?? [];

  useEffect(() => {
    if (overviewCaseId) setOverviewDraft(overviewNotes ?? '');
  }, [overviewCaseId, overviewNotes]);

  const overviewText = overviewDraft;

  async function saveOverview() {
    if (!data?.case) {
      return;
    }

    setIsSavingOverview(true);
    setOverviewAction(null);

    try {
      const response = await fetch('/api/dashboard/cases/overview', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId,
          overviewNotes: overviewText,
        }),
      });

      const payload = (await response.json()) as { error?: string; updatedAt?: string };
      if (!response.ok) {
        setOverviewAction(payload.error ?? 'Genel bakış notu kaydedilemedi.');
        return;
      }

      setOverviewAction('Genel bakış notu kaydedildi.');
      await refetch();
    } catch {
      setOverviewAction('Genel bakış notu kaydedilirken ağ hatası oluştu.');
    } finally {
      setIsSavingOverview(false);
    }
  }

  async function uploadDocument(file: File) {
    setIsUploading(true);
    setUploadAction(null);

    try {
      if (file.size === 0 || file.size > uploadLimit(file.name.split('.').pop() || '')) {
        setUploadAction('Boş belge yüklenemez. PDF sınırı 5 MB, diğer belgeler için 10 MB.');
        return false;
      }
      const post = (data: object) => fetch('/api/dashboard/cases/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, caseId }),
      });
      setUploadAction('Belge için yer ayrılıyor…');
      const prepare = await post({ action: 'prepare', // macOS, UDF dosyasının adına ".zip" ekleyebilir; içerik aynıdır.
        fileName: file.name.replace(/\.udf\.zip$/i, '.udf'), mimeType: file.type, size: file.size });
      const ticket = await prepare.json();
      if (!prepare.ok) {
        setUploadAction(ticket.error ?? 'Belge yüklemeye hazırlanamadı.');
        return false;
      }
      setUploadAction('Belge özel depolama alanına yükleniyor…');
      const upload = ticket.provider === 'appwrite'
        ? { error: !(await uploadDocumentParts(caseId, ticket.documentId, file)) }
        : await createClient().storage.from(DOCUMENT_BUCKET).uploadToSignedUrl(
            ticket.path, ticket.token, file.slice(0, file.size, ticket.mimeType), { cacheControl: '0' },
          );
      if (upload.error) {
        setUploadAction('Belge yüklenemedi. Lütfen tekrar deneyin.');
        return false;
      }
      const result = await post({ action: 'finish', documentId: ticket.documentId });
      if (!result.ok) {
        const payload = await result.json();
        setUploadAction(payload.error ?? 'Belge kaydı tamamlanamadı.');
        return false;
      }
      setUploadAction('Belge kaydedildi.');
      await Promise.all([refetchDocuments(), refetchTimeline()]);return true;
    } catch {
      setUploadAction('Belge yükleme sırasında ağ hatası oluştu.');return false;
    } finally {
      setIsUploading(false);
    }
  }

  const [visibilityBusy, setVisibilityBusy] = useState<string | null>(null);
  async function setClientVisible(item: CaseDocument) {
    setUploadAction(null);
    setVisibilityBusy(item.id);
    const clientVisible = !item.clientVisible;
    try {
      const response = await fetch('/api/dashboard/cases/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseId, documentId: item.id, clientVisible }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setUploadAction(payload.error ?? 'Belge görünürlüğü değiştirilemedi.');
        return;
      }
      setUploadAction(`“${item.fileName}” ${clientVisible ? 'müvekkile açıldı.' : 'müvekkilden gizlendi.'}`);
      await refetchDocuments();
    } catch {
      setUploadAction('Belge görünürlüğü değiştirilirken ağ hatası oluştu.');
    } finally {
      setVisibilityBusy(null);
    }
  }

  async function deleteDocument(documentId: string) {
    setUploadAction(null);

    try {
      const response = await fetch('/api/dashboard/cases/documents', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId,
          documentId,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setUploadAction(payload.error ?? 'Belge silinemedi.');
        return;
      }

      setUploadAction('Belge çöp kutusuna taşındı. 15 gün içinde geri alabilirsiniz.');
      await Promise.all([refetchDocuments(), refetchTimeline(), trash.refetch()]);
    } catch {
      setUploadAction('Belge silme sırasında ağ hatası oluştu.');
    }
  }

  const problems = useFieldErrors();
  async function addTimelineEvent() {
    if (problems.check({ timelineTitle: !timelineTitle.trim() && 'Etkinlik başlığı zorunlu.' })) return;

    setIsTimelineSubmitting(true);
    setTimelineAction(null);

    try {
      const response = await fetch('/api/dashboard/cases/timeline', {
        method: editingTimelineEventId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          editingTimelineEventId
            ? {
                caseId,
                eventId: editingTimelineEventId,
                title: timelineTitle.trim(),
                description: timelineDescription.trim() || undefined,
              }
            : {
                caseId,
                eventType: timelineType,
                title: timelineTitle.trim(),
                description: timelineDescription.trim() || undefined,
              },
        ),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setTimelineAction(payload.error ?? 'Etkinlik eklenemedi.');
        return;
      }

      setTimelineAction(editingTimelineEventId ? 'Etkinlik güncellendi.' : 'Etkinlik eklendi.');
      setTimelineTitle('');
      setTimelineDescription('');
      setEditingTimelineEventId(null);
      await refetchTimeline();
    } catch {
      setTimelineAction('Etkinlik eklenirken ağ hatası oluştu.');
    } finally {
      setIsTimelineSubmitting(false);
    }
  }

  async function deleteTimelineEvent(eventId: string) {
    setTimelineAction(null);
    try {
      const response = await fetch('/api/dashboard/cases/timeline', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId,
          eventId,
        }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setTimelineAction(payload.error ?? 'Etkinlik silinemedi.');
        return;
      }
      setTimelineAction('Etkinlik çöp kutusuna taşındı.');
      await refetchTimeline();
    } catch {
      setTimelineAction('Etkinlik silinirken ağ hatası oluştu.');
    }
  }

  async function regenerateSummary() {
    setIsRegeneratingSummary(true);
    setSummaryAction(null);

    try {
      const response = await fetch('/api/dashboard/cases/ai-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setSummaryAction(payload.error ?? 'AI özet oluşturulamadı.');
        return;
      }

      setSummaryAction('AI dosya özeti güncellendi.');
      await Promise.all([refetchSummary(), refetchTimeline()]);
    } catch {
      setSummaryAction('AI özet oluşturulurken ağ hatası oluştu.');
    } finally {
      setIsRegeneratingSummary(false);
    }
  }

  const tabItems = [
    {
      value: 'overview',
      label: 'Genel Bakış',
      content: (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Genel Bakış Notu</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea aria-label="Bu dosya için serbest notlarınızı yazın"
                value={overviewText}
                onChange={(event) => setOverviewDraft(event.target.value)}
                placeholder="Bu dosya için serbest notlarınızı yazın..."
                className="min-h-[220px]"
              />
              {overviewAction ? <p className="text-xs text-slate-600">{overviewAction}</p> : null}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setOverviewDraft(data?.case.overviewNotes ?? '')}>
                  Sıfırla
                </Button>
                <Button type="button" disabled={isSavingOverview} onClick={saveOverview}>
                  {isSavingOverview ? 'Kaydediliyor...' : 'Kaydet'}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Bağlı Müvekkiller</CardTitle>
            </CardHeader>
            <CardContent>
              {data?.case.linkedClients.length ? (
                <div className="flex flex-wrap gap-2">
                  {data.case.linkedClients.map((client) => (
                    <Link
                      key={client.id}
                      href={`/dashboard/clients/${client.id}` as Route}
                      className="rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700 hover:underline"
                    >
                      {client.fullName}
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">Müvekkil atanmadı</p>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      value: 'documents',
      label: 'Belgeler',
      content: (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Belge Yükleme</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <NewCaseDocument upload={uploadDocument} busy={isUploading}/>
              <input aria-label="Belge seç"
                type="file"
                accept=".pdf,.docx,.udf,.zip,.xlsx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/jpeg,image/png"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) {
                    return;
                  }
                  uploadDocument(file).catch(() => {
                    setUploadAction('Belge yükleme sırasında beklenmeyen hata oluştu.');
                  });
                  event.currentTarget.value = '';
                }}
                disabled={isUploading}
                className="block w-full text-sm"
              />
              <p className="text-xs text-slate-500">PDF · 5 MB · DOCX, UDF, XLSX, JPG veya PNG · 10 MB</p>
              <Button type="button" size="sm" variant="outline" onClick={() => setBulkUpload(true)}>
                Birden çok belge ekle
              </Button>{' '}
              <Button type="button" size="sm" variant="outline" disabled={!data} onClick={() => setUyapImport(true)}>
                UYAP’tan evrak al
              </Button>
              {uyapImport && data && (
                <UyapImportDialog
                  caseId={caseId}
                  caseTitle={data.case.title}
                  close={() => setUyapImport(false)}
                  onUploaded={() => void Promise.all([refetchDocuments(), refetchTimeline()])}
                />
              )}
              {bulkUpload && (
                <BulkUploadDialog
                  caseId={caseId}
                  close={() => setBulkUpload(false)}
                  onUploaded={() => void Promise.all([refetchDocuments(), refetchTimeline()])}
                />
              )}
              {uploadAction ? <p role="status" className="text-xs text-slate-600">{uploadAction}</p> : null}
            </CardContent>
          </Card>

          {trashOpen ? (
            <DocumentTrash
              caseId={caseId}
              close={() => setTrashOpen(false)}
              onChanged={() => {
                setUploadAction(null);
                void Promise.all([refetchDocuments(), refetchTimeline()]);
              }}
            />
          ) : (
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Yüklenen Belgeler</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => setTrashOpen(true)}>
                    Çöp kutusu{trashCount > 0 ? ` (${trashCount})` : ''}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => refetchDocuments()}>
                    Yenile
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <p className="mb-3 text-xs text-slate-600">Yeni belgeyi müvekkil görmez. Görmesini istediğiniz belgeyi “Müvekkile aç” ile açın.</p>
              {documentsLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : documentsError ? (
                <p className="text-sm text-orange-600">{documentsErrorMessage instanceof Error ? documentsErrorMessage.message : 'Belge listesi alınamadı.'}</p>
              ) : documents.length === 0 ? (
                <p className="text-sm text-slate-500">Henüz belge yüklenmedi.</p>
              ) : (
                <ul className="space-y-2">
                  {documents.map((item) => (
                    <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{item.fileName}</p>
                          <p className="text-xs text-slate-600">{item.publicRefCode} · {item.mimeType}</p>
                          <p className="text-xs text-slate-500" suppressHydrationWarning>{formatDateTR(item.createdAt)}</p>
                          <p className="text-xs font-medium text-slate-700">
                            {item.clientVisible ? 'Müvekkil portalında görünür' : 'Yalnızca büro görür'}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" size="sm" variant="outline" disabled={visibilityBusy === item.id} onClick={() => void setClientVisible(item)}>
                            {item.clientVisible ? 'Müvekkilden gizle' : 'Müvekkile aç'}
                            <span className="sr-only">: {item.fileName}</span>
                          </Button>
                          <a
                            href={openInNoblerai(caseId, item.id)}
                            className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-white px-3 text-xs font-medium text-slate-700 hover:bg-muted"
                          >
                            Noblerai’de aç<span className="sr-only">: {item.fileName}</span>
                          </a>
                          {/\.udf$/i.test(item.fileName) && (
                            <a
                              href={`/tools/udf?caseId=${encodeURIComponent(caseId)}&documentId=${encodeURIComponent(item.id)}`}
                              className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-white px-3 text-xs font-medium text-slate-700 hover:bg-muted"
                            >
                              Aç
                            </a>
                          )}
                          <a
                            href={`/api/dashboard/cases/documents/download?caseId=${encodeURIComponent(caseId)}&documentId=${encodeURIComponent(item.id)}`}
                            className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-white px-3 text-xs font-medium text-slate-700 hover:bg-muted"
                          >
                            İndir
                          </a>
                          <DocumentToolLink
                            caseId={caseId}
                            documentId={item.id}
                            mimeType={item.mimeType}
                            className="inline-flex h-9 items-center justify-center rounded-md border border-border bg-white px-3 text-xs font-medium text-slate-700 hover:bg-muted"
                          />
                          <Button type="button" size="sm" variant="outline" onClick={() => deleteDocument(item.id)}>
                            Sil
                          </Button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          )}
        </div>
      ),
    },
    {
      value: 'timeline',
      label: 'Zaman Çizelgesi',
      content: (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Yeni Etkinlik Ekle</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid gap-2 md:grid-cols-3">
                <select aria-label="Etkinlik türü"
                  value={timelineType}
                  onChange={(event) => setTimelineType(event.target.value as TimelineEvent['eventType'])}
                  className="h-10 rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="note">Not</option>
                  <option value="document_upload">Belge Yükleme</option>
                  <option value="message_sent">Mesaj Gönderimi</option>
                  <option value="status_change">Durum Değişikliği</option>
                  <option value="reminder">Tarih/Hatırlatma</option>
                  <option value="user_action">Kullanıcı İşlemi</option>
                </select>
                <Input aria-label="Etkinlik başlığı" {...problems.field('timelineTitle')}
                  value={timelineTitle}
                  onChange={(event) => setTimelineTitle(event.target.value)}
                  placeholder="Etkinlik başlığı"
                />
                <Button type="button" disabled={isTimelineSubmitting} onClick={addTimelineEvent}>
                  {isTimelineSubmitting ? 'Kaydediliyor...' : editingTimelineEventId ? 'Güncelle' : 'Etkinlik Ekle'}
                </Button>
              </div>
              {problems.message('timelineTitle')}
              <Textarea aria-label="Açıklama"
                value={timelineDescription}
                onChange={(event) => setTimelineDescription(event.target.value)}
                placeholder="Açıklama (opsiyonel)"
              />
              {editingTimelineEventId ? (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setEditingTimelineEventId(null);
                      setTimelineTitle('');
                      setTimelineDescription('');
                    }}
                  >
                    Düzenlemeyi İptal Et
                  </Button>
                </div>
              ) : null}
              {timelineAction ? <p role="status" className="text-xs text-slate-600">{timelineAction}</p> : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Zaman Çizelgesi</CardTitle>
                <div className="flex flex-wrap gap-2">
                  <TrashLink tab="takvim" className="h-9 px-3" />
                  <Button type="button" size="sm" variant="outline" onClick={() => refetchTimeline()}>
                    Yenile
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {timelineLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-14 w-full" />
                  <Skeleton className="h-14 w-full" />
                </div>
              ) : timelineIsError ? (
                <p className="text-sm text-orange-600">{timelineError instanceof Error ? timelineError.message : 'Zaman Çizelgesi alınamadı.'}</p>
              ) : timelineItems.length === 0 ? (
                <p className="text-sm text-slate-500">Zaman Çizelgesi boş.</p>
              ) : (
                <ul className="space-y-2">
                  {timelineItems.map((item) => (
                    <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-3">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="blue">{{ note:'Not',document_upload:'Belge yükleme',message_sent:'Mesaj gönderimi',status_change:'Durum değişikliği',reminder:'Hatırlatma',user_action:'Kullanıcı işlemi' }[item.eventType] ?? 'Etkinlik'}</Badge>
                        <span className="text-xs text-slate-500" suppressHydrationWarning>{formatDateTR(item.createdAt)}</span>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingTimelineEventId(item.id);
                              setTimelineType(item.eventType);
                              setTimelineTitle(item.title);
                              setTimelineDescription(item.description ?? '');
                              setTimelineAction(null);
                            }}
                          >
                            Düzenle
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => deleteTimelineEvent(item.id)}>
                            Sil
                          </Button>
                        </div>
                      </div>
                      <p className="text-sm font-medium text-slate-900">{item.title}</p>
                      {item.description ? <p className="text-sm text-slate-700">{displayPortalText(item.description)}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      ),
    },
    {
      value: 'ai-summary',
      label: 'Dosya Özeti',
      content: (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Dosya Özeti</CardTitle>
              <Button type="button" disabled={isRegeneratingSummary} onClick={regenerateSummary}>
                {isRegeneratingSummary ? 'Üretiliyor...' : 'Özeti Yeniden Oluştur'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {summaryAction ? <p className="text-xs text-slate-600">{summaryAction}</p> : null}
            {summaryLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : summaryIsError ? (
              <p className="text-sm text-orange-600">{summaryError instanceof Error ? summaryError.message : 'AI özet alınamadı.'}</p>
            ) : (
              <>
                <p className="whitespace-pre-wrap text-sm text-slate-800">{summaryPayload?.summary.summaryText}</p>
                <p className="text-xs text-slate-500" suppressHydrationWarning>
                  Son güncellenme: {summaryPayload?.summary.updatedAt ? formatDateTR(summaryPayload.summary.updatedAt) : '-'}
                </p>
              </>
            )}
          </CardContent>
        </Card>
      ),
    },
    {
      value: 'petition',
      label: 'Dilekçe Sihirbazı',
      content: <PetitionWizard caseId={caseId} />,
    },
  ];

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !data?.case) {
    return <p className="text-sm text-orange-600">{error instanceof Error ? error.message : 'Dosya detayı alınamadı.'}</p>;
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="break-words text-xl font-semibold text-slate-900">{data.case.title}</h1>
          {['open','in_progress'].includes(data.case.status) && <nav className="flex flex-wrap gap-4" aria-label="Dosya işlemleri">
            <Link href={('/dashboard/calendar?openHearing=1&caseId='+encodeURIComponent(caseId)) as Route}>Duruşma ekle</Link>
            <Link href={('/dashboard/tasks?openTask=1&caseId='+encodeURIComponent(caseId)) as Route}>Görev ekle</Link>
            <Link href={('/tools/sure-hesaplayici?caseId='+encodeURIComponent(caseId)) as Route}>Süre hesapla</Link>
            <Link href={('/dashboard/time-billing?caseId='+encodeURIComponent(caseId)) as Route}>Zaman ve Tahsilat</Link>
          </nav>}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <Badge variant={statusVariant(data.case.status)}>{statusLabel(data.case.status)}</Badge>
            {data.case.caseCode && <span>Dosya kodu · {data.case.caseCode}</span>}
            {data.case.fileNo && <span>Dosya no · {data.case.fileNo}</span>}
            <span suppressHydrationWarning>Son Güncelleme: {formatDateTR(data.case.updatedAt)}</span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/cases/${caseId}/finance` as Route} className="text-sm font-medium text-blue-600 hover:underline">
            Finans
          </Link>
          <Link href={`/cases/${caseId}/intelligence` as Route} className="text-sm font-medium text-blue-600 hover:underline">
            Dosya Analizi
          </Link>
          <Button type="button" size="sm" variant="outline" onClick={() => refetch()}>
            Yenile
          </Button>
        </div>
      </div>
      <OfficeFile file={data.case} refresh={()=>{void refetch();void refetchTimeline()}}/>
      {!data.case.tags.includes('__lex_trash__')&&<OfficeCaseActions files={[{id:caseId,title:data.case.title}]} status={data.case.status} refresh={()=>{void refetch();void refetchTimeline()}}/>}
      {/* Dosya yüklendikten sonra çizilir; adresteki sekme bu yüzden burada okunabilir. */}
      <Tabs items={tabItems} initial={new URLSearchParams(window.location.search).get('sekme') === 'belgeler' ? 'documents' : undefined} />
    </section>
  );
}

