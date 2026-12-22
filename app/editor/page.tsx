import {SavedAnswers} from '@/components/hukuk-ai/saved';
import {EditorTitles} from '@/components/hukuk-ai/editor-draft-bar';
import { createClient } from '@/utils/supabase/server';
import { headers } from 'next/headers';
import DashboardLayout from '@/app/(dashboard)/layout';
import { EditorDocumentsHome } from '@/apps/web/components/editor/editor-documents-home';

export default async function RootEditorPage() {
  if ((await headers()).has('x-lexlieu-local')) return <DashboardLayout>{null}</DashboardLayout>;
  const {data:{user}}=await (await createClient()).auth.getUser();
  return <>{user && <SavedAnswers owner={user.id}/>}<EditorTitles/><EditorDocumentsHome /></>;
}
