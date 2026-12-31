import { beforeEach, expect, it, vi } from 'vitest';
import { guestSource, sample } from '../components/guest/data';
import { isHearing, isLegalDeadline, moveToDay, moveToHour, reorder, sortTasks } from '../lib/dashboard/move-records';
import { readTaskOrder, saveTaskOrder } from '../lib/dashboard/task-order';

beforeEach(() => vi.unstubAllGlobals());

it('keeps the Istanbul time when a record moves to another day', () => {
  expect(moveToDay('2026-12-28T07:30:00.000Z', '2027-01-04')).toBe('2027-01-04T07:30:00.000Z');
  // UTC'de önceki gün olan gece yarısı kaydı İstanbul gününe göre taşınır.
  expect(moveToDay('2026-12-28T21:30:00.000Z', '2026-12-31')).toBe('2026-12-30T21:30:00.000Z');
  expect(moveToDay('bozuk', '2026-12-31')).toBeNull();
});

it('moves to the full or half hour of a slot', () => {
  expect(moveToHour('2026-12-28', 9, false)).toBe('2026-12-28T06:00:00.000Z');
  expect(moveToHour('2026-12-28', 14, true)).toBe('2026-12-28T11:30:00.000Z');
});

it('asks for confirmation only for legal deadlines', () => {
  expect(isLegalDeadline({ source: 'timeline_event', eventKind: 'deadline' })).toBe(true);
  expect(isLegalDeadline({ source: 'timeline_event', eventKind: 'hearing' })).toBe(false);
  expect(isLegalDeadline({ source: 'task_deadline', eventKind: 'deadline', deadlineType: 'due_date' })).toBe(false);
  for (const deadlineType of ['objection_deadline', 'response_deadline', 'hearing_date', 'service_control'])
    expect(isLegalDeadline({ source: 'task_deadline', eventKind: 'deadline', deadlineType })).toBe(true);
});

it('recognises hearings, which are moved only after confirmation', () => {
  expect(isHearing({ eventKind: 'hearing' })).toBe(true);
  expect(isHearing({ eventKind: 'deadline', deadlineType: 'hearing_date' })).toBe(true);
  for (const eventKind of ['deadline', 'service', 'delivery', 'reminder']) expect(isHearing({ eventKind })).toBe(false);
  expect(isHearing({ eventKind: 'deadline', deadlineType: 'due_date' })).toBe(false);
});

const task = (id: string, day: number | null, status = 'open') => ({
  id, status, dueAt: day ? `2026-12-${String(day).padStart(2, '0')}T09:00:00Z` : null,
});
const ids = (list: Array<{ id: string }>) => list.map((item) => item.id).join('');

it('sorts by date until an order is given, then keeps that order and places new tasks by date', () => {
  const tasks = [task('a', 20), task('b', 10), task('c', null), task('d', 5, 'done')];
  expect(ids(sortTasks(tasks, []))).toBe('bacd');
  expect(ids(sortTasks(tasks, ['c', 'a', 'b', 'd']))).toBe('cabd');
  expect(ids(sortTasks([...tasks, task('e', 15)], ['b', 'a', 'c', 'd']))).toBe('beacd');
  // Sırada olup artık listede bulunmayan görev sorun çıkarmaz; tamamlananlar hep sondadır.
  expect(ids(sortTasks(tasks, ['d', 'x', 'c', 'a', 'b']))).toBe('cabd');
});

it('puts a task before or after another one', () => {
  expect(reorder(['a', 'b', 'c'], 'c', 'a', false)).toEqual(['c', 'a', 'b']);
  expect(reorder(['a', 'b', 'c'], 'a', 'b', true)).toEqual(['b', 'a', 'c']);
  for (const [id, target, after] of [['a', 'a', true], ['a', 'b', false], ['b', 'a', true], ['a', 'yok', true]] as const)
    expect(reorder(['a', 'b', 'c'], id, target, after)).toBeNull();
});

it('stores the order of a member per account and survives broken storage', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  saveTaskOrder('u1', ['b', 'a']);
  saveTaskOrder(null, ['c']);
  expect(readTaskOrder('u1')).toEqual(['b', 'a']);
  expect(readTaskOrder('u2')).toEqual([]);
  saveTaskOrder('u1', []);
  expect(store.size).toBe(0);
  store.set('lexlieu.task-order.v1.u1', '{bozuk');
  expect(readTaskOrder('u1')).toEqual([]);
});

it('moves guest records and restores them exactly', async () => {
  const data = sample();
  const save = vi.fn();
  const guest = guestSource(data, save);
  const hearing = guest.events().find((item) => item.eventKind === 'hearing')!;
  const patch = (body: object) => guest.request('/api/dashboard/calendar', { method: 'PATCH', body: JSON.stringify(body) });
  const base = { source: hearing.source, itemId: hearing.sourceId, caseId: hearing.caseId };
  const target = moveToDay(hearing.when, '2027-02-01')!;
  await patch({ ...base, scheduledAt: target });
  expect(guest.events().find((item) => item.id === hearing.id)).toMatchObject({ when: target, title: hearing.title, eventKind: 'hearing' });
  await patch({ ...base, scheduledAt: hearing.when });
  expect(guest.events().find((item) => item.id === hearing.id)).toMatchObject({ when: hearing.when });
  const work = guest.events().find((item) => item.source === 'task_deadline')!;
  await patch({ source: work.source, itemId: work.id, caseId: work.caseId, status: 'in_progress' });
  expect(guest.events().find((item) => item.id === work.id)).toMatchObject({ status: 'in_progress', dueAt: work.dueAt });
  expect(save).toHaveBeenCalledTimes(3);
});
