import { redirect } from 'next/navigation';

/** Eski dosya finansı adresi; kayıtlar artık Çalışma ve Tahsilat sayfasındadır. */
export default async function CaseFinancePage({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/dashboard/time-billing?caseId=${encodeURIComponent((await params).id)}`);
}
