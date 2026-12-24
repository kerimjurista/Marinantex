import Link from 'next/link';
import type { Route } from 'next';
import { notFound } from 'next/navigation';
import { PortalDocumentUpload } from '@/components/portal/portal-document-upload';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTR } from '@/lib/date';
import { findPortalCase, requirePortalClientAccess } from '@/lib/portal/access';
import { loadDocuments, loadTimeline } from '@/lib/portal/data.server';
import { displayPortalText, statusLabels } from '@/lib/portal/display-text';

const sizeLabel = (bytes: number) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default async function PortalCasePage({ params }: { params: Promise<{ id: string }> }) {
  const [{ id }, access] = await Promise.all([params, requirePortalClientAccess()]);
  if (!access.ok) return null;
  const item = await findPortalCase(access.context, id);
  if (!item) notFound();
  const documents = await loadDocuments(id, access.context.userId);
  const timeline = await loadTimeline(id, documents.map((document) => document.id));

  return (
    <>
      <div className="space-y-2">
        <h1 className="break-words text-2xl font-semibold">{displayPortalText(item.title)}</h1>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={item.status === 'open' || item.status === 'in_progress' ? 'blue' : 'muted'}>{statusLabels[item.status]}</Badge>
          {item.fileNo && <span>Dosya no: {item.fileNo}</span>}
        </div>
        <Link href={`/portal/messages?dosya=${id}` as Route} className="inline-block text-sm underline">
          Bu dosya hakkında mesaj yaz
        </Link>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Son gelişmeler</CardTitle>
        </CardHeader>
        <CardContent>
          {timeline.length === 0 ? (
            <p className="text-sm">Henüz paylaşılan bir gelişme yok.</p>
          ) : (
            <ul className="divide-y">
              {timeline.map((event) => (
                <li key={event.id} className="py-3 first:pt-0 last:pb-0">
                  <p className="text-xs text-[var(--secondary)]">{formatDateTR(event.at)}</p>
                  <p className="break-words font-medium">{displayPortalText(event.title)}</p>
                  {event.description && <p className="whitespace-pre-wrap break-words text-sm">{displayPortalText(event.description)}</p>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Belgeler</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <PortalDocumentUpload caseId={id} />
          {documents.length === 0 ? (
            <p className="text-sm">Henüz paylaşılan belge yok.</p>
          ) : (
            <ul className="divide-y">
              {documents.map((document) => (
                <li key={document.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <span className="min-w-0">
                    <span className="block break-words font-medium">{document.fileName}</span>
                    <span className="text-xs text-[var(--secondary)]">
                      {formatDateTR(document.createdAt)} · {sizeLabel(document.fileSize)}
                    </span>
                  </span>
                  <a
                    href={`/api/portal/documents/${document.id}`}
                    aria-label={`${document.fileName} belgesini indir`}
                    className="inline-flex min-h-10 items-center rounded-lg border px-4 text-sm font-medium"
                  >
                    İndir
                  </a>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
