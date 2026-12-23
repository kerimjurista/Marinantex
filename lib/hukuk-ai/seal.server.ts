import { createHmac, timingSafeEqual } from 'node:crypto';
import { serverEnv } from '@/lib/config/env.server';

/** Misafir yanıtı sunucuda saklanmaz; imza, geri gönderilen metnin sunucunun kendi yanıtı olduğunu gösterir. */
export const sealAnswer = (answer: string) => createHmac('sha256', serverEnv.SUPABASE_SERVICE_KEY!).update('noblerai-answer:' + answer).digest('hex');
export const sealed = (answer: string, seal: string) => /^[a-f0-9]{64}$/.test(seal) && timingSafeEqual(Buffer.from(seal), Buffer.from(sealAnswer(answer)));
