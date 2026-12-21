import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiTier, ChatMode, ResponseDepth } from '@/types';

const mocked = vi.hoisted(() => ({
  createClient: vi.fn(),
  resolveBureauContext: vi.fn(),
  enforceRagRouteRateLimit: vi.fn(),
  fetchRagBackend: vi.fn(),
  getRagBackendForLogs: vi.fn(),
  resolveRequestedMatterId: vi.fn(),
  validateMatterScope: vi.fn(),
}));

vi.mock('@/utils/supabase/server', () => ({
  createClient: mocked.createClient,
}));

vi.mock('@/app/api/rag/_lib/bureau-context', () => ({
  resolveBureauContext: mocked.resolveBureauContext,
}));

vi.mock('@/app/api/rag/_lib/rate-limit', () => ({
  enforceRagRouteRateLimit: mocked.enforceRagRouteRateLimit,
}));

vi.mock('@/app/api/rag/_lib/rag-backend', () => ({
  fetchRagBackend: mocked.fetchRagBackend,
  getRagBackendForLogs: mocked.getRagBackendForLogs,
}));

vi.mock('@/app/api/rag/_lib/matter-policy', () => ({
  resolveRequestedMatterId: mocked.resolveRequestedMatterId,
  validateMatterScope: mocked.validateMatterScope,
}));

import { POST } from '@/app/api/rag/route';

function makeSupabaseForFlags(globalRows: Array<{ flag_key: string; is_enabled: boolean }> = []) {
  let callIndex = 0;
  return {
    from: vi.fn(() => ({
      select: vi.fn().mockReturnThis(),
      is: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockImplementation(() => {
        callIndex += 1;
        if (callIndex === 1) {
          return Promise.resolve({ data: globalRows });
        }
        return Promise.resolve({ data: [] });
      }),
    })),
  };
}

function makeBackendResponse() {
  return new Response(
    JSON.stringify({
      request_id: 'req-1',
      answer: 'Deneme cevabi.',
      status: 'ok',
      citations: [
        {
          source_id: 'SRC-1',
          source_type: 'kanun',
          article_no: '138',
        },
      ],
      fingerprint: {
        model_name: 'test-model',
        model_version: 'v1',
        prompt_version: 'p1',
      },
      structured: {},
    }),
    {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    },
  );
}

describe('POST /api/rag tier mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.resolveBureauContext.mockResolvedValue({
      bureauId: 'bureau-1',
      userId: 'user-1',
      accessLevel: 'OWNER',
      planTier: 'pro',
      messagesToday: 0,
      tokensUsedMonth: 0,
      accessToken: 'token',
    });
    mocked.enforceRagRouteRateLimit.mockResolvedValue({ limited: false, response: null });
    mocked.resolveRequestedMatterId.mockReturnValue(null);
    mocked.validateMatterScope.mockReturnValue(null);
    mocked.fetchRagBackend.mockResolvedValue(makeBackendResponse());
    mocked.getRagBackendForLogs.mockReturnValue(['http://localhost:8000']);
  });

  it('forwards selected MUAZZAM tier as requested_tier=4 when tier selector is enabled', async () => {
    mocked.createClient.mockResolvedValue(makeSupabaseForFlags([]));

    const response = await POST(
      new Request('http://localhost/api/rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'Kira uyarlama davasi',
          chat_mode: ChatMode.GENERAL_CHAT,
          ai_tier: AiTier.MUAZZAM,
          response_depth: ResponseDepth.STANDARD,
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocked.fetchRagBackend).toHaveBeenCalledTimes(1);
    const upstreamBody = JSON.parse(String(mocked.fetchRagBackend.mock.calls[0]?.[1]?.body));
    expect(upstreamBody.requested_tier).toBe(4);
    expect(upstreamBody.policy_context?.response_depth).toBe(ResponseDepth.STANDARD);
  });

  it('forces requested_tier=1 and SHORT depth when tier selector flag is disabled', async () => {
    mocked.createClient.mockResolvedValue(
      makeSupabaseForFlags([{ flag_key: 'tier_selector_ui', is_enabled: false }]),
    );

    const response = await POST(
      new Request('http://localhost/api/rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'Icra takibi sureleri',
          chat_mode: ChatMode.GENERAL_CHAT,
          ai_tier: AiTier.MUAZZAM,
          response_depth: ResponseDepth.STANDARD,
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocked.fetchRagBackend).toHaveBeenCalledTimes(1);
    const upstreamBody = JSON.parse(String(mocked.fetchRagBackend.mock.calls[0]?.[1]?.body));
    expect(upstreamBody.requested_tier).toBe(1);
    expect(upstreamBody.policy_context?.response_depth).toBe(ResponseDepth.SHORT);
  });

  it('forces SHORT depth for HAZIR_CEVAP even when request asks STANDARD', async () => {
    mocked.createClient.mockResolvedValue(makeSupabaseForFlags([]));

    const response = await POST(
      new Request('http://localhost/api/rag', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'Kira artis siniri',
          chat_mode: ChatMode.GENERAL_CHAT,
          ai_tier: AiTier.HAZIR_CEVAP,
          response_depth: ResponseDepth.STANDARD,
        }),
      }),
    );

    expect(response.status).toBe(200);
    expect(mocked.fetchRagBackend).toHaveBeenCalledTimes(1);
    const upstreamBody = JSON.parse(String(mocked.fetchRagBackend.mock.calls[0]?.[1]?.body));
    expect(upstreamBody.requested_tier).toBe(1);
    expect(upstreamBody.policy_context?.response_depth).toBe(ResponseDepth.SHORT);
  });
});
