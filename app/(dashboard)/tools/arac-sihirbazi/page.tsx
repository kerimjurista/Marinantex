import { notFound } from 'next/navigation';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { isAracSihirbaziEnabled } from '@/lib/arac-sihirbazi/flag';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { PrivacyNote } from '@/lib/arac-sihirbazi/ui/privacy-note';
import { mutedText } from '@/lib/arac-sihirbazi/ui/styles';
import { ToolGrid } from '@/lib/arac-sihirbazi/ui/tool-grid';

// Flag kapalıyken 404 sayfasının başlığında bile özellik adı görünmez.
export const metadata = isAracSihirbaziEnabled
  ? { title: messages.meta.title, description: messages.meta.description }
  : {};

export default async function AracSihirbaziPage() {
  if (!isAracSihirbaziEnabled) notFound();
  const access = await requireInternalOfficeUser();
  if (!access.ok) return <p role="alert">{access.message}</p>;
  return (
    <div className="space-y-6">
      <div className="space-y-2 pt-2 text-center sm:pt-6">
        <h1 className="text-2xl font-semibold tracking-[-0.02em] sm:text-4xl">{messages.page.heading}</h1>
        <p className={`text-base ${mutedText}`}>{messages.grid.intro}</p>
      </div>
      <ToolGrid />
      <PrivacyNote />
    </div>
  );
}
