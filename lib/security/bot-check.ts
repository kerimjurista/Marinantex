export async function botCheck(token: unknown, action: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return process.env.VERCEL_ENV !== 'production' && !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  if (typeof token !== 'string' || !token.trim() || token.length > 2048) return false;
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret, response: token }),
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return false;
    const data = await res.json();
    return data.success === true && data.hostname === 'lexlieu.vercel.app' && data.action === action;
  } catch {
    return false;
  }
}
