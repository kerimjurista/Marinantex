import { headers } from 'next/headers';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { VISITOR } from '@/lib/udf/browser-documents';
import { UdfWorkspace } from '@/components/tools/udf-workspace';

export const metadata = {
  title: 'UDF Editörü | Lexlieu',
  description: 'UDF dosyalarını açma, düzenleme ve PDF olarak indirme',
};

export default async function UdfPage() {
  const request = await headers();
  // Bürosu olmayan üyenin belgeleri kendi adıyla saklanır; aynı bilgisayarı kullanan başkasına açılmaz.
  const owner = request.get('x-lexlieu-member') ?? VISITOR;
  if (request.get('x-lexlieu-local')) return <UdfWorkspace key={owner} owner={owner} />;
  const access = await requireInternalOfficeUser();
  if (!access.ok) return <p role="alert">{access.message}</p>;
  return <UdfWorkspace key={access.userId} owner={access.userId} canSaveToCase />;
}
