import { Suspense } from 'react';
import { LegalSearch } from '@/components/tools/legal-search';

export default function KaynakIctihatAramaRoute() {
  return (
    <Suspense fallback={<p className="p-4 text-sm">Arama yükleniyor…</p>}>
      <LegalSearch />
    </Suspense>
  );
}
