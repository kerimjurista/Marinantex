import { it, expect } from 'vitest';
import { requiresAIChallenge } from '@/lib/hukuk-ai/challenge';
it('restores the message challenge automatically at 15:30 Istanbul time',()=>{
 expect(requiresAIChallenge(Date.parse('2026-12-27T12:29:59Z'))).toBe(false);
 expect(requiresAIChallenge(Date.parse('2026-12-27T12:30:00Z'))).toBe(true);
});
