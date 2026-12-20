import { headers } from 'next/headers';
import DashboardLayout from '@/app/(dashboard)/layout';
import { EditorDocumentsHome } from '@/apps/web/components/editor/editor-documents-home';

export default async function RootEditorPage() {
  if ((await headers()).has('x-lexlieu-local')) return <DashboardLayout>{null}</DashboardLayout>;
  return <EditorDocumentsHome />;
}
