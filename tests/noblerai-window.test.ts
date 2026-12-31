import { it, expect } from 'vitest';
import { requiresAIChallenge } from '@/lib/hukuk-ai/challenge';
it('restores the message challenge automatically at 23:59 Istanbul time',()=>{
 expect(requiresAIChallenge(Date.parse('2027-01-01T20:58:59Z'))).toBe(false);
 expect(requiresAIChallenge(Date.parse('2027-01-01T20:59:00Z'))).toBe(true);
});
