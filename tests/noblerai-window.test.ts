import { afterEach, expect, it, vi } from 'vitest';
import { requiresAIChallenge } from '@/lib/hukuk-ai/challenge';
afterEach(() => vi.unstubAllEnvs());
it('soru sorarken güvenlik kutusu kapalıdır, ayarla yeniden açılır', () => {
  vi.stubEnv('TURNSTILE_ENABLED', '');
  expect(requiresAIChallenge()).toBe(false);
  vi.stubEnv('TURNSTILE_ENABLED', 'true');
  expect(requiresAIChallenge()).toBe(true);
});
