import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSaveQueue } from '../lib/personalization/save-queue';
import type { PersonalizationPatch } from '../lib/personalization/settings';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup() {
  const calls: { patch: PersonalizationPatch; ok: (same?: boolean) => void; fail: () => void }[] = [];
  const states: string[] = [];
  const queue = createSaveQueue(
    (patch) => new Promise((resolve, reject) => calls.push({ patch, ok: (same = true) => resolve(same), fail: () => reject(new Error('x')) })),
    (state) => states.push(state),
  );
  return { calls, states, queue, tick: (ms = 500) => vi.advanceTimersByTimeAsync(ms) };
}

it('önceki kayıt bitmeden yenisini göndermez', async () => {
  const { calls, states, queue, tick } = setup();
  queue.add({ about: 'eski' });
  await tick();
  queue.add({ about: 'yeni' });
  await tick(5000);
  expect(calls.map((call) => call.patch)).toEqual([{ about: 'eski' }]);
  calls[0].ok();
  await tick(0);
  expect(calls[1].patch).toEqual({ about: 'yeni' });
  expect(states.at(-1)).toBe('saving');
  calls[1].ok();
  await tick(0);
  expect(states.at(-1)).toBe('saved');
});

it('başarısız kayıt sonraki seçimle birlikte gider, yeni seçim korunur', async () => {
  const { calls, states, queue, tick } = setup();
  queue.add({ about: 'eski', pinned: [] });
  await tick();
  calls[0].fail();
  await tick(0);
  expect(states.at(-1)).toBe('error');
  await tick(5000);
  expect(calls).toHaveLength(1);
  queue.add({ about: 'yeni' });
  await tick();
  expect(calls[1].patch).toEqual({ about: 'yeni', pinned: [] });
});

it('hesap değiştiyse bekleyen seçimleri atar', async () => {
  const { calls, queue, tick } = setup();
  queue.add({ about: 'a' });
  await tick();
  queue.add({ about: 'b' });
  calls[0].ok(false);
  await tick(5000);
  expect(calls).toHaveLength(1);
});

it('sayfa kapanırken bekleyen seçimi hemen gönderir', async () => {
  const { calls, queue, tick } = setup();
  queue.add({ about: 'a' });
  await tick();
  queue.add({ about: 'b' });
  void queue.flush(true);
  expect(calls).toHaveLength(2);
});
