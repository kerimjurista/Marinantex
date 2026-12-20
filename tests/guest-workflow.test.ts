import { it, expect, vi } from 'vitest';
import { sample, guestSource } from '@/components/guest/data';
it('links a fictional client, file, note and task and checks active and cleared filters', async () => {
  const save = vi.fn(),
    db = sample(),
    g = guestSource(db, save);
  const send = async (path: string, body: object, method = 'POST') => {
    const r = await g.request('/api/dashboard/' + path, { method, body: JSON.stringify(body) });
    expect(r.ok).toBe(true);
  };
  await send('clients', { fullName: 'Çığ Örnek', fileNo: 'T-01' });
  const person = db.clients[0];
  await send('cases/create', { title: 'İşçilik Örneği', clientIds: [person.id] });
  const caseId = db.cases[0].id;
  await send('cases/notes', { caseId, message: 'Türkçe not' });
  await send('cases/tasks', { caseId, title: 'Görüşme' });
  expect(db.notes[0].caseId).toBe(caseId);
  expect(db.events.some((e) => e.caseId === caseId)).toBe(true);
  const active = async () => (await g.list({ query: 'işçilik örneği', quickView: 'active' })).items;
  expect((await active())[0].clientName).toEqual('Çığ Örnek');
  await send('cases/status', { caseIds: [caseId], status: 'in_progress' }, 'PATCH');
  expect(await active()).toHaveLength(1);
  await send('cases/status', { caseIds: [caseId], status: 'closed' }, 'PATCH');
  expect(await active()).toHaveLength(0);
  expect((await g.list()).items.some((c) => c.id === caseId)).toBe(true);
  expect('çğıiöşü'.toLocaleUpperCase('tr-TR')).toBe('ÇĞIİÖŞÜ');
});
