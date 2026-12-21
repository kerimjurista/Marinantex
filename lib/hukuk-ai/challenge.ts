// The deadline applies only to AI messages. Registration and login always use Turnstile.
export const resumeChallengeAt = Date.parse('2026-12-27T15:30:00+03:00');
export function requiresAIChallenge(now = Date.now()) {
  if(process.env.TURNSTILE_ENABLED==='true')return true;
  if(process.env.TURNSTILE_ENABLED==='false')return false;
  return now >= resumeChallengeAt;
}
