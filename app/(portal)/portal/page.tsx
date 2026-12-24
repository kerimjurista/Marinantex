import Link from 'next/link';
import type { Route } from 'next';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDateTimeTR, relativeDayTR } from '@/lib/date';
import { listPortalCases, requirePortalClientAccess } from '@/lib/portal/access';
import { loadHearings } from '@/lib/portal/data.server';
import { displayPortalText, statusLabels } from '@/lib/portal/display-text';

export default async function PortalPage() {
  const access = await requirePortalClientAccess();
  if (!access.ok) return null;
  const cases = await listPortalCases(access.context);
  const hearings = await loadHearings(cases);

  return (
    <>
      <h1 className="text-2xl font-semibold">Dosyalarım</h1>
      {hearings.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Yaklaşan duruşmalar</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-3">
              {hearings.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <p className="font-medium">{formatDateTimeTR(item.scheduledAt)}</p>
                  <p className="text-sm">{[item.title, item.location].filter(Boolean).join(' · ')}</p>
                  <Link href={`/portal/cases/${item.caseId}` as Route} className="text-sm underline">
                    {displayPortalText(item.caseTitle)}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {cases.length === 0 ? (
        <Card>
          <CardContent className="space-y-2 pt-5 md:pt-6">
            <p>Size bağlı bir dosya henüz yok. Büronuz dosyanızı bağladığında burada görünür.</p>
            <Link href={'/portal/messages' as Route} className="underline">
              Büronuza yazın
            </Link>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-3">
          {cases.map((item) => (
            <li key={item.id}>
              <Link
                href={`/portal/cases/${item.id}` as Route}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-[var(--surface)] p-4 hover:border-[var(--primary)]"
              >
                <span className="min-w-0">
                  <span className="block break-words font-semibold">{displayPortalText(item.title)}</span>
                  <span className="text-sm text-[var(--secondary)]">
                    {item.fileNo ? `Dosya no: ${item.fileNo} · ` : ''}Son güncelleme: {relativeDayTR(item.updatedAt)}
                  </span>
                </span>
                <Badge variant={item.status === 'open' || item.status === 'in_progress' ? 'blue' : 'muted'}>{statusLabels[item.status]}</Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
