import { PortalDocumentsBrowser } from '@/components/portal/portal-documents-browser';
import { requirePortalTwoFactor } from '@/lib/portal/two-factor';

export default async function PortalDocumentsPage() {
  await requirePortalTwoFactor('/portal/documents');
  return <PortalDocumentsBrowser />;
}
