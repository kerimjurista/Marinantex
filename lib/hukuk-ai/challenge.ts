// The deadline applies only to AI messages. Registration and login always use Turnstile.
export const resumeChallengeAt = Date.parse('2027-01-01T23:59:00+03:00');
export function requiresAIChallenge(now = Date.now()) {
  if(process.env.TURNSTILE_ENABLED==='true')return true;
  if(process.env.TURNSTILE_ENABLED==='false')return false;
  return now >= resumeChallengeAt;
}
