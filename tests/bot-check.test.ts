import { afterEach, expect, it, vi } from 'vitest';
import { botCheck } from '../lib/security/bot-check';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it('never bypasses a missing production secret', async () => {
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('TURNSTILE_SECRET_KEY', '');
  expect(await botCheck('anything', 'login')).toBe(false);
});
it('validates a fresh response for the exact host and action before use', async () => {
  vi.stubEnv('TURNSTILE_SECRET_KEY', 'test');
  const verify = vi.fn();
  vi.stubGlobal('fetch', verify);
  const result = { success: true, hostname: 'lexlieu.vercel.app', action: 'noblerai' };
  expect(await botCheck(null, 'noblerai')).toBe(false);
  expect(verify).not.toHaveBeenCalled();
  verify
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(Response.json(result))
    .mockResolvedValueOnce(Response.json({ ...result, hostname: 'other.example' }))
    .mockResolvedValueOnce(Response.json({ ...result, success: false }))
    .mockRejectedValueOnce(Error());
  expect(await botCheck('proof', 'noblerai')).toBe(true);
  expect(await botCheck('proof', 'signup')).toBe(false);
  for (let i = 0; i < 3; i++) expect(await botCheck('proof', 'noblerai')).toBe(false);
});
