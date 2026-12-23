import Link from 'next/link';
import type { Route } from 'next';
import { isAracSihirbaziEnabled } from '../flag';
import { ARAC_SIHIRBAZI_OPEN_LABEL } from '../nav-item';

/** Dosya detayındaki belge satırı için bağlantı. Özellik kapalıysa ya da belge PDF değilse hiçbir şey çizmez. */
export function DocumentToolLink({ caseId, documentId, mimeType, className }: { caseId: string; documentId: string; mimeType: string; className: string }) {
  if (!isAracSihirbaziEnabled || mimeType !== 'application/pdf') return null;
  const query = `dosya=${encodeURIComponent(caseId)}&belge=${encodeURIComponent(documentId)}`;
  return (
    <Link href={`/tools/arac-sihirbazi?${query}` as Route} className={className}>
      {ARAC_SIHIRBAZI_OPEN_LABEL}
    </Link>
  );
}
