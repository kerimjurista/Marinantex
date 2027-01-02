import { expect, it } from 'vitest';
import { NAV_GROUPS } from '@/components/layout/workspace-nav';
import { DAILY_EDITS, DAILY_QUESTIONS } from '@/lib/hukuk-ai/limits';
import { knownPage } from '@/lib/page-routes';
import { NO_BILLING, PRO_MONTHLY, PRO_ROWS, PRO_YEARLY } from '@/lib/pro';

it('Pro sayfası menüde ve bilinen sayfalar arasındadır', () => {
  expect(knownPage('/dashboard/pro')).toBe(true);
  expect(NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href as string))).toContain('/dashboard/pro');
});
it('ücretsiz sütunu gerçek sınırları gösterir, yıllık ücret on aydır', () => {
  expect([PRO_ROWS.at(-2)!.free, PRO_ROWS.at(-1)!.free]).toEqual([`Günde ${DAILY_QUESTIONS}`, `Günde ${DAILY_EDITS}`]);
  expect(PRO_YEARLY).toBe(PRO_MONTHLY * 10);
});
it('satın almak isteyene faturalandırmanın olmadığını söyler', () => {
  expect(NO_BILLING).toBe('Henüz faturalandırma bulunmamaktadır. İlginiz için teşekkürler.');
});
