import { headers } from 'next/headers';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { UdfWorkspace } from '@/components/tools/udf-workspace';

export const metadata = {
  title: 'UDF Editörü | Lexlieu',
  description: 'UDF dosyalarını açma, düzenleme ve PDF olarak indirme',
};

export default async function UdfPage() {
  const local = (await headers()).get('x-lexlieu-local');
  if (local) return <UdfWorkspace owner="visitor" />;
  const access = await requireInternalOfficeUser();
  if (!access.ok) return <p role="alert">{access.message}</p>;
  return <UdfWorkspace key={access.userId} owner={access.userId} canSaveToCase />;
}
