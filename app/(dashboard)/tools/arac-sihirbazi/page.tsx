import { notFound } from 'next/navigation';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { isAracSihirbaziEnabled } from '@/lib/arac-sihirbazi/flag';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { SmokeLoader } from '@/lib/arac-sihirbazi/ui/smoke-loader';

// Flag kapalıyken 404 sayfasının başlığında bile özellik adı görünmez.
export const metadata = isAracSihirbaziEnabled
  ? { title: messages.meta.title, description: messages.meta.description }
  : {};

export default async function AracSihirbaziPage() {
  if (!isAracSihirbaziEnabled) notFound();
  const access = await requireInternalOfficeUser();
  if (!access.ok) return <p role="alert">{access.message}</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{messages.page.title}</h1>
      <SmokeLoader />
      <p className="text-sm text-[var(--secondary)]">
        {messages.page.privacy}{' '}
        <a className="underline" href="/bilgi#kvkk">
          {messages.page.privacyLink}
        </a>
      </p>
    </div>
  );
}
