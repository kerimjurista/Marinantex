import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { attentionItems, fetchAgendaRecords, recordHref } from '../lib/dashboard/attention';
import { googleSearchUrl, legalSources, sourceHost } from '../lib/legal-sources';
import { official } from '../lib/hukuk-ai/guard';
import { courtUrl } from '../lib/hukuk-ai/markdown';
import { guestSource, sample } from '../components/guest/data';

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-22T09:00:00+03:00')); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const row = (id: string, when: string, source = 'task_deadline', extra = {}) => ({ id, when, source, title: id, caseId: 'c', caseTitle: 'Dosya', ...extra });
it('gecikenler önde, en yakın beş kaydı verir', () => {
  const { items, lateCount } = attentionItems([
    row('uzak', '2027-01-20T10:00:00+03:00'), row('yarın', '2026-12-23T10:00:00+03:00', 'timeline_event'),
    row('gece', '2026-12-22T00:10:00+03:00'), row('geciken', '2026-12-20T10:00:00+03:00'),
    row('geçmiş duruşma', '2026-12-19T10:00:00+03:00', 'timeline_event'), row('bitti', '2026-12-22T11:00:00+03:00', 'timeline_event', { workflowStatus: 'completed' }),
    row('ön hatırlatma', '2026-12-22T11:00:00+03:00', 'timeline_event', { syncKind: 'task_pre_reminder' }),
    row('süre', '2026-12-24T10:00:00+03:00', 'limitation_acceptance', { workflowStatus: 'completed' }), row('altıncı', '2027-02-20T10:00:00+03:00'),
  ]);
  expect(items.map((i) => i.id)).toEqual(['geciken', 'gece', 'yarın', 'süre', 'uzak']);
  expect(items.map((i) => i.late)).toEqual([true, false, false, false, false]);
  expect(lateCount).toBe(1);
});
it('beşten fazla geciken varsa bugüne en yakınları gösterir', () => {
  const late = Array.from({ length: 7 }, (_, i) => row('g' + i, `2026-12-1${i}T10:00:00+03:00`));
  const result = attentionItems([...late, row('bugün', '2026-12-22T10:00:00+03:00')]);
  expect(result.items.map((i) => i.id)).toEqual(['g2', 'g3', 'g4', 'g5', 'g6']);
  expect(result.lateCount).toBe(7);
  expect(attentionItems([]).items).toEqual([]);
});
it('kayıt bağlantısını kurar', () => {
  expect(recordHref(row('task-1', ''), false)).toBe('/dashboard/tasks?caseId=c&record=task-1');
  expect(recordHref(row('timeline-1', '', 'timeline_event'), false)).toBe('/dashboard/calendar?caseId=c&record=timeline-1');
  expect(recordHref({ ...row('task-2', ''), caseId: null }, false)).toBe('/dashboard/tasks');
  expect(recordHref(row('D-101-t', ''), true)).toBe('/dashboard/tasks?record=D-101-t');
});
it('üyenin dosyasız açık görevlerini de ekler', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => Response.json({ items: url.includes('/calendar')
    ? [row('task-a', '2026-12-22T10:00:00+03:00')]
    : [{ id: 'p', caseId: null, status: 'open', title: 'Kişisel', dueAt: '2026-12-21T10:00:00Z' }, { id: 'a', caseId: 'c', status: 'open', title: 'Dosyalı', dueAt: '2026-12-22T07:00:00Z' }, { id: 'q', caseId: null, status: 'done', title: 'Bitti', dueAt: '2026-12-21T10:00:00Z' }, { id: 'r', caseId: null, status: 'open', title: 'Tarihsiz', dueAt: null }] })));
  expect((await fetchAgendaRecords()).map((r) => r.id)).toEqual(['task-a', 'task-p']);
});
it('kurum adres ve adları tek listeden gelir', () => {
  expect(official['Yargıtay']).toBe(legalSources.yargitay.url);
  expect(courtUrl('Danıştay 5. Daire')).toBe(legalSources.danistay.url);
  expect(sourceHost(legalSources.gazete)).toBe('resmigazete.gov.tr');
  expect(decodeURIComponent(googleSearchUrl(legalSources.emsal, 'kira'))).toContain('site:emsal.uyap.gov.tr kira');
  expect(Object.values(legalSources).map((s) => s.name)).toEqual(expect.arrayContaining(['Resmî Gazete', 'Rekabet Kurumu', 'KVKK', 'UYAP Emsal']));
});
it('örnek dosyalar farklı günlerde güncellenmiştir, tarihli kayıtlar aynı kalır', async () => {
  const data = sample();
  const ages = data.cases.map((c) => Math.round((Date.now() - Date.parse(c.updatedAt)) / 86400000));
  expect(ages).toEqual([0, 3, 12, 25]);
  expect(data.clients.map((c) => c.updatedAt)).toEqual(data.cases.map((c) => c.updatedAt));
  expect((await guestSource(data, () => {}).list({ quickView: 'high_risk' })).pagination.total).toBe(2);
  expect(data.events.map((e) => e.when.slice(0, 10))).toEqual(['2026-12-22', '2026-12-23', '2026-12-23', '2026-12-24', '2026-12-24', '2026-12-25', '2026-12-25', '2026-12-25']);
});
