import { afterEach, expect, it, vi } from 'vitest';
import { dailyQuota } from '../lib/hukuk-ai/quota.server';
afterEach(() => { vi.unstubAllEnvs(); });
it('only exempts a configured authenticated account', () => {
  vi.stubEnv('NOBLERAI_UNLIMITED_USER_ID', 'fixture-owner');
  expect(dailyQuota('fixture-owner',10)).toBeNull();
  expect(dailyQuota('other',10)).toBe(10);
  vi.stubEnv('NOBLERAI_UNLIMITED_USER_ID', '');
  expect(dailyQuota('',7)).toBe(7);
  expect(dailyQuota('fixture-owner',10)).toBe(10);
});
