import { cohere } from '@ai-sdk/cohere';
import { google } from '@ai-sdk/google';
import { openai } from '@ai-sdk/openai';
import type { streamText } from 'ai';
import { serverEnv } from '@/lib/config/env.server';

export type LegalModelTier = 'drafting' | 'summary';
type SupportedModel = Parameters<typeof streamText>[0]['model'];

interface LegalModelSelection {
  model: SupportedModel;
  providerName: 'google' | 'cohere' | 'openai';
  modelId: string;
}

/** Noblerai sohbetinin kullandığı model. Eski gemini-2.0 modellerini Google 1 Haziran 2026'da kapattı. */
export const LEGAL_MODEL_ID = 'gemini-3.5-flash-lite';

/** Google anahtarı yoksa öteki sağlayıcı seçilir; istek göndermeden, ek deneme çağrısı yapmadan karar verir. */
export async function resolveLegalModelWithFallback(tier: LegalModelTier = 'drafting'): Promise<LegalModelSelection> {
  if (serverEnv.GOOGLE_GENERATIVE_AI_API_KEY) {
    return { model: google(LEGAL_MODEL_ID) as SupportedModel, providerName: 'google', modelId: LEGAL_MODEL_ID };
  }
  if (serverEnv.COHERE_API_KEY) {
    const modelId = tier === 'summary' ? 'command-r' : 'command-r-plus';
    return { model: cohere(modelId) as unknown as SupportedModel, providerName: 'cohere', modelId };
  }
  const modelId = tier === 'summary' ? 'gpt-4o-mini' : 'gpt-4o';
  return { model: openai(modelId) as SupportedModel, providerName: 'openai', modelId };
}
