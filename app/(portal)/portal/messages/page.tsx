import { PortalMessageForm } from '@/components/portal/portal-message-form';
import { Card, CardContent } from '@/components/ui/card';
import { formatDateTimeTR } from '@/lib/date';
import { listPortalCases, requirePortalClientAccess } from '@/lib/portal/access';
import { loadMessages } from '@/lib/portal/data.server';
import { displayPortalText } from '@/lib/portal/display-text';

export const metadata = { title: 'Mesajlar | Lexlieu' };

export default async function PortalMessagesPage({ searchParams }: { searchParams: Promise<{ dosya?: string | string[] }> }) {
  const [{ dosya }, access] = await Promise.all([searchParams, requirePortalClientAccess()]);
  if (!access.ok) return null;
  const cases = await listPortalCases(access.context);
  const messages = await loadMessages(access.context, cases);
  const options = cases.map((item) => ({ id: item.id, title: displayPortalText(item.title) }));
  const initialCaseId = options.find((item) => item.id === dosya)?.id ?? '';

  return (
    <>
      <h1 className="text-2xl font-semibold">Mesajlar</h1>
      <Card>
        <CardContent className="space-y-5 pt-5 md:pt-6">
          {messages.length === 0 ? (
            <p className="text-sm">Büronuzla henüz mesajlaşmadınız. İlk mesajınızı aşağıdan yazabilirsiniz.</p>
          ) : (
            <ul className="space-y-3">
              {messages.map((item) => (
                <li
                  key={item.id}
                  className={
                    'max-w-[85%] rounded-xl border p-3 ' +
                    (item.own ? 'ml-auto w-fit bg-[color-mix(in_srgb,var(--primary)_10%,var(--surface))]' : 'mr-auto w-fit bg-[var(--surface)]')
                  }
                >
                  <p className="text-xs text-[var(--secondary)]">
                    {[item.own ? 'Siz' : 'Büronuz', formatDateTimeTR(item.createdAt), displayPortalText(item.caseTitle)].filter(Boolean).join(' · ')}
                  </p>
                  <p className="whitespace-pre-wrap break-words">{displayPortalText(item.body)}</p>
                </li>
              ))}
            </ul>
          )}
          <PortalMessageForm key={initialCaseId} cases={options} initialCaseId={initialCaseId} />
        </CardContent>
      </Card>
    </>
  );
}
