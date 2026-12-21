import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { serverEnv } from '@/lib/config/env.server';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';

export async function admitsQuestion(req: Request) {
  const ip = (req.headers.get('x-vercel-forwarded-for') || (!process.env.VERCEL ? '127.0.0.1' : '')).split(',')[0].trim();
  if (!isIP(ip) || !serverEnv.SUPABASE_SERVICE_KEY) return false;
  const digest = createHmac('sha256', serverEnv.SUPABASE_SERVICE_KEY).update('ai-burst:' + ip).digest('hex');
  return (await checkDistributedRateLimit({ key: 'ai:' + digest, limit: Number(process.env.NOBLERAI_RPM || 10), windowMs: 60000 })).allowed;
}
