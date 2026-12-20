import { afterEach, expect, it, vi } from 'vitest';
import { choice, optionalStorage, decide, optionalKeys, decisionKey } from '@/lib/browser-preferences';
afterEach(() => vi.unstubAllGlobals());
it('blocks unapproved records and deletes only optional local preferences on withdrawal', () => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.stubGlobal('window', { dispatchEvent: vi.fn() });
  store.set('app_theme', 'reading-mode');
  expect(choice()).toBeNull();
  for (const key of optionalKeys) optionalStorage.setItem(key, 'example');
  expect(store.size).toBe(1);
  decide(true);
  for (const key of optionalKeys) {
    optionalStorage.setItem(key, 'example');
    expect(optionalStorage.getItem(key)).toBe('example');
  }
  decide(false);
  expect(choice()).toBe(false);
  expect(store.size).toBe(2);
  expect(store.get('app_theme')).toBe('reading-mode');
  store.set(decisionKey, '{"version":0,"functional":true}');
  expect(choice()).toBeNull();
});
it('does not require browser storage for core functions', () => {
  vi.stubGlobal('localStorage', {
    getItem() {
      throw new Error('blocked');
    },
  });
  expect(choice()).toBeNull();
  expect(optionalStorage.getItem(optionalKeys[0])).toBeNull();
});
