import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { isAracSihirbaziEnabled } from '@/lib/arac-sihirbazi/flag';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { getActiveTool } from '@/lib/arac-sihirbazi/registry';
import { ToolLoaderDynamic } from '@/lib/arac-sihirbazi/ui/tool-loader-dynamic';

type Props = { params: Promise<{ tool: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // Flag kapalıyken ya da araç yoksa başlıkta özellik adı görünmez.
  if (!isAracSihirbaziEnabled) return {};
  const tool = getActiveTool((await params).tool);
  return tool ? { title: messages.page.toolTitle(tool.name), description: tool.description } : {};
}

export default async function AracSihirbaziToolPage({ params }: Props) {
  if (!isAracSihirbaziEnabled) notFound();
  // Bilinmeyen ya da henüz "yakında" olan araç: 404.
  const tool = getActiveTool((await params).tool);
  if (!tool) notFound();
  // Bürosuz üye ve misafir de kullanır; dosyalar tarayıcıdan çıkmaz.
  if (!(await headers()).get('x-lexlieu-local')) {
    const access = await requireInternalOfficeUser();
    if (!access.ok) return <p role="alert">{access.message}</p>;
  }
  return <ToolLoaderDynamic slug={tool.slug} />;
}
