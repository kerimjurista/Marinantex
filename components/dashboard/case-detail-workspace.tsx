'use client';

import { usePdfUpload } from '@/components/dashboard/pdf-upload';
import { createClient } from '@/utils/supabase/client';
import { uploadDocumentParts, DOCUMENT_BUCKET, uploadLimit } from '@/lib/dashboard/document-parts';
import { DocumentToolLink } from '@/lib/arac-sihirbazi/ui/document-tool-link';
import { DocumentTrash, useDocumentTrash } from './document-trash';
import { TrashLink } from './move-to-trash';
import { CaseInfo, NewCaseDocument, useAgenda, type OfficeFields } from './office-file';
import { ActionMenu, menuItem, muted, panel, quietButton, solidButton } from './action-menu';
import { CaseAgenda, CaseHeader, isActive, type CaseStatus } from './case-file-parts';
import { CaseDocumentList, type DocumentDetails } from './case-document-list';
import { canView } from './viewable';
import { DialogFrame } from '@/components/tools/udf/dialog-frame';
import { readDocumentFacts, type DocumentFacts } from '@/lib/dashboard/document-facts';
import { describeDocuments, formatName, OTHER_KIND } from '@/lib/dashboard/case-document-list';
import { Download, Eye, EyeOff, Files, Landmark, MoreHorizontal, PenLine, Plus, RefreshCw, Sparkles, Trash2, Upload } from 'lucide-react';
import {OfficeCaseActions} from './office-case-actions';
import { CaseSummary } from './case-summary';
import { CaseClients } from './case-clients';
import { displayPortalText } from '@/lib/portal/display-text';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { Route } from 'next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { FileDrop } from '@/components/ui/file-drop';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs } from '@/components/ui/tabs';
import { openInNoblerai } from '@/lib/hukuk-ai/case-documents';
import { formatDateTR } from '@/lib/date';

// Pencereler ilk açılışta iner; dosya sayfası onları beklemez.
const DocumentViewer = dynamic(() => import('./document-viewer').then((part) => part.DocumentViewer), { ssr: false });
const BulkUploadDialog = dynamic(() => import('@/components/tools/udf/bulk-upload-dialog').then((part) => part.BulkUploadDialog), { ssr: false });
const UyapImportDialog = dynamic(() => import('@/components/tools/udf/uyap-import-dialog').then((part) => part.UyapImportDialog), { ssr: false });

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
  documentDate?: string | null;
  kind?: string | null;
  found?: DocumentFacts | null;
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

const TAB_NAMES: Record<string, string> = {
  documents: 'belgeler',
  agenda: 'durusma-gorev',
  notes: 'notlar',
  timeline: 'gecmis',
  'ai-summary': 'ozet',
  info: 'bilgiler',
};

