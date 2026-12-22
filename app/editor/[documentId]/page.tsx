import { EditorShell } from "@/apps/web/components/editor/editor-shell";
import { EditorDraftBar } from "@/components/hukuk-ai/editor-draft-bar";

interface RootEditorDocumentPageProps {
  params: Promise<{
    documentId: string;
  }>;
}

export default async function RootEditorDocumentPage({
  params,
}: RootEditorDocumentPageProps) {
  const { documentId } = await params;
  return (
    <>
      <EditorShell documentId={documentId} />
      <EditorDraftBar documentId={documentId} />
    </>
  );
}
