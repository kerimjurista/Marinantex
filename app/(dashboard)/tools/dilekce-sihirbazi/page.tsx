import { headers } from 'next/headers';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { PetitionDraftingWizard } from '@/components/tools/petition-drafting-wizard';

export const metadata = {
  title: 'Dilekçe Sihirbazı | Lexlieu',
  description: 'Yapılandırılmış veri ile güvenli dilekçe taslağı oluşturma aracı',
};

export default async function PetitionWizardPage() {
  const local = (await headers()).get('x-lexlieu-local');
  if (local) return <PetitionDraftingWizard owner="visitor" />;
  const access = await requireInternalOfficeUser();
  if (!access.ok) return <p role="alert">{access.message}</p>;
  return <PetitionDraftingWizard key={access.userId} owner={access.userId} />;
}