export function CaseDetailWorkspace({ caseId }: CaseDetailWorkspaceProps) {
  const [overviewDraft, setOverviewDraft] = useState('');
  const [overviewAction, setOverviewAction] = useState<string | null>(null);
  const [isSavingOverview, setIsSavingOverview] = useState(false);

  const [uploadAction, setUploadAction] = useState<string | null>(null);
  const pdfUpload = usePdfUpload();
  const [isUploading, setIsUploading] = useState(false);
  const [bulkUpload, setBulkUpload] = useState(false);
  const [uyapImport, setUyapImport] = useState(false);
  const [writing, setWriting] = useState(false);
  const [reading, setReading] = useState(false);
  const [viewing, setViewing] = useState<CaseDocument | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const agenda = useAgenda(caseId);
  const [trashOpen, setTrashOpen] = useState(false);
  const trash = useDocumentTrash(caseId);
  const trashCount = trash.data?.items.length ?? 0;

  const [timelineType, setTimelineType] = useState<TimelineEvent['eventType']>('note');
  const [timelineTitle, setTimelineTitle] = useState('');
  const [timelineDescription, setTimelineDescription] = useState('');
  const [editingTimelineEventId, setEditingTimelineEventId] = useState<string | null>(null);
  const [timelineAction, setTimelineAction] = useState<string | null>(null);
  const [isTimelineSubmitting, setIsTimelineSubmitting] = useState(false);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<CaseDetailData, Error>({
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

  const queryClient = useQueryClient();
  // Kayıtlar bir dakika önbellekte durur; değişiklikten sonra öteki süzgeç, sayfa ve ekranlar eskisini göstermesin.
  const markStale = () => void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'assistant', refetchType: 'none' });

  const downloadUrl = (id: string) => `/api/dashboard/cases/documents/download?caseId=${encodeURIComponent(caseId)}&documentId=${encodeURIComponent(id)}`;
  const editorUrl = (id: string) => `/tools/udf?caseId=${encodeURIComponent(caseId)}&documentId=${encodeURIComponent(id)}`;
  const documents = documentPayload?.items ?? [];
  const listed = documents.map((item) => ({
    id: item.id,
    name: item.fileName,
    documentDate: item.documentDate,
    chosenKind: item.kind,
    found: item.found,
    addedAt: item.createdAt,
    format: formatName(item.fileName, item.mimeType),
    size: item.fileSize,
    code: item.publicRefCode,
    clientVisible: item.clientVisible,
  }));
  const unread = describeDocuments(listed).filter((row) => !row.found && row.format !== 'XLSX' && (row.source === 'added' || row.kind === OTHER_KIND));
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
      markStale();
      await refetch();
    } catch {
      setOverviewAction('Genel bakış notu kaydedilirken ağ hatası oluştu.');
    } finally {
      setIsSavingOverview(false);
    }
  }

  async function uploadDocument(source: File) {
    setIsUploading(true);
    setUploadAction(null);

    try {
      const file = await pdfUpload.prepare(source);
      if (!file) return false;
      if (file.size === 0 || file.size > uploadLimit(file.name.split('.').pop() || '')) {
        setUploadAction(file.size === 0 ? 'Boş belge yüklenemez.' : 'PDF kayıt sınırı 5 MB, diğer belgeler için 10 MB.');
        return false;
      }
      const post = (data: object) => fetch('/api/dashboard/cases/documents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, caseId }),
      });
      setUploadAction('Belgenin tarihi okunuyor…');
      const found = await readDocumentFacts(source);
      setUploadAction('Belge için yer ayrılıyor…');
      const prepare = await post({ action: 'prepare', // macOS, UDF dosyasının adına ".zip" ekleyebilir; içerik aynıdır.
        fileName: file.name.replace(/\.udf\.zip$/i, '.udf'), mimeType: file.type, size: file.size, found });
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
      markStale();
      await Promise.all([refetchDocuments(), refetchTimeline(), refetch()]);return true;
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

  async function saveDetails(documentId: string, details: DocumentDetails | { found: DocumentFacts }, reload = true) {
    try {
      const response = await fetch('/api/dashboard/cases/documents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseId, documentId, ...details }),
      });
      if (!response.ok) return ((await response.json().catch(() => ({}))) as { error?: string }).error ?? 'Belge bilgisi kaydedilemedi.';
      if (reload) await refetchDocuments();
      return null;
    } catch {
      return 'Bağlantı kurulamadı. İnternetinizi kontrol edip yeniden deneyin.';
    }
  }

  /** Bu özellikten önce eklenen belgeleri açıp tarih ve türünü okur. */
  async function readOldDocuments() {
    setReading(true);
    let failed = 0;
    for (const [index, item] of unread.entries()) {
      setUploadAction(`Belgeler okunuyor: ${index + 1} / ${unread.length}`);
      try {
        const response = await fetch(downloadUrl(item.id), { cache: 'no-store' });
        if (!response.ok) throw new Error();
        const found = await readDocumentFacts(new File([await response.arrayBuffer()], item.name));
        if (await saveDetails(item.id, { found }, false)) failed += 1;
      } catch {
        failed += 1;
      }
    }
    await refetchDocuments();
    setReading(false);
    setUploadAction(failed ? `${failed} belge okunamadı. Yeniden deneyebilirsiniz.` : 'Belgeler okundu. Tarihi bulunamayanlar eklendiği günle görünür.');
  }

  function openDocument(id: string) {
    const item = documents.find((row) => row.id === id);
    if (!item) return;
    if (canView(item.mimeType)) setViewing(item);
    else if (/\.udf$/i.test(item.fileName)) window.location.assign(editorUrl(item.id));
    else {
      setUploadAction(`“${item.fileName}” burada açılamıyor, bilgisayarınıza indiriliyor.`);
      window.location.assign(downloadUrl(item.id));
    }
  }

  async function changeStatus(status: CaseStatus) {
    setStatusBusy(true);
    setStatusMessage('');
    try {
      const response = await fetch('/api/dashboard/cases/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseIds: [caseId], status }),
      });
      if (!response.ok || response.redirected) throw new Error();
      markStale();
      await Promise.all([refetch(), refetchTimeline()]);
      setStatusMessage('Durum güncellendi.');
    } catch {
      setStatusMessage('Durum değiştirilemedi. Yetkinizi ve bağlantınızı kontrol edin.');
    } finally {
      setStatusBusy(false);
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
      markStale();
      await Promise.all([refetchTimeline(), refetch()]);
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
      if (eventId === editingTimelineEventId) {
        setEditingTimelineEventId(null);
        setTimelineTitle('');
        setTimelineDescription('');
      }
      setTimelineAction('Etkinlik çöp kutusuna taşındı.');
      await refetchTimeline();
    } catch {
      setTimelineAction('Etkinlik silinirken ağ hatası oluştu.');
    }
  }

  async function saveSummary(summaryText: string, documentIds: string[]) {
    const response = await fetch('/api/dashboard/cases/ai-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ caseId, summaryText, documentIds }),
    });
    if (!response.ok) return ((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Özet kaydedilemedi.';
    await Promise.all([refetchSummary(), refetchTimeline()]);
    return null;
  }

  const removed = data?.case.tags.includes('__lex_trash__') ?? false;
  const active = !removed && isActive(data?.case.status ?? '');
  const refreshCase = () => {
    markStale();
    void refetch();
    void refetchTimeline();
  };
  const refreshDocuments = () => {
    markStale();
    void Promise.all([refetchDocuments(), refetchTimeline(), refetch()]);
  };
  const query = 'caseId=' + encodeURIComponent(caseId);
  const agendaEntries = (agenda.data ?? []).map((entry) => ({ ...entry, done: entry.taskStatus === 'done' }));
  const caseNotes = data?.case.notes;

  const tabItems = [
    {
      value: 'documents',
      label: documentPayload ? `Belgeler (${documents.length})` : 'Belgeler',
      content: trashOpen ? (
        <DocumentTrash
          caseId={caseId}
          close={() => setTrashOpen(false)}
          onChanged={() => {
            setUploadAction(null);
            refreshDocuments();
          }}
        />
      ) : (
        <FileDrop
          disabled={isUploading}
          onFiles={async (files) => {
            for (const file of files) if (!(await uploadDocument(file).catch(() => false))) break;
          }}
        >
        <section className={panel}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Belgeler</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={quietButton} onClick={() => setTrashOpen(true)}>
                <Trash2 size={16} aria-hidden /> Çöp Kutusu{trashCount > 0 ? ` (${trashCount})` : ''}
              </button>
              <button type="button" aria-label="Belgeleri yenile" title="Yenile" className={`${quietButton} min-w-10 !px-0`} onClick={() => void refetchDocuments()}>
                <RefreshCw size={16} aria-hidden />
              </button>
              <button type="button" className={quietButton} onClick={() => setUyapImport(true)}>
                <Landmark size={16} aria-hidden /> UYAP’tan evrak al
              </button>
              <ActionMenu label="Belge ekle" solid disabled={isUploading} trigger={<><Plus size={16} aria-hidden /> {isUploading ? 'Yükleniyor…' : 'Belge ekle'}</>}>
                <button type="button" className={menuItem} onClick={() => fileInput.current?.click()}><Upload size={16} aria-hidden /> Bilgisayardan seç</button>
                <button type="button" className={menuItem} onClick={() => setBulkUpload(true)}><Files size={16} aria-hidden /> Birden çok belge ekle</button>
                <button type="button" className={menuItem} onClick={() => setWriting(true)}><PenLine size={16} aria-hidden /> Metin yazarak oluştur</button>
              </ActionMenu>
            </div>
          </div>
          <input
            ref={fileInput}
            aria-label="Belge seç"
            type="file"
            accept=".pdf,.docx,.udf,.zip,.xlsx,.jpg,.jpeg,.png,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/jpeg,image/png"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              uploadDocument(file).catch(() => {
                setUploadAction('Belge yükleme sırasında beklenmeyen hata oluştu.');
              });
              event.currentTarget.value = '';
            }}
            disabled={isUploading}
            hidden
          />
          {!writing && pdfUpload.dialog}
          <p role="status" className="text-sm font-medium empty:hidden [&:not(:empty)]:mb-3">{uploadAction}</p>
          {unread.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] p-3 text-sm">
              <p className="min-w-0 flex-[1_1_16rem]">{unread.length} belgenin tarihi veya türü bilinmiyor. İçinden okunabilir; belge başka bir yere gönderilmez.</p>
              <button type="button" className={quietButton} disabled={reading || isUploading} onClick={() => void readOldDocuments()}>
                {reading ? 'Okunuyor…' : 'Belgelerden oku'}
              </button>
            </div>
          )}
          {documentsLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : documentsError ? (
            <p role="alert" className="text-sm text-[var(--error)]">{documentsErrorMessage?.message ?? 'Belge listesi alınamadı.'}</p>
          ) : (
            <CaseDocumentList
              items={listed}
              open={(item) => openDocument(item.id)}
              saveDetails={(item, details) => saveDetails(item.id, details)}
              menu={({ id }) => {
                const item = documents.find((row) => row.id === id)!;
                return (
                  <>
                    <a className={menuItem} href={downloadUrl(id)}><Download size={16} aria-hidden /> İndir</a>
                    <a className={menuItem} href={openInNoblerai(caseId, id)}><Sparkles size={16} aria-hidden /> Noblerai’de aç</a>
                    <DocumentToolLink caseId={caseId} documentId={id} mimeType={item.mimeType} className={menuItem} />
                    <button type="button" className={menuItem} disabled={visibilityBusy === id} onClick={() => void setClientVisible(item)}>
                      {item.clientVisible ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                      {item.clientVisible ? 'Müvekkilden gizle' : 'Müvekkile aç'}
                    </button>
                    <button type="button" className={menuItem} onClick={() => void deleteDocument(id)}><Trash2 size={16} aria-hidden /> Çöp kutusuna taşı</button>
                  </>
                );
              }}
              empty={<p className={`py-8 text-center text-sm ${muted}`}>Henüz belge yok. İlk belgeyi “Belge ekle” ile yükleyin veya buraya sürükleyin.</p>}
            />
          )}
          <p className={`mt-4 text-xs ${muted}`}>
            Yeni belgeyi müvekkil görmez; görmesini istediğinizi satırındaki menüden açın. PDF seçimi 100 MB, kayıt 5 MB. DOCX, UDF, XLSX, JPG ve PNG 10 MB.
          </p>
        </section>
        </FileDrop>
      ),
    },
    {
      value: 'agenda',
      label: agenda.data ? `Duruşma ve görevler (${agendaEntries.length})` : 'Duruşma ve görevler',
      content: <CaseAgenda caseId={caseId} entries={agendaEntries} query={query} active={active} state={agenda.isLoading ? 'loading' : agenda.isError ? 'error' : undefined} retry={() => void agenda.refetch()} />,
    },
    {
      value: 'notes',
      label: caseNotes ? `Notlar (${caseNotes.length})` : 'Notlar',
      content: (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <section className={`${panel} space-y-3 text-sm`}>
            <h2 className="text-base font-semibold">Dosya notları</h2>
            {data && !removed && <OfficeCaseActions files={[{ id: caseId, title: data.case.title }]} single refresh={refreshCase} />}
            {!caseNotes ? (
              <p>Notlar alınamadı.</p>
            ) : caseNotes.length ? (
              <ul>
                {caseNotes.map((note) => (
                  <li key={note.id} className="border-t border-[var(--border)] py-3">
                    <time className={`text-xs ${muted}`}>{formatDateTR(note.created_at)}</time>
                    <p className="whitespace-pre-wrap break-words">{note.message}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={muted}>Henüz not yok.</p>
            )}
          </section>
          <section className={`${panel} space-y-3`}>
            <h2 className="text-base font-semibold">Genel bakış notu</h2>
            <Textarea aria-label="Bu dosya için serbest notlarınızı yazın"
              value={overviewText}
              onChange={(event) => setOverviewDraft(event.target.value)}
              placeholder="Bu dosya için serbest notlarınızı yazın..."
              rows={9}
              className="!min-h-[14rem]"
            />
            <p role="status" className="text-sm">{overviewAction}</p>
            <div className="flex justify-end gap-2">
              <button type="button" className={quietButton} onClick={() => setOverviewDraft(data?.case.overviewNotes ?? '')}>Sıfırla</button>
              <button type="button" className={solidButton} disabled={isSavingOverview} onClick={saveOverview}>
                {isSavingOverview ? 'Kaydediliyor...' : 'Kaydet'}
              </button>
            </div>
          </section>
        </div>
      ),
    },
    {
      value: 'timeline',
      label: 'Geçmiş',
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
                  disabled={!!editingTimelineEventId}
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
                <Input id="etkinlik-basligi" maxLength={200} aria-label="Etkinlik başlığı" {...problems.field('timelineTitle')}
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
                              // Form listenin üstünde; uzun listede açıldığı görünmüyordu.
                              document.getElementById('etkinlik-basligi')?.focus();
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
      label: 'Dosya özeti',
      content: summaryLoading || documentsLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : summaryIsError ? (
        <p role="alert" className="text-sm">
          {summaryError.message}{' '}
          <button type="button" className="font-semibold underline underline-offset-4" onClick={() => void refetchSummary()}>Tekrar dene</button>
        </p>
      ) : (
        <CaseSummary
          caseId={caseId}
          documents={describeDocuments(listed)}
          saved={summaryPayload?.summary.id ? {
            text: summaryPayload.summary.summaryText,
            at: summaryPayload.summary.lastGeneratedAt ?? summaryPayload.summary.updatedAt ?? '',
            documentIds: Array.isArray(summaryPayload.summary.sourceSnapshot?.documentIds) ? summaryPayload.summary.sourceSnapshot.documentIds as string[] : null,
          } : null}
          save={saveSummary}
          locked={removed}
        />
      ),
    },
    {
      value: 'info',
      label: 'Dosya bilgileri',
      content: data ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <CaseInfo file={data.case} refresh={refreshCase} />
          <section className={`${panel} space-y-3`}>
            <h2 className="text-base font-semibold">Bağlı müvekkiller</h2>
            <CaseClients caseId={caseId} linked={data.case.linkedClients} refresh={refetch} />
          </section>
        </div>
      ) : null,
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
    return (
      <section className={`${panel} space-y-3 text-sm`}>
        <p role="alert">{error?.message ?? 'Dosya detayı alınamadı.'}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={quietButton} disabled={isFetching} onClick={() => void Promise.all([refetch(), refetchDocuments(), refetchTimeline(), refetchSummary(), agenda.refetch(), trash.refetch()])}>{isFetching ? 'Deneniyor…' : 'Tekrar dene'}</button>
          <Link href="/dashboard/cases" className={quietButton}>Dosyalara dön</Link>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <CaseHeader
        title={data.case.title}
        code={data.case.caseCode}
        fileNo={data.case.fileNo}
        status={data.case.status}
        clients={data.case.linkedClients}
        clientName={data.case.clientName}
        lawyer={data.case.lawyer}
        tags={data.case.tags.filter((tag) => tag !== '__lex_trash__')}
        agenda={agendaEntries}
        caseId={caseId}
        query={query}
        onStatus={removed ? undefined : (status) => void changeStatus(status)}
        busy={statusBusy}
        links={
          <ActionMenu label="Dosyanın diğer ekranları" trigger={<MoreHorizontal size={18} aria-hidden />} className="min-w-10 !px-0">
            <Link href={`/dashboard/time-billing?caseId=${caseId}` as Route} className={menuItem}>Çalışma ve Tahsilat</Link>
          </ActionMenu>
        }
        notice={
          <>
            {removed && <p className="mt-3 text-sm"><strong>Çöp kutusunda</strong> · <Link href={'/dashboard/trash?tur=dosyalar' as Route} className="underline">Çöp Kutusu’nu aç</Link></p>}
            <p role="status" className="mt-2 text-sm empty:hidden">{statusMessage}</p>
          </>
        }
      />
      <Tabs
        items={tabItems}
        initial={Object.keys(TAB_NAMES).find((value) => TAB_NAMES[value] === new URLSearchParams(window.location.search).get('sekme'))}
        // Yenilenen veya paylaşılan adres aynı sekmeyi açar.
        onChange={(value) => {
          const url = new URL(window.location.href);
          url.searchParams.set('sekme', TAB_NAMES[value] ?? value);
          window.history.replaceState(window.history.state, '', url);
        }}
      />
      {viewing && <DocumentViewer name={viewing.fileName} mimeType={viewing.mimeType} url={downloadUrl(viewing.id)} close={() => setViewing(null)} />}
      {writing && (
        <DialogFrame title="Metin yazarak belge oluştur" close={() => setWriting(false)} busy={isUploading}>
          <NewCaseDocument
            busy={isUploading}
            upload={async (file) => {
              const saved = await uploadDocument(file);
              if (saved) setWriting(false);
              return saved;
            }}
          />
          <p role="status" className="text-sm">{uploadAction}</p>
        </DialogFrame>
      )}
      {uyapImport && <UyapImportDialog caseId={caseId} caseTitle={data.case.title} close={() => setUyapImport(false)} onUploaded={refreshDocuments} />}
      {bulkUpload && <BulkUploadDialog caseId={caseId} close={() => setBulkUpload(false)} onUploaded={refreshDocuments} />}
    </section>
  );
}
